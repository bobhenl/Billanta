import { countryPack } from './countries/index.js';
import type { CountryTaxDeadline, LocalizedText, Source, TaxDeadlineAudience } from './countries/types.js';
import type { VatStatus } from './vat-status.js';

/**
 * Tax calendar of a country pack (DE, AT, GB, US…), the counterpart of
 * `tax-deadlines.ts` for CZ/SK. A pack takes part when its `deadlines()`
 * cite a source and a `checked` date; unreviewed packs stay hidden, so a
 * wrong date never reaches a user just because a pack exists.
 *
 * Keys are `<country>.<kind>` in lower case (`de.vat_return_monthly`), stable
 * across years, so a user can pick a kind on the dashboard, mark one
 * deadline done (`<key>:<date>`) or mute a whole kind. They go into the
 * varchar(32) `kind` columns of `tax_deadline_marks` / `tax_deadline_mutes`
 * and the dashboard config, so the contract keeps them at 32 characters.
 */
export interface PackTaxDeadline {
  /** `de.vat_return_monthly` */
  key: string;
  kind: string;
  /** ISO date, already moved to the next working day where the law says so. */
  date: string;
  daysLeft: number;
  title: LocalizedText;
  appliesTo?: LocalizedText;
  audience: TaxDeadlineAudience;
  frequency?: CountryTaxDeadline['frequency'];
  /** The period the return or payment covers, when there is one. */
  period?: { from: string; to: string };
  /** The authority sets the real date per taxpayer; this is the usual one. */
  estimated: boolean;
  source: Source;
  checked: string;
}

/** One kind of deadline a company can pick on the dashboard. */
export interface PackTaxKind {
  key: string;
  title: LocalizedText;
  appliesTo?: LocalizedText;
  /** Shown only once the company picks it. */
  optIn: boolean;
  estimated: boolean;
  source: Source;
}

export interface PackTaxProfile {
  country: string;
  vatStatus: VatStatus;
  /** A company (GmbH, BV, AB…): no deadlines meant for sole traders. */
  legalEntity: boolean;
  /** Holiday region (DE Land, CH canton) that moves deadlines off its holidays; national holidays when unset. */
  region?: string | null;
}

/** Valid shape of a pack deadline key; also what the API accepts for marks and mutes. */
export const PACK_TAX_KEY = /^[a-z]{2}\.[a-z0-9_]{1,29}$/;
export const isPackTaxKey = (value: string) => PACK_TAX_KEY.test(value);

/**
 * Company and partnership forms of the pack countries, told from the end of
 * the registered name, so a GmbH or BV does not get sole-trader deadlines.
 * The German "e.K." is a sole trader and is deliberately left out.
 */
const PACK_LEGAL_FORM =
  /(\bg?GmbH|\bUG \(haftungsbeschränkt\)|\bAG|\bKG|\bOHG|\bB\.?\s?V\.?|\bN\.?\s?V\.?|\bAB|\bApS|\bA\/S|\bOyj?|\bOÜ|\bAS|\bSIA|\bUAB|\bS\.?à\s?r\.?\s?l\.?|\bSARL|\bS\.?A\.?|\bLtd\.?|\bLimited|\bp\.?l\.?c\.?)\s*$/i;

/** A company in one of the pack countries (GmbH, BV, AB, Oy, SIA, Ltd…), told from its registered name. */
export const isPackLegalEntityName = (legalName: string | null | undefined) => PACK_LEGAL_FORM.test((legalName ?? '').trim());

type Reviewed = CountryTaxDeadline & { source: Source; checked: string };
const reviewed = (d: CountryTaxDeadline): d is Reviewed => !!d.source && !!d.checked;

/** The pack with a deadline list; CZ and SK use `tax-deadlines.ts` instead. */
function calendarPack(country: string | null | undefined) {
  const pack = countryPack((country ?? '').trim());
  if (!pack?.deadlines || pack.code === 'CZ' || pack.code === 'SK') return null;
  return pack as typeof pack & { deadlines: NonNullable<typeof pack.deadlines> };
}

/** True when the country has a reviewed tax calendar (CZ and SK use `tax-deadlines.ts` instead). */
export function hasPackTaxCalendar(country: string | null | undefined): boolean {
  const pack = calendarPack(country);
  return !!pack && pack.deadlines(new Date().getFullYear()).some(reviewed);
}

