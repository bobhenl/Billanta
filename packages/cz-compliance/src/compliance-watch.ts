import type { CountryPack } from './countries/types.js';
import type { RateList, RateSourceSpec } from './rate-sources.js';

/**
 * Checks that keep the country data honest between manual reviews. Rates and
 * rules change every year and one person cannot re-read 45 countries' laws on
 * a hunch, so a scheduled job compares what it can against official data and
 * flags the rest by age. Everything here is pure; the network calls live in
 * scripts/compliance-watch.mjs.
 *
 * Nothing here changes a rate. A difference is a question for a human, who
 * fixes the pack (and its `verifiedAt`) or adds the difference to
 * KNOWN_VAT_DIFFERENCES with the reason.
 */

/** A pack whose data was last checked longer ago than this is flagged. */
export const REVIEW_MAX_AGE_DAYS = 90;

const DAY_MS = 86_400_000;
const daysBetween = (from: string, to: string) => Math.floor((Date.parse(to) - Date.parse(from)) / DAY_MS);

export interface StaleReview {
  code: string;
  verifiedAt: string;
  ageDays: number;
}

/** Packs not reviewed within `maxAgeDays` of `today`, oldest first. */
export function staleReviews(
  packs: readonly Pick<CountryPack, 'code' | 'verifiedAt'>[],
  today: string,
  maxAgeDays = REVIEW_MAX_AGE_DAYS
): StaleReview[] {
  return packs
    .map((p) => ({ code: p.code, verifiedAt: p.verifiedAt, ageDays: daysBetween(p.verifiedAt, today) }))
    .filter((r) => r.ageDays > maxAgeDays)
    .sort((a, b) => b.ageDays - a.ageDays || a.code.localeCompare(b.code));
}

/* ---------- VAT rates against the EU Taxes in Europe Database (TEDB) ---------- */

export const TEDB_URL = 'https://ec.europa.eu/taxation_customs/tedb/ws/';
export const TEDB_SOAP_ACTION = 'urn:ec.europa.eu:taxud:tedb:services:v1:VatRetrievalService/RetrieveVatRates';

// TEDB uses the EU's own code for Greece.
const toTedb = (code: string) => (code === 'GR' ? 'EL' : code);
const fromTedb = (code: string) => (code === 'EL' ? 'GR' : code);

/** SOAP request for the rates valid in `codes` on `day` (YYYY-MM-DD). */
export function tedbRequestBody(codes: readonly string[], day: string): string {
  const states = codes.map((c) => `<t:isoCode>${toTedb(c)}</t:isoCode>`).join('');
  return (
    '<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/"' +
    ' xmlns:urn="urn:ec.europa.eu:taxud:tedb:services:v1:IVatRetrievalService"' +
    ' xmlns:t="urn:ec.europa.eu:taxud:tedb:services:v1:IVatRetrievalService:types">' +
    `<soapenv:Header/><soapenv:Body><urn:retrieveVatRatesReqMsg><t:memberStates>${states}</t:memberStates>` +
    `<t:situationOn>${day}</t:situationOn></urn:retrieveVatRatesReqMsg></soapenv:Body></soapenv:Envelope>`
  );
}

export interface OfficialVatRates {
  /** TEDB can list more than one (ES: 21 and the Canary Islands' 7). */
  standard: number[];
  /** Reduced, super-reduced and parking rates, without zero. */
  other: number[];
}

const uniqueSorted = (xs: Iterable<number>) => [...new Set(xs)].sort((a, b) => b - a);

/**
 * Rates per country (our codes) from a TEDB answer. Zero is left out on both
 * sides of the comparison: TEDB files it as an exemption for some countries
 * and as a rate for others, and a pack lists it only where invoices use it.
 */
export function parseTedbRates(xml: string): Map<string, OfficialVatRates> {
  const found = new Map<string, { standard: Set<number>; other: Set<number> }>();
  for (const block of xml.split('<vatRateResults>').slice(1)) {
    const state = /<memberState>([A-Z]{2})<\/memberState>/.exec(block)?.[1];
    const type = /<type>(STANDARD|REDUCED)<\/type>/.exec(block)?.[1];
    const value = /<rate><type>[A-Z_]+<\/type><value>([\d.]+)<\/value>/.exec(block)?.[1];
    if (!state || !type || value == null) continue;
    const rate = Number(value);
    if (!(rate > 0)) continue;
    const code = fromTedb(state);
    const entry = found.get(code) ?? { standard: new Set<number>(), other: new Set<number>() };
    (type === 'STANDARD' ? entry.standard : entry.other).add(rate);
    found.set(code, entry);
  }
  const out = new Map<string, OfficialVatRates>();
  for (const [code, e] of found) out.set(code, { standard: uniqueSorted(e.standard), other: uniqueSorted(e.other) });
  return out;
}

export interface ExpectedVatRates {
  code: string;
  standard: number;
  /** Every non-zero rate the country uses, standard included. */
  rates: number[];
}

/** The rates a pack applies on `day`, from its last nationwide rate set. */
export function packVatRates(pack: Pick<CountryPack, 'code' | 'indirectTax'>, day: string): ExpectedVatRates | null {
  const set = pack.indirectTax.rateSets.filter((s) => !s.subdivision && s.validFrom <= day).at(-1);
  const standard = set?.rates.find((r) => r.kind === 'standard')?.rate;
  if (!set || standard == null) return null;
  return { code: pack.code, standard, rates: uniqueSorted(set.rates.map((r) => r.rate).filter((r) => r > 0)) };
}

/**
 * Differences that are already understood, so the weekly job stays quiet
 * about them. TEDB lists regional rates next to the national ones; the packs
 * cover the national rates only.
 */
