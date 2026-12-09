import { COUNTRY_PACKS, countryPack } from './countries/index.js';
import type { CountryPack, CountryTaxIdKind, LocalizedText, Subdivision, TaxRateSet } from './countries/types.js';
import { isValidIban } from './bank-account-validator.js';
import type { HybridFlavor } from './factur-x.js';
import { hasPackTaxCalendar } from './pack-tax-deadlines.js';
import { paymentQrScheme, type PaymentQrScheme, type PaymentQrSchemeInput } from './payment-qr-scheme.js';
import { isWeekend, publicHolidayOn, type PublicHoliday } from './public-holidays.js';
import { ACTIVE_COUNTRIES, COUNTRY_CODE_PATTERN, isActiveCountry } from './tenant-country.js';
import { legacyVatRatesOn, VAT_RATES } from './vat-rates.js';
import { isEuCountry } from './vat-status.js';

/**
 * One place that answers "which rules does this company follow" for both
 * apps. CZ and SK keep running on the original modules (ARES, ISDOC, SPAYD,
 * the VAT filings); every other tax country is served from its country pack
 * with the generic path: pack VAT rates, pack tax IDs, EU reverse charge
 * wording and an EPC QR code. Callers branch on `legacy`, never on a list of
 * country codes, so opening a country stays a configuration change.
 */

/** A deployment's list of extra countries: `PL,DE`, `all`, or empty. */
export type CountryList = readonly string[] | 'all';

/** Parses an env value such as EXTRA_COUNTRIES (`"PL, de"`, `"all"`, empty). */
export function parseCountryList(raw: string | null | undefined): CountryList {
  const value = (raw ?? '').trim();
  if (value.toLowerCase() === 'all') return 'all';
  return value
    .split(',')
    .map((c) => c.trim().toUpperCase())
    .filter((c) => COUNTRY_CODE_PATTERN.test(c));
}

/**
 * Whether a company may pick `code` as its tax country: CZ and SK always,
 * a registered pack only when the deployment lists it, so production can
 * open countries one by one.
 */
export function isEnabledCountry(code: string | null | undefined, extra: CountryList = []): boolean {
  const upper = (code ?? '').trim().toUpperCase();
  if (isActiveCountry(upper)) return true;
  if (!countryPack(upper)) return false;
  return extra === 'all' || extra.includes(upper);
}

/** CZ, SK, then the enabled packs in alphabetical order. */
export function enabledCountries(extra: CountryList = []): string[] {
  const packs = (extra === 'all' ? Object.keys(COUNTRY_PACKS) : extra).filter((c) => isEnabledCountry(c, extra) && !isActiveCountry(c));
  return [...ACTIVE_COUNTRIES, ...[...new Set(packs)].sort()];
}


/** `text` in `lang`: the exact tag, then its language (de-CH → de), then English. */
export function localized(text: LocalizedText, lang: string | null | undefined): string {
  return (lang && (text[lang] || text[lang.split('-')[0]!])) || text.en;
}

/** Where a tax ID is stored on tenants / contacts: the two legacy columns or `tax_ids[key]`. */
export type TaxIdColumn = 'ico' | 'dic' | 'tax_ids';

export interface TaxIdField {
  kind: CountryTaxIdKind;
  column: TaxIdColumn;
  /** Key in `tax_ids` when `column` is `tax_ids`, else the column name. */
  key: string;
  label: LocalizedText;
  example: string;
  normalize(value: string): string;
  validate(value: string): boolean;
  requiredOnInvoice: boolean;
  /** The printed line, when the pack words it (TH branch). */
  format?(value: string, lang: string): string;
}

/**
 * The tax ID fields a company of a pack country fills in. The company
 * register number goes into `ico` and the VAT ID into `dic`, because the
 * PDF, UBL and the contact lookups already read those two columns; the
 * rest (DE Steuernummer, IT codice fiscale…) into `tax_ids`. Empty for CZ
 * and SK, whose IČO / DIČ / IČ DPH fields stay as they are.
 */
