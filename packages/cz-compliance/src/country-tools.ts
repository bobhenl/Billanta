import { countryPack } from './countries/index.js';
import type {
  CountryPack,
  EInvoiceMandate,
  IndirectTax,
  InvoiceField,
  InvoiceRequirement,
  LocalizedText,
  Source,
  TaxRate,
} from './countries/types.js';
import { isActiveCountry } from './tenant-country.js';

/**
 * Data for the public tools (VAT calculator, invoice requirements, tax
 * calendar, school lessons) of a country served from its pack. CZ and SK
 * keep their own, richer tools, so every function here answers null for
 * them. Everything returned is plain data (no functions), so a server page
 * can hand it to a client component as props.
 *
 * Which variants are worth their own indexable URL is decided here too, from
 * the pack's content and never from a list of country codes, so a new pack
 * shows up on the site by itself once the deployment opens it.
 */

/** The public tools that have a page per country: `/calculators/<tool>/<cc>`. */
export const COUNTRY_TOOLS = ['vat', 'invoice-requirements', 'tax-calendar'] as const;
export type CountryTool = (typeof COUNTRY_TOOLS)[number];

const packOf = (code: string | null | undefined): CountryPack | undefined => {
  const upper = (code ?? '').trim().toUpperCase();
  return isActiveCountry(upper) ? undefined : countryPack(upper);
};

export interface ToolTaxRate {
  rate: number;
  kind: TaxRate['kind'];
  /** English note from the pack (what the rate covers). */
  appliesTo?: string;
}

export interface ToolRegionRate {
  /** ISO 3166-2, e.g. 'US-CA'. */
  code: string;
  name: string;
  validFrom: string;
  rates: ToolTaxRate[];
}

export interface CountryVatView {
  code: string;
  kind: IndirectTax['kind'];
  name: LocalizedText;
  currency: string;
  minorUnits: number;
  /** Nationwide rates in force on the day asked for, highest first; empty when only regions have rates (US). */
  rates: ToolTaxRate[];
  validFrom: string | null;
  /** The next nationwide set already announced, so a page never hides a known change. */
  upcoming: { validFrom: string; rates: ToolTaxRate[] } | null;
  /** Rates of states / provinces / regions (US sales tax, CA HST, the Canary Islands…), in force on the day. */
  regions: ToolRegionRate[];
  smallBusiness: { threshold: number; currency: string; invoiceNote: LocalizedText; source?: Source } | null;
  registrationThreshold: { amount: number; currency: string } | null;
  reverseCharge: { domestic?: LocalizedText; crossBorder?: LocalizedText } | null;
  source: Source | null;
  verifiedAt: string;
}

const plainRates = (rates: readonly TaxRate[]): ToolTaxRate[] =>
  [...rates]
    .sort((a, b) => b.rate - a.rate)
    .map((r) => ({ rate: r.rate, kind: r.kind, ...(r.appliesTo ? { appliesTo: r.appliesTo } : {}) }));

/**
 * The consumption tax of a pack country on `date` (ISO day). Nationwide
 * sets and region sets are kept apart: a US state rate is not a choice a
 * Texan company has, so the calculator asks for the region first.
 */