export const KNOWN_VAT_DIFFERENCES: Readonly<Record<string, readonly { rates: readonly number[]; reason: string }[]>> = {
  AT: [{ rates: [19], reason: 'Jungholz and Mittelberg (regional)' }],
  ES: [{ rates: [7], reason: 'Canary Islands IGIC (regional, not VAT)' }],
  FR: [{ rates: [13, 8.5, 1.05, 0.9], reason: 'Corsica and the overseas departments (regional)' }],
  GR: [{ rates: [17, 4], reason: 'reduced rates on some Aegean islands (regional)' }],
  PT: [{ rates: [22, 16], reason: 'Madeira and the Azores (regional)' }],
};

export type VatFinding =
  | { code: string; kind: 'no_official_data' }
  | { code: string; kind: 'standard_differs'; ours: number; official: number[] }
  /** Official rates the pack does not list. */
  | { code: string; kind: 'missing_here'; rates: number[] }
  /** Pack rates TEDB does not list. */
  | { code: string; kind: 'missing_official'; rates: number[] };

export function compareVatRates(
  expected: readonly ExpectedVatRates[],
  official: ReadonlyMap<string, OfficialVatRates>,
  known: Readonly<Record<string, readonly { rates: readonly number[] }[]>> = KNOWN_VAT_DIFFERENCES
): VatFinding[] {
  const findings: VatFinding[] = [];
  for (const ours of expected) {
    const theirs = official.get(ours.code);
    if (!theirs) {
      findings.push({ code: ours.code, kind: 'no_official_data' });
      continue;
    }
    if (!theirs.standard.includes(ours.standard)) {
      findings.push({ code: ours.code, kind: 'standard_differs', ours: ours.standard, official: theirs.standard });
    }
    const explained = new Set((known[ours.code] ?? []).flatMap((k) => k.rates));
    const all = new Set([...theirs.standard, ...theirs.other]);
    const missingHere = [...all].filter((r) => !ours.rates.includes(r) && !explained.has(r));
    const missingOfficial = ours.rates.filter((r) => !all.has(r) && !explained.has(r));
    if (missingHere.length) findings.push({ code: ours.code, kind: 'missing_here', rates: uniqueSorted(missingHere) });
    if (missingOfficial.length) findings.push({ code: ours.code, kind: 'missing_official', rates: uniqueSorted(missingOfficial) });
  }
  return findings;
}

/* ---------- Exchange-rate feeds ---------- */

/** How old the latest list may be before the feed counts as stuck. */
const FEED_MAX_AGE_DAYS: Record<RateSourceSpec['frequency'], number> = { daily: 10, monthly: 45, quarterly: 100 };

export type FeedFinding =
  | { source: string; kind: 'unavailable' }
  | { source: string; kind: 'stale'; date: string; ageDays: number };

/** Null when the feed answered with a recent, non-empty list. */
export function feedFinding(
  spec: Pick<RateSourceSpec, 'short' | 'frequency'>,
  list: RateList | null,
  today: string
): FeedFinding | null {
  if (!list || list.rows.length === 0) return { source: spec.short, kind: 'unavailable' };
  const ageDays = daysBetween(list.date, today);
  return ageDays > FEED_MAX_AGE_DAYS[spec.frequency] ? { source: spec.short, kind: 'stale', date: list.date, ageDays } : null;
}

/* ---------- Report ---------- */

export interface WatchResult {
  day: string;
  stale: StaleReview[];
  vat: VatFinding[];
  feeds: FeedFinding[];
}

export const hasFindings = (r: WatchResult) => r.stale.length + r.vat.length + r.feeds.length > 0;

const pct = (xs: readonly number[]) => xs.map((x) => `${x} %`).join(', ');

function vatLine(f: VatFinding): string {
  switch (f.kind) {
    case 'no_official_data':
      return `- **${f.code}**: TEDB returned no rates.`;
    case 'standard_differs':
      return `- **${f.code}**: standard rate is ${f.ours} % here, TEDB says ${pct(f.official)}.`;
    case 'missing_here':
      return `- **${f.code}**: TEDB lists ${pct(f.rates)}, the pack does not.`;
    case 'missing_official':
      return `- **${f.code}**: the pack lists ${pct(f.rates)}, TEDB does not.`;
  }
}

/** Markdown for the job summary and the GitHub issue. */
export function watchReport(r: WatchResult): string {
  const out = [`Compliance watch for ${r.day}.`, ''];
  if (!hasFindings(r)) return [...out, 'Everything matches.'].join('\n');
  if (r.vat.length) {
    out.push('## VAT rates against the EU Taxes in Europe Database', '', ...r.vat.map(vatLine), '');
    out.push(
      'Check the country against its tax authority, then fix the pack and its `verifiedAt`, or add the difference to `KNOWN_VAT_DIFFERENCES` in `packages/cz-compliance/src/compliance-watch.ts` with the reason.',
      ''
    );
  }
  if (r.feeds.length) {
    out.push('## Exchange-rate feeds', '');
    for (const f of r.feeds) {
      out.push(f.kind === 'unavailable' ? `- **${f.source}**: no list could be read.` : `- **${f.source}**: latest list is from ${f.date} (${f.ageDays} days old).`);
    }
    out.push('');
  }
  if (r.stale.length) {
    out.push(`## Packs not reviewed for more than ${REVIEW_MAX_AGE_DAYS} days`, '');
    for (const s of r.stale) out.push(`- **${s.code}**: last checked ${s.verifiedAt} (${s.ageDays} days ago).`);
    out.push('');
  }
  return out.join('\n');
}