export function taxIdFields(code: string | null | undefined): TaxIdField[] {
  const pack = packFor(code);
  if (!pack) return [];
  const used = new Set<string>();
  return pack.taxIds.map((spec) => {
    let column: TaxIdColumn = spec.kind === 'company' ? 'ico' : spec.kind === 'vat' ? 'dic' : 'tax_ids';
    // A second ID of the same kind (US EIN + state ID…) cannot share the column.
    if (column !== 'tax_ids' && used.has(column)) column = 'tax_ids';
    const base = spec.key ?? spec.kind;
    let key: string = column === 'tax_ids' ? base : column;
    for (let i = 2; used.has(key); i++) key = `${base}${i}`;
    used.add(key);
    return {
      kind: spec.kind,
      column,
      key,
      label: spec.label,
      example: spec.example,
      normalize: spec.normalize,
      validate: spec.validate,
      requiredOnInvoice: spec.requiredOnInvoice,
      ...(spec.format ? { format: spec.format } : {}),
    };
  });
}

/** The label of the VAT ID (`dic`) and the company ID (`ico`) for a pack country, else null (CZ/SK keep IČO / DIČ). */
export function taxIdLabel(code: string | null | undefined, column: 'ico' | 'dic', lang: string): string | null {
  const field = taxIdFields(code).find((f) => f.column === column);
  return field ? localized(field.label, lang) : null;
}

/**
 * Checks and normalises the IDs of a pack-country company. Returns the
 * normalised values, or the key of the first invalid one. Empty values are
 * allowed: a sole trader may have no register number and a small business
 * no VAT ID. CZ / SK input is returned untouched (their DTOs validate it).
 */
export function normalizeTaxIds(
  code: string | null | undefined,
  input: { ico?: string | null; dic?: string | null; taxIds?: Record<string, string> | null }
): { ok: true; ico?: string | null; dic?: string | null; taxIds?: Record<string, string> } | { ok: false; invalid: string } {
  const fields = taxIdFields(code);
  if (fields.length === 0) return { ok: true, ico: input.ico, dic: input.dic, taxIds: input.taxIds ?? undefined };
  const out: { ok: true; ico?: string | null; dic?: string | null; taxIds?: Record<string, string> } = { ok: true };
  const check = (field: TaxIdField, raw: string | null | undefined): string | null | undefined | false => {
    if (raw === undefined) return undefined;
    const value = (raw ?? '').trim();
    if (!value) return null;
    const normalized = field.normalize(value);
    return field.validate(normalized) ? normalized : false;
  };
  for (const field of fields) {
    if (field.column === 'tax_ids') continue;
    const value = check(field, field.column === 'ico' ? input.ico : input.dic);
    if (value === false) return { ok: false, invalid: field.key };
    if (value !== undefined) out[field.column] = value;
  }
  // A pack without a company or VAT ID kind leaves that column free-form.
  for (const column of ['ico', 'dic'] as const) {
    if (!fields.some((f) => f.column === column) && input[column] !== undefined) out[column] = input[column]?.trim() || null;
  }
  if (input.taxIds) {
    const taxIds: Record<string, string> = {};
    for (const [key, raw] of Object.entries(input.taxIds)) {
      const field = fields.find((f) => f.column === 'tax_ids' && f.key === key);
      // Keys the pack does not know (left over from another country) are kept as typed.
      if (!field) {
        if (raw?.trim()) taxIds[key] = raw.trim();
        continue;
      }
      const value = check(field, raw);
      if (value === false) return { ok: false, invalid: key };
      if (value) taxIds[key] = value;
    }
    out.taxIds = taxIds;
  }
  return out;
}

const packFor = (code: string | null | undefined): CountryPack | undefined => {
  const upper = (code ?? '').trim().toUpperCase();
  return isActiveCountry(upper) ? undefined : countryPack(upper);
};

/** Whether the company runs on the original CZ / SK code paths. */
export const isLegacyCountry = (code: string | null | undefined): boolean => isActiveCountry((code ?? '').trim().toUpperCase());

/**
 * The CZ/SK-only features, so the UI can hide them and the API can refuse
 * them for other countries: ARES / RPO lookups, the CZ and SK VAT filings
 * and EPO files, ISDOC, SPAYD / PAY by square, the datová schránka, EET,
 * the OSVČ tax tools and the Czech accounting exports.
 */