export function countryVatView(code: string | null | undefined, date: string): CountryVatView | null {
  const pack = packOf(code);
  if (!pack) return null;
  const day = date.slice(0, 10);
  const tax = pack.indirectTax;
  const national = tax.rateSets.filter((s) => !s.subdivision);
  const current = national.filter((s) => s.validFrom <= day).sort((a, b) => b.validFrom.localeCompare(a.validFrom))[0] ?? null;
  const next = national.filter((s) => s.validFrom > day).sort((a, b) => a.validFrom.localeCompare(b.validFrom))[0] ?? null;

  const regionCodes = [...new Set(tax.rateSets.filter((s) => s.subdivision).map((s) => s.subdivision!))];
  const regions: ToolRegionRate[] = [];
  for (const sub of regionCodes) {
    const set = tax.rateSets
      .filter((s) => s.subdivision === sub && s.validFrom <= day)
      .sort((a, b) => b.validFrom.localeCompare(a.validFrom))[0];
    if (!set) continue;
    const name = pack.subdivisions?.find((s) => s.code === sub)?.name ?? sub;
    regions.push({ code: sub, name, validFrom: set.validFrom, rates: plainRates(set.rates) });
  }
  regions.sort((a, b) => a.name.localeCompare(b.name, 'en'));

  return {
    code: pack.code,
    kind: tax.kind,
    name: tax.name,
    currency: pack.currency,
    minorUnits: pack.currencyMinorUnits,
    rates: current ? plainRates(current.rates) : [],
    validFrom: current?.validFrom ?? null,
    upcoming: next ? { validFrom: next.validFrom, rates: plainRates(next.rates) } : null,
    regions,
    smallBusiness: tax.smallBusiness
      ? {
          threshold: tax.smallBusiness.threshold,
          currency: tax.smallBusiness.currency,
          invoiceNote: tax.smallBusiness.invoiceNote,
          ...(tax.smallBusiness.source ? { source: tax.smallBusiness.source } : {}),
        }
      : null,
    registrationThreshold: tax.registrationThreshold ?? null,
    reverseCharge: tax.reverseChargeNote ?? null,
    source: tax.source ?? null,
    verifiedAt: pack.verifiedAt,
  };
}

/** Whether the tax has any rate to calculate with (nationwide or by region). False for HK, QA: no VAT at all. */
export const hasCalculableTax = (view: CountryVatView): boolean =>
  view.kind !== 'none' && (view.rates.some((r) => r.rate > 0) || view.regions.some((r) => r.rates.some((x) => x.rate > 0)));

export interface CountryInvoiceView {
  code: string;
  currency: string;
  title: { standard: LocalizedText; simplified?: LocalizedText } | null;
  requirements: InvoiceRequirement[];
  /**
   * At least one item rests on a law or an authority's rule. False when the
   * pack says every item is just common practice (Hong Kong has no statute
   * on invoice content).
   */
  statutory: boolean;
  simplifiedThreshold: { amount: number; currency: string } | null;
  numbering: { gapless: boolean; multipleSeries: boolean; seriesRegistration: boolean };
  homeCurrencyTaxRequired: boolean;
  retentionYears: number;
  einvoicing: EInvoiceMandate[];
  source: Source | null;
  verifiedAt: string;
}

/** A requirement whose `rule` is 'practice' or missing has no legal source of its own. */
export const isStatutoryRequirement = (r: InvoiceRequirement): boolean => !!r.rule && r.rule.trim().toLowerCase() !== 'practice';

export function countryInvoiceView(code: string | null | undefined): CountryInvoiceView | null {
  const pack = packOf(code);
  if (!pack) return null;
  const inv = pack.invoice;
  return {
    code: pack.code,
    currency: pack.currency,
    title: inv.title ?? null,
    requirements: inv.requirements.map((r) => ({ ...r })),
    statutory: inv.requirements.some(isStatutoryRequirement),
    simplifiedThreshold: inv.simplifiedThreshold ?? null,
    numbering: { gapless: inv.numbering.gapless, multipleSeries: inv.numbering.multipleSeries, seriesRegistration: !!inv.numbering.seriesRegistration },
    homeCurrencyTaxRequired: inv.homeCurrencyTaxRequired,
    retentionYears: inv.retentionYears,
    // Copies without functions; sorted so the nearest obligation comes first ('in_force' sorts before any date).
    einvoicing: pack.einvoicing.map((m) => ({ ...m })).sort((a, b) => a.from.localeCompare(b.from)),
    source: inv.source ?? null,
    verifiedAt: pack.verifiedAt,
  };
}

export interface ToolDeadline {
  date: string;
  kind: string;
  title: LocalizedText;
  appliesTo?: string | LocalizedText;
}