/** Does a deadline concern this company? Non-registered businesses see only the `everyone` and sole-trader items. */
export function packDeadlineApplies(d: Pick<CountryTaxDeadline, 'audience'>, profile: Omit<PackTaxProfile, 'country'>): boolean {
  const audience = d.audience ?? 'vat';
  if (audience === 'sole_trader') return !profile.legalEntity;
  if (audience === 'everyone') return true;
  // An identified person (CZ term, used for EU-only registrations) files EU lists but no domestic return.
  if (audience === 'ec_sales_list') return profile.vatStatus !== 'non_payer';
  return profile.vatStatus === 'payer';
}

const asText = (v: CountryTaxDeadline['appliesTo']): LocalizedText | undefined => (typeof v === 'string' ? { en: v } : v);

/**
 * Kinds of the company's country that concern it, in calendar order of the
 * current year (kinds that only start next year come last).
 */
export function packTaxKinds(profile: PackTaxProfile, year = new Date().getFullYear()): PackTaxKind[] {
  const pack = calendarPack(profile.country);
  if (!pack) return [];
  const prefix = `${pack.code.toLowerCase()}.`;
  const kinds = new Map<string, PackTaxKind>();
  for (const y of [year, year + 1]) {
    for (const d of pack.deadlines(y)) {
      const key = prefix + d.kind;
      if (kinds.has(key) || !reviewed(d) || !packDeadlineApplies(d, profile)) continue;
      const appliesTo = asText(d.appliesTo);
      kinds.set(key, {
        key,
        title: d.title,
        ...(appliesTo ? { appliesTo } : {}),
        optIn: d.optIn === true,
        estimated: d.estimated === true,
        source: d.source,
      });
    }
  }
  return [...kinds.values()];
}

/** The keys shown when the company has not picked any: every kind that concerns it except the opt-in ones. */
export function defaultPackTaxKeys(profile: PackTaxProfile): string[] {
  return packTaxKinds(profile)
    .filter((k) => !k.optIn)
    .map((k) => k.key);
}

/**
 * The saved choice (dashboard config `taxDeadlines`) narrowed to the keys
 * this company still has, or the defaults when nothing is saved. Keys of
 * another country (the company moved) or the CZ kinds are dropped.
 */
export function chosenPackTaxKeys(profile: PackTaxProfile, saved: readonly string[] | null | undefined): string[] {
  if (!saved) return defaultPackTaxKeys(profile);
  const known = new Set(packTaxKinds(profile).map((k) => k.key));
  return saved.filter((k) => known.has(k));
}

const startOfDay = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
const isoToUtc = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d);
};

/**
 * Reviewed deadlines of the company's country within `horizonDays`, soonest
 * first. `keys` are the kinds the company picked (`chosenPackTaxKeys`);
 * without them the defaults are used. Every default filing frequency is
 * listed (the app does not know which one the tax office assigned); the
 * user mutes or unpicks the ones that do not apply. `today` is a local Date
 * or an ISO day.
 */
export function upcomingPackDeadlines(
  profile: PackTaxProfile,
  today: Date | string = new Date(),
  horizonDays = 45,
  keys?: readonly string[],
): PackTaxDeadline[] {
  const pack = calendarPack(profile.country);
  if (!pack) return [];
  const start = typeof today === 'string' ? isoToUtc(today) : startOfDay(today);
  const year = new Date(start).getUTCFullYear();
  const wanted = new Set(keys ?? defaultPackTaxKeys(profile));
  const prefix = `${pack.code.toLowerCase()}.`;
  const out: PackTaxDeadline[] = [];
  for (const y of [year, year + 1]) {
    for (const d of pack.deadlines(y, profile.region)) {
      const key = prefix + d.kind;
      if (!wanted.has(key) || !reviewed(d) || !packDeadlineApplies(d, profile)) continue;
      const daysLeft = Math.round((isoToUtc(d.date) - start) / 86_400_000);
      if (daysLeft < 0 || daysLeft > horizonDays) continue;
      const appliesTo = asText(d.appliesTo);
      out.push({
        key,
        kind: d.kind,
        date: d.date,
        daysLeft,
        title: d.title,
        ...(appliesTo ? { appliesTo } : {}),
        audience: d.audience ?? 'vat',
        ...(d.frequency ? { frequency: d.frequency } : {}),
        ...(d.period ? { period: d.period } : {}),
        estimated: d.estimated === true,
        source: d.source,
        checked: d.checked,
      });
    }
  }
  return out.sort((a, b) => a.daysLeft - b.daysLeft || a.key.localeCompare(b.key));
}