export interface CountryFeatures {
  registryLookup: boolean;
  vatFilings: boolean;
  isdoc: boolean;
  czPaymentQr: boolean;
  dataBox: boolean;
  eet: boolean;
  selfEmployedTaxTools: boolean;
  accountingExports: boolean;
  /** CZ / SK tax deadlines on the dashboard and in reminders. */
  taxDeadlines: boolean;
  /** The country pack's reviewed tax calendar (pack-tax-deadlines.ts) instead of the CZ / SK one. */
  packTaxCalendar: boolean;
  /** A read-only report mapping the period to the pack's return boxes. */
  packReturnSummary: boolean;
  /** The domestic reverse-charge codes of the Czech kontrolní hlášení. */
  domesticReverseChargeCodes: boolean;
  /**
   * The reverse-charge option on the invoice form. Off where the pack has no
   * VAT-style tax to shift (US sales tax, HK with no consumption tax): ticking
   * it would only drop the tax and print a note no law there knows.
   */
  reverseCharge: boolean;
  /** Poland only: the KSeF FA(3) file the company uploads itself (generateKsefFa3Xml). */
  ksefFile: boolean;
  /** The pack's e-invoicing lists XRechnung (Germany): the XRechnung UBL file and the Leitweg-ID of public buyers. */
  xrechnung: boolean;
  /** The hybrid PDF/A-3 with CII inside (factur-x.ts): ZUGFeRD in Germany, Factur-X in France. Null elsewhere. */
  hybridPdf: HybridFlavor | null;
  /** Fio banka's own API connection: a Czech / Slovak bank, of no use to an account elsewhere. */
  fioBank: boolean;
  /** The CZ / SK accountant directory and an accountant's public listing in it. */
  accountantDirectory: boolean;
  /** Imports from the Czech / Slovak invoicing apps (Fakturoid, iDoklad, SuperFaktura…). */
  czSkImportSources: boolean;
  /** Payout imports from the Czech creator platforms (Herohero, Forendors), which pay out to Czech and Slovak creators only. */
  czSkPayoutPlatforms: boolean;
  /** The invoice can print a payment QR code: SPAYD / PAY by square in CZ / SK, EPC or the Swiss QR-bill where the pack lists them. */
  paymentQr: boolean;
}

/** Every e-invoice format the pack lists in any of its mandates. */
function einvoiceFormats(code: string): Set<string> {
  return new Set(packFor(code)?.einvoicing.flatMap((m) => m.formats) ?? []);
}

export function countryFeatures(code: string | null | undefined): CountryFeatures {
  const upper = (code ?? '').trim().toUpperCase();
  const legacy = isActiveCountry(upper);
  const cz = upper === 'CZ';
  const formats = einvoiceFormats(upper);
  return {
    registryLookup: legacy,
    vatFilings: legacy,
    isdoc: legacy,
    czPaymentQr: legacy,
    dataBox: cz,
    eet: cz,
    selfEmployedTaxTools: legacy,
    accountingExports: legacy,
    taxDeadlines: legacy,
    packTaxCalendar: !legacy && hasPackTaxCalendar(upper),
    packReturnSummary: !legacy && countryPack(upper)?.returnSummary != null,
    domesticReverseChargeCodes: cz,
    reverseCharge: !hasNoReverseCharge(upper),
    ksefFile: upper === 'PL',
    xrechnung: formats.has('xrechnung'),
    hybridPdf: formats.has('zugferd') ? 'zugferd' : formats.has('facturx') ? 'facturx' : null,
    fioBank: legacy,
    accountantDirectory: legacy,
    czSkImportSources: legacy,
    czSkPayoutPlatforms: legacy,
    // Only the codes the invoice prints: FPS (HK) or PayNow (SG) are listed in their packs but not generated.
    paymentQr: legacy || (packFor(upper)?.payments.qr ?? []).some((q) => q === 'epc' || q === 'swiss_qr'),
  };
}

/**
 * The customer countries a company counts as home, for the "abroad" filter of
 * its invoice list: CZ and SK together for a Czech or Slovak company (one
 * market, long shared), only its own country for a pack company.
 */