/** The pack's tax deadlines in `year`, by date; null when the pack has no calendar (HK, …). */
export function countryDeadlineList(code: string | null | undefined, year: number): ToolDeadline[] | null {
  const pack = packOf(code);
  if (!pack?.deadlines) return null;
  return pack
    .deadlines(year)
    .map((d) => ({ date: d.date, kind: d.kind, title: d.title, ...(d.appliesTo ? { appliesTo: d.appliesTo } : {}) }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind));
}

/**
 * A calendar with only a date or two is a thin page (one line of content
 * under a heading), so it is served but not indexed. Four dates a year is
 * the smallest real calendar among the packs (quarterly VAT returns).
 */
export const MIN_INDEXED_DEADLINES = 4;

/** Whether the tool has a page for the country at all (otherwise the route answers 404). */
export function countryToolAvailable(tool: CountryTool, code: string | null | undefined, year: number): boolean {
  if (!packOf(code)) return false;
  if (tool === 'tax-calendar') return (countryDeadlineList(code, year)?.length ?? 0) > 0;
  return true;
}

/**
 * Whether the country's page carries enough of its own content to be
 * indexed and listed in the sitemap. A page that exists but says "this
 * country has no VAT" or "there is no law on invoice content" stays
 * reachable and linked, but noindex: it answers a visitor's question, yet
 * it is the same short notice for every such country.
 */
export function countryToolIndexable(tool: CountryTool, code: string | null | undefined, date: string): boolean {
  if (!countryToolAvailable(tool, code, Number(date.slice(0, 4)))) return false;
  if (tool === 'vat') {
    const view = countryVatView(code, date);
    return !!view && hasCalculableTax(view);
  }
  if (tool === 'invoice-requirements') return !!countryInvoiceView(code)?.statutory;
  return (countryDeadlineList(code, Number(date.slice(0, 4)))?.length ?? 0) >= MIN_INDEXED_DEADLINES;
}

/**
 * The UI languages a country page is published (indexed) in: English, then
 * the country's own languages that the site has (`de-AT` → `de`). People
 * look up a country's tax rules in its language or in English; a Czech or
 * Polish copy of the UK VAT page would be a near-duplicate with no audience
 * of its own, so it is served (the UI is translated) but noindex.
 */
export function countryToolLocales(code: string | null | undefined, siteLocales: readonly string[]): string[] {
  const pack = packOf(code);
  if (!pack) return [];
  const wanted = ['en', ...pack.locales.map((l) => l.split('-')[0]!.toLowerCase())];
  return [...new Set(wanted)].filter((l) => siteLocales.includes(l));
}

/** Rounds to the currency's minor units (JPY 0, most 2). */
const roundTo = (n: number, digits: number) => {
  const f = 10 ** digits;
  return Math.round((n + Number.EPSILON) * f) / f;
};

/** Tax on a net amount and the net part of a gross amount, rounded the way the currency is written. */
export function taxFromNet(net: number, rate: number, minorUnits = 2): { net: number; tax: number; gross: number } {
  const tax = roundTo((net * rate) / 100, minorUnits);
  return { net: roundTo(net, minorUnits), tax, gross: roundTo(net + tax, minorUnits) };
}

export function taxFromGross(gross: number, rate: number, minorUnits = 2): { net: number; tax: number; gross: number } {
  const net = roundTo(gross / (1 + rate / 100), minorUnits);
  return { net, tax: roundTo(gross - net, minorUnits), gross: roundTo(gross, minorUnits) };
}

/** Topics of the school lessons that depend on a country's tax rules. */
export type LessonTopic = 'vat_rates' | 'invoice_content' | 'vat_registration' | 'tax_point' | 'cross_border';