export function homeMarketCountries(code: string | null | undefined): string[] {
  const upper = (code ?? '').trim().toUpperCase();
  return !upper || isActiveCountry(upper) ? ['CZ', 'SK'] : [upper];
}

/** The usual payment term in days: 14 in CZ / SK, else the pack's default, else 14. */
export function countryPaymentTermsDays(code: string | null | undefined): number {
  const upper = (code ?? '').trim().toUpperCase();
  if (!upper || isActiveCountry(upper)) return 14;
  return countryPack(upper)?.defaults?.paymentTermsDays ?? 14;
}

/**
 * Whether contacts in this country can carry a Leitweg-ID (XRechnung BT-10,
 * the routing ID of German public buyers). Keyed on the buyer's country.
 */
export function buyerHasLeitwegId(buyerCountry: string | null | undefined): boolean {
  return einvoiceFormats((buyerCountry ?? '').trim().toUpperCase()).has('xrechnung');
}

/**
 * The rate set in force on `date` (ISO day) for a pack country: the last
 * nationwide set whose `validFrom` is not after the day. Sets for a
 * subdivision (US states, CA provinces) are skipped: the company's state is
 * not known yet, so it picks the rate by hand.
 */
export function packRateSetOn(code: string, date: string): TaxRateSet | null {
  const pack = packFor(code);
  if (!pack || pack.indirectTax.kind === 'none') return null;
  const day = date.slice(0, 10);
  let found: TaxRateSet | null = null;
  for (const set of pack.indirectTax.rateSets) {
    if (set.subdivision) continue;
    if (set.validFrom <= day && (!found || set.validFrom >= found.validFrom)) found = set;
  }
  return found;
}

/**
 * The VAT rates a payer can choose on an invoice dated `date`, highest
 * first, always with 0 (exempt and reverse-charge lines). CZ / SK return
 * the current rates from VAT_RATES regardless of the date, as before.
 */
export function vatRateChoices(code: string | null | undefined, date: string): number[] {
  const upper = (code ?? '').trim().toUpperCase();
  if (upper === 'CZ' || upper === 'SK') return [...VAT_RATES[upper].rates];
  const set = packRateSetOn(upper, date);
  const rates = new Set<number>((set?.rates ?? []).map((r) => r.rate));
  rates.add(0);
  return [...rates].sort((a, b) => b - a);
}

/**
 * The rates in force on `date` (the taxable supply day), for the forms:
 * like vatRateChoices, but CZ / SK follow VAT_RATE_HISTORY too, so a Slovak
 * invoice for December 2024 work still offers 20 %.
 */
export function vatRatesOn(code: string | null | undefined, date: string): number[] {
  const upper = (code ?? '').trim().toUpperCase();
  if (upper === 'CZ' || upper === 'SK') return [...legacyVatRatesOn(upper, date)];
  return vatRateChoices(upper, date);
}

/**
 * The rate a new line starts with: the standard rate on `date` for a VAT
 * payer, null (no VAT column) otherwise; 0 for a payer in a country whose
 * pack has no nationwide rate (US sales tax is picked by hand).
 */
export function defaultLineVatRate(code: string | null | undefined, vatPayer: boolean, date: string): number | null {
  if (!vatPayer) return null;
  return standardVatRate(code, date) ?? 0;
}

/** The standard rate on `date`, the default for a new line; null when the country has none. */
export function standardVatRate(code: string | null | undefined, date: string): number | null {
  const upper = (code ?? '').trim().toUpperCase();
  if (upper === 'CZ' || upper === 'SK') return Math.max(...legacyVatRatesOn(upper, date));
  const set = packRateSetOn(upper, date);
  const standard = set?.rates.find((r) => r.kind === 'standard') ?? null;
  return standard ? standard.rate : set?.rates.length ? Math.max(...set.rates.map((r) => r.rate)) : null;
}

const euCode = (c: string | null | undefined) => {
  const u = (c ?? '').trim().toUpperCase();
  return u === 'GR' ? 'EL' : u;
};