export type CountryQuizQuestion =
  | { id: 'no_tax' }
  | { id: 'standard_rate'; rate: number }
  | { id: 'reduced_rates'; rates: number[] }
  | { id: 'tax_from_net'; rate: number; net: number; tax: number; gross: number; currency: string }
  | { id: 'tax_from_gross'; rate: number; net: number; tax: number; gross: number; currency: string }
  | { id: 'registration'; amount: number; currency: string }
  | { id: 'small_business'; amount: number; currency: string; note: LocalizedText }
  | { id: 'required_fields'; fields: InvoiceField[] }
  | { id: 'document_title'; title: LocalizedText }
  | { id: 'gapless'; gapless: boolean }
  | { id: 'retention'; years: number }
  | { id: 'supply_date'; required: boolean }
  | { id: 'home_currency'; required: boolean; currency: string }
  | { id: 'reverse_charge'; wording: LocalizedText }
  | { id: 'customer_vat_id'; required: boolean }
  | { id: 'einvoicing'; from: string | null };

/** Fields asked for in "name what an invoice must show": the ones that apply always, in pack order, at most six. */
const ALWAYS_FIELDS = (reqs: readonly InvoiceRequirement[]) => reqs.filter((r) => !r.when).map((r) => r.field).slice(0, 6);

/**
 * Practice questions with their answers for a lesson topic, built from the
 * country's pack, so a teacher outside Czechia and Slovakia gets the same
 * exercise with the numbers of their own country. Questions the pack has no
 * data for are left out rather than answered with a guess. Example amounts
 * are 1,000 in the home currency.
 */
export function countryLessonQuiz(code: string | null | undefined, topic: LessonTopic, date: string): CountryQuizQuestion[] {
  const vat = countryVatView(code, date);
  const inv = countryInvoiceView(code);
  if (!vat || !inv) return [];
  const taxed = hasCalculableTax(vat);
  const standard = vat.rates.find((r) => r.kind === 'standard')?.rate ?? null;
  const out: CountryQuizQuestion[] = [];
  const has = (field: InvoiceField) => inv.requirements.some((r) => r.field === field);

  if (topic === 'vat_rates') {
    if (!taxed || standard == null) return [{ id: 'no_tax' }];
    out.push({ id: 'standard_rate', rate: standard });
    const reduced = [...new Set(vat.rates.filter((r) => r.kind !== 'standard' && r.rate > 0).map((r) => r.rate))];
    out.push({ id: 'reduced_rates', rates: reduced });
    const fromNet = taxFromNet(1000, standard, vat.minorUnits);
    out.push({ id: 'tax_from_net', rate: standard, ...fromNet, currency: vat.currency });
    const fromGross = taxFromGross(1000, standard, vat.minorUnits);
    out.push({ id: 'tax_from_gross', rate: standard, ...fromGross, currency: vat.currency });
  }

  if (topic === 'vat_registration') {
    if (!taxed) return [{ id: 'no_tax' }];
    if (vat.registrationThreshold) out.push({ id: 'registration', ...vat.registrationThreshold });
    if (vat.smallBusiness) out.push({ id: 'small_business', amount: vat.smallBusiness.threshold, currency: vat.smallBusiness.currency, note: vat.smallBusiness.invoiceNote });
    if (out.length === 0 && standard != null) out.push({ id: 'standard_rate', rate: standard });
  }

  if (topic === 'invoice_content') {
    const fields = ALWAYS_FIELDS(inv.requirements);
    if (fields.length) out.push({ id: 'required_fields', fields });
    if (inv.title) out.push({ id: 'document_title', title: inv.title.standard });
    out.push({ id: 'gapless', gapless: inv.numbering.gapless });
    out.push({ id: 'retention', years: inv.retentionYears });
  }

  if (topic === 'tax_point') {
    out.push({ id: 'supply_date', required: has('supply_date') });
    const b2b = inv.einvoicing.find((m) => m.scope === 'b2b');
    out.push({ id: 'einvoicing', from: b2b ? b2b.from : null });
  }

  if (topic === 'cross_border') {
    if (!taxed) return [{ id: 'no_tax' }];
    out.push({ id: 'home_currency', required: inv.homeCurrencyTaxRequired, currency: vat.currency });
    const wording = vat.reverseCharge?.crossBorder ?? vat.reverseCharge?.domestic;
    if (wording) out.push({ id: 'reverse_charge', wording });
    out.push({ id: 'customer_vat_id', required: has('customer_vat_id') });
  }

  return out;
}