export interface ReverseChargeInput {
  sellerCountry: string | null | undefined;
  /** The seller is registered for VAT (payer or identified person). */
  sellerVatRegistered: boolean;
  buyerCountry: string | null | undefined;
  buyerVatId: string | null | undefined;
  buyerIsPerson?: boolean;
}

/**
 * Whether a B2B supply of services crosses an EU border so that the buyer
 * accounts for the VAT (art. 44 and 196 of Directive 2006/112/EC): both
 * parties in different member states, the seller VAT-registered and the
 * buyer a business with a VAT ID. Without the buyer's VAT ID the seller
 * cannot prove the buyer is a taxable person and charges its own VAT.
 */
export function isEuCrossBorderReverseCharge(input: ReverseChargeInput): boolean {
  if (!input.sellerVatRegistered || input.buyerIsPerson) return false;
  const seller = euCode(input.sellerCountry);
  const buyer = euCode(input.buyerCountry);
  if (!seller || !buyer || seller === buyer) return false;
  if (!isEuCountry(seller) || !isEuCountry(buyer)) return false;
  return !!input.buyerVatId?.trim();
}

// Art. 226(11a) of Directive 2006/112/EC requires the words "Reverse charge"; the article reference helps the buyer's accountant.
const EU_REVERSE_CHARGE_EN = 'Reverse charge – the customer accounts for the VAT (Article 196 of Directive 2006/112/EC).';

/**
 * The reverse-charge note of a pack country in the document language and,
 * when that is not English, the English line too, because the buyer sits in
 * another member state. The pack's own wording first (DE "Steuerschuldnerschaft
 * des Leistungsempfängers" is prescribed by § 14a Abs. 5 UStG), else the
 * directive's. Null for CZ / SK, whose PDF keeps its § 92a / § 69 texts,
 * and for a pack with no VAT-style tax (US, HK), where the EU wording would
 * be wrong.
 */
export function reverseChargeWording(sellerCountry: string | null | undefined, lang: string, kind: 'cross_border' | 'domestic' = 'cross_border'): string[] | null {
  const upper = (sellerCountry ?? '').trim().toUpperCase();
  if (isActiveCountry(upper) || hasNoReverseCharge(upper)) return null;
  const note = packFor(upper)?.indirectTax.reverseChargeNote;
  const text = kind === 'domestic' ? note?.domestic ?? note?.crossBorder : note?.crossBorder;
  if (!text) return [EU_REVERSE_CHARGE_EN];
  const local = localized(text, lang);
  return local === text.en || lang === 'en' ? [text.en] : [local, text.en];
}

/**
 * A pack whose tax has no reverse charge: US sales tax is owed by the seller
 * or self-assessed as use tax by the buyer, never shifted on the invoice, and
 * HK has no consumption tax at all.
 */
export function hasNoReverseCharge(code: string | null | undefined): boolean {
  const kind = packFor(code)?.indirectTax.kind;
  return kind === 'sales_tax' || kind === 'none';
}

/**
 * What the seller block of a pack-country invoice says when the seller is not
 * registered for the tax. The pack's own exemption note first (CA, CH, JP…).
 * A VAT or GST country without one gets a plain English statement, so the
 * buyer sees why no tax is charged ("Not registered for GST." in AU, NZ, SG);
 * in other languages the caller keeps its label. False where any such line
 * would mislead: a US seller has no single registration (each state's permit
 * is separate) and HK has no consumption tax. Null for CZ / SK.
 */
export function unregisteredSellerNote(sellerCountry: string | null | undefined, lang: string): string | false | null {
  const pack = packFor(sellerCountry);
  if (!pack) return null;
  if (hasNoReverseCharge(sellerCountry)) return false;
  const own = smallBusinessNote(sellerCountry, lang);
  if (own) return own;
  return lang === 'en' ? `Not registered for ${localized(pack.indirectTax.name, 'en')}.` : null;
}

/** The pack's small-business exemption note (Kleinunternehmer, franchise en base…), for a seller that does not charge VAT. */
export function smallBusinessNote(sellerCountry: string | null | undefined, lang: string): string | null {
  const note = packFor(sellerCountry)?.indirectTax.smallBusiness?.invoiceNote;
  return note ? localized(note, lang) : null;
}

/** Local name of the consumption tax (MwSt., VAT, TVA…), null for CZ / SK. */
export function indirectTaxName(code: string | null | undefined, lang: string): string | null {
  const pack = packFor(code);
  return pack && pack.indirectTax.kind !== 'none' ? localized(pack.indirectTax.name, lang) : null;
}

/**
 * The tax's name for column headings and totals in one document language:
 * the pack's short form where it sets one for that language (CA 'TPS/TVH' in
 * French, CH 'MWST' in German), the English name for English. Null otherwise,
 * so the label keeps the language's own word (a French "TVA" stays on an AU
 * invoice rather than turning into "GST").
 */
export function indirectTaxShortName(code: string | null | undefined, lang: string): string | null {
  const tax = packFor(code)?.indirectTax;
  if (!tax || tax.kind === 'none') return null;
  const base = lang.split('-')[0]!;
  return tax.shortName?.[lang] ?? tax.shortName?.[base] ?? (base === 'en' ? tax.name.en : null);
}

/**
 * The heading of an issued invoice for a pack-country seller, null for CZ / SK
 * (they keep their own labels). The title the law prescribes ('Tax invoice'
 * in AU, NZ, SG) when the seller is registered; plain 'Invoice' where no tax
 * invoice exists (US sales tax, no consumption tax) or the seller is not
 * registered; null otherwise, so the caller keeps its default.
 */
export function packInvoiceTitle(code: string | null | undefined, lang: string, taxRegistered: boolean): string | null {
  const pack = packFor(code);
  if (!pack) return null;
  const title = pack.invoice.title?.standard;
  if (title && taxRegistered) return localized(title, lang);
  const kind = pack.indirectTax.kind;
  if (!taxRegistered || kind === 'sales_tax' || kind === 'none') return lang === 'en' ? 'Invoice' : null;
  return null;
}

/** A pack's tax rounding resolved for one document. */
export interface DocumentTaxRounding {
  mode: 'down' | 'half_up' | 'up';
  /** Decimals of the rounded tax: the pack currency's minor units, 2 in any other currency. */
  decimals: number;
}

/**
 * The tax rounding a seller of `country` applies on a document in
 * `currency`, or null for the default (tax per rate rounded half up to two
 * decimals, the CZ/SK way). JP: per rate per invoice, to whole yen.
 */
export function packTaxRounding(country: string | null | undefined, currency: string | null | undefined): DocumentTaxRounding | null {
  const pack = packFor(country);
  const rule = pack?.invoice.taxRounding;
  if (!pack || !rule) return null;
  const same = (currency ?? pack.currency).trim().toUpperCase() === pack.currency;
  return { mode: rule.mode, decimals: same ? pack.currencyMinorUnits : 2 };
}

/**
 * Rounds a tax amount once, the way `rounding` says. Symmetric around zero,
 * so a credit note's tax is the exact negative of the invoice's. The 1e-6
 * snap first drops float noise (0.1 * 3 = 0.30000000000000004), or a
 * truncation would lose a whole unit on it.
 */
export function roundTaxAmount(amount: number, rounding: DocumentTaxRounding): number {
  const factor = 10 ** rounding.decimals;
  const scaled = Math.round(Math.abs(amount) * factor * 1e6) / 1e6;
  const units = rounding.mode === 'down' ? Math.floor(scaled) : rounding.mode === 'up' ? Math.ceil(scaled) : Math.floor(scaled + 0.5);
  const out = (Math.sign(amount) * units) / factor;
  return out === 0 ? 0 : out;
}

/**
 * The mark a reduced-rate line carries and the legend explaining it, for a
 * pack that requires one (JP), else null.
 */
export function packReducedRateMark(country: string | null | undefined, lang: string): { mark: string; legend: string } | null {
  const rule = packFor(country)?.invoice.reducedRateMark;
  return rule ? { mark: rule.mark, legend: localized(rule.legend, lang) } : null;
}

/** Whether `rate` is one of the pack's reduced rates on `date` (not standard, not zero). */
export function isPackReducedRate(country: string | null | undefined, rate: number | null | undefined, date: string): boolean {
  if (rate == null) return false;
  const set = packRateSetOn((country ?? '').trim().toUpperCase(), date);
  return !!set?.rates.some((r) => r.rate === rate && (r.kind === 'reduced' || r.kind === 'super_reduced'));
}

/** ISO days of the public holidays of a pack country in `year`; empty for CZ / SK (they have public-holidays.ts) and unknown codes. */
export function packHolidays(code: string | null | undefined, year: number, region?: string | null): string[] {
  const pack = packFor(code);
  if (!pack) return [];
  return pack.holidays(year, isPackHolidayRegion(pack.code, region) ? region!.trim().toUpperCase() : null);
}

/** Regions with their own holidays (DE Länder, CH cantons); empty when the pack has none. */
export function packHolidayRegions(code: string | null | undefined): readonly Subdivision[] {
  return packFor(code)?.holidayRegions ?? [];
}

/** Whether `region` is one of the country's holiday regions, e.g. 'DE-BY' for DE. */
export function isPackHolidayRegion(code: string | null | undefined, region: string | null | undefined): boolean {
  const wanted = (region ?? '').trim().toUpperCase();
  return !!wanted && packHolidayRegions(code).some((r) => r.code === wanted);
}

const packHolidayCache = new Map<string, Set<string>>();
const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * The public holiday on `date` in the tax country: public-holidays.ts for
 * CZ / SK (with names), the pack's list for the rest (key `publicHoliday`,
 * the pack has no names). Lives here and not in public-holidays.ts because
 * the packs import that module.
 */
export function countryHolidayOn(date: Date, country: string | null | undefined, region?: string | null): PublicHoliday | null {
  const upper = (country ?? '').trim().toUpperCase();
  if (!packFor(upper)) return publicHolidayOn(date, upper);
  const area = isPackHolidayRegion(upper, region) ? region!.trim().toUpperCase() : '';
  const id = `${upper}:${area}:${date.getFullYear()}`;
  let days = packHolidayCache.get(id);
  if (!days) {
    days = new Set(packHolidays(upper, date.getFullYear(), area || null));
    packHolidayCache.set(id, days);
  }
  return days.has(isoDay(date)) ? { date: new Date(date.getFullYear(), date.getMonth(), date.getDate()), key: 'publicHoliday', name: '' } : null;
}

/** `region` (DE Land, CH canton) adds its holidays; an unknown or empty one means national holidays only. */
export function isCountryWorkingDay(date: Date, country: string | null | undefined, region?: string | null): boolean {
  return !isWeekend(date) && !countryHolidayOn(date, country, region);
}

/** `date` itself when it is a working day in `country` (and `region`), otherwise the next one. */
export function nextCountryWorkingDay(date: Date, country: string | null | undefined, region?: string | null): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  while (!isCountryWorkingDay(d, country, region)) d.setDate(d.getDate() + 1);
  return d;
}

/**
 * The payment QR an invoice of `sellerCountry` carries. CZ / SK keep
 * `paymentQrScheme` (SPAYD or PAY by square). A pack country gets the EPC
 * code when its pack lists it, the amount is in EUR and the account is an
 * IBAN (EPC069-12 covers SEPA credit transfers in euro only); otherwise no
 * QR at all rather than a Czech one its banks cannot read.
 */
export function paymentQrSchemeFor(
  sellerCountry: string | null | undefined,
  input: PaymentQrSchemeInput
): PaymentQrScheme | 'epc' | null {
  const upper = (sellerCountry ?? '').trim().toUpperCase();
  if (!upper || isActiveCountry(upper)) return paymentQrScheme(input);
  const pack = packFor(upper);
  if (!pack?.payments.qr?.includes('epc')) return null;
  if (input.currency.trim().toUpperCase() !== 'EUR') return null;
  return isValidIban(input.payeeIban) ? 'epc' : null;
}

/**
 * Whether invoices of `sellerCountry` carry the Swiss QR-bill (payment part
 * and receipt). Only packs that list `swiss_qr` do: CH and LI, whose banks
 * expect it instead of an EPC code.
 */
export function hasSwissQrBill(sellerCountry: string | null | undefined): boolean {
  return packFor(sellerCountry)?.payments.qr?.includes('swiss_qr') ?? false;
}
