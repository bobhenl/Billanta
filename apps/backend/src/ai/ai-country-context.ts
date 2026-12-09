import {
  INVOICE_CURRENCIES,
  countryPack,
  homeCurrencyForCountry,
  isEuCountry,
  isEuCrossBorderReverseCharge,
  parseVatId,
  isLegacyCountry,
  localized,
  packRateSetOn,
  standardVatRate,
  vatRatesOn,
} from "@faktur/cz-compliance";
import { tenantDocumentLanguage, tenantTaxCountry } from "../tenants/home-currency";

/** The usual picks first, as in the invoice form; then the rest of the shared list. */
const AI_COMMON_CURRENCIES = ["EUR", "USD", "GBP", "CZK", "PLN"];

/** Home currency first, then the same shared invoice currency list the form and the API accept. */
export function aiDraftCurrencies(homeCurrency: string): [string, ...string[]] {
  const home = homeCurrency.trim().toUpperCase();
  const rest = [...AI_COMMON_CURRENCIES, ...[...INVOICE_CURRENCIES].sort()].filter((c) => c !== home);
  return [home, ...new Set(rest)];
}

export type AiRateKind = "standard" | "reduced" | "super_reduced" | "parking" | "zero";

/**
 * What the AI needs to know about the issuing company's country to turn a
 * spoken or typed request into a draft: which languages and number/date
 * conventions to expect, which tax rates exist and which tax IDs a buyer
 * has. Built from the country pack, never from a CZ/SK assumption; CZ and
 * SK keep their own rates and IDs and their original prompts.
 */
export interface AiCountryContext {
  country: string;
  /** English country name, for the prompt. */
  countryName: string;
  /** CZ / SK: the original prompts, ARES / RPO lookups. */
  legacy: boolean;
  homeCurrency: string;
  /** Home currency first. */
  currencies: [string, ...string[]];
  documentLanguage: string;
  /** Base language codes the speaker will most likely use, most likely first. */
  inputLanguages: string[];
  /** BCP 47 locale the spoken or typed numbers and dates follow. */
  numberLocale: string;
  decimalSeparator: string;
  groupSeparator: string;
  dateOrder: "DMY" | "MDY" | "YMD";
  /** Between day, month and year in a numeric date: "." de-DE, "/" en-IE and ja-JP, "-" sv-SE. */
  dateSeparator: string;
  /** Charges VAT / GST on its invoices (tenants.vat_status = payer). */
  vatPayer: boolean;
  taxKind: "vat" | "gst" | "sales_tax" | "none";
  taxName: string | null;
  /** The nationwide rates in force today, highest first, always with 0. */
  vatRates: { rate: number; kind: AiRateKind }[];
  /** Rates depend on the state or province (US sales tax, CA HST/PST): any rate the speaker names is fine. */
  openRates: boolean;
  standardVatRate: number | null;
  taxIdKinds: { kind: string; label: string; example: string }[];
  /** EU member: buyers have VAT IDs checked in VIES, cross-border B2B is reverse charge. */
  euVat: boolean;
  /** The pack words a domestic reverse charge (DE § 13b, CZ § 92a…). */
  domesticReverseCharge: boolean;
  /** How the AI service looks a buyer up: ARES/RPO for CZ/SK, the backend's buyer lookup otherwise. */
  buyerLookup: "ares" | "registry";
}

export interface AiTenantFields {
  country?: string | null;
  defaultLocale?: string | null;
  dicVatPayer?: boolean | null;
  vatStatus?: string | null;
}

const LEGACY_NAMES: Record<string, string> = { CZ: "the Czech Republic", SK: "Slovakia" };
const LEGACY_LOCALES: Record<string, string> = { CZ: "cs-CZ", SK: "sk-SK" };
const LEGACY_INPUT: Record<string, string[]> = { CZ: ["cs", "sk", "en"], SK: ["sk", "cs", "en"] };
const LEGACY_TAX_IDS: Record<string, AiCountryContext["taxIdKinds"]> = {
  CZ: [
    { kind: "company", label: "IČO", example: "27604977" },
    { kind: "vat", label: "DIČ", example: "CZ27604977" },
  ],
  SK: [
    { kind: "company", label: "IČO", example: "35763469" },
    { kind: "tax", label: "DIČ", example: "2020273893" },
    { kind: "vat", label: "IČ DPH", example: "SK2020273893" },
  ],
};

/** "de" -> "de-DE": Intl picks the region's separators only with a region. */
function withRegion(locale: string, country: string): string {
  return locale.includes("-") ? locale : `${locale}-${country}`;
}

export function numberConventions(locale: string): Pick<AiCountryContext, "decimalSeparator" | "groupSeparator" | "dateOrder" | "dateSeparator"> {
  // 1234567.5: four digits are not grouped in some locales (es, et, lv), seven always are.
  const parts = new Intl.NumberFormat(locale).formatToParts(1234567.5);
  const decimalSeparator = parts.find((p) => p.type === "decimal")?.value ?? ".";
  const groupSeparator = parts.find((p) => p.type === "group")?.value ?? ",";
  const dateParts = new Intl.DateTimeFormat(locale, { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" }).formatToParts(
    new Date(Date.UTC(2026, 11, 5)),
  );
  const order = dateParts
    .filter((p) => p.type === "day" || p.type === "month" || p.type === "year")
    .map((p) => p.type[0]!.toUpperCase())
    .join("");
  const dateOrder = order === "MDY" || order === "YMD" ? order : "DMY";
  // Trimmed: "05. 12. 2026" (cs) separates with ". ", the model only needs the dot.
  const dateSeparator = dateParts.find((p) => p.type === "literal")?.value.trim() || ".";
  return { decimalSeparator, groupSeparator, dateOrder, dateSeparator };
}

function legacyRates(country: string, day: string): AiCountryContext["vatRates"] {
  const rates = [...new Set([...vatRatesOn(country, day), 0])].sort((a, b) => b - a);
  const top = rates[0];
  return rates.map((rate) => ({ rate, kind: rate === 0 ? "zero" : rate === top ? "standard" : "reduced" }));
}

/** `day` is the ISO date the draft is made on; the rates are the ones in force then. */
export function aiCountryContext(tenant: AiTenantFields | null | undefined, day: string): AiCountryContext {
  const country = tenantTaxCountry(tenant);
  const homeCurrency = homeCurrencyForCountry(country);
  const vatPayer = tenant?.vatStatus ? tenant.vatStatus === "payer" : tenant?.dicVatPayer === true;
  const base = {
    country,
    homeCurrency,
    currencies: aiDraftCurrencies(homeCurrency),
    documentLanguage: tenantDocumentLanguage(tenant),
    vatPayer,
  };

  if (isLegacyCountry(country)) {
    const numberLocale = LEGACY_LOCALES[country] ?? "cs-CZ";
    return {
      ...base,
      countryName: LEGACY_NAMES[country] ?? country,
      legacy: true,
      inputLanguages: LEGACY_INPUT[country] ?? ["cs", "en"],
      numberLocale,
      ...numberConventions(numberLocale),
      taxKind: "vat",
      taxName: "DPH",
      vatRates: legacyRates(country, day),
      openRates: false,
      standardVatRate: standardVatRate(country, day),
      taxIdKinds: LEGACY_TAX_IDS[country] ?? [],
      euVat: true,
      domesticReverseCharge: country === "CZ",
      buyerLookup: "ares",
    };
  }

  const pack = countryPack(country);
  const lang = base.documentLanguage;
  const numberLocale = withRegion(pack?.defaults?.documentLocale ?? pack?.locales[0] ?? "en", country);
  const set = packRateSetOn(country, day);
  const rates = new Map<number, AiRateKind>((set?.rates ?? []).map((r) => [r.rate, r.kind]));
  if (!rates.has(0)) rates.set(0, "zero");
  const taxKind = pack?.indirectTax.kind ?? "none";
  return {
    ...base,
    countryName: pack?.name ?? country,
    legacy: false,
    inputLanguages: [...new Set([...(pack?.locales ?? []).map((l) => l.split("-")[0]!.toLowerCase()), "en"])],
    numberLocale,
    ...numberConventions(numberLocale),
    taxKind,
    taxName: pack && taxKind !== "none" ? localized(pack.indirectTax.name, lang) : null,
    vatRates: taxKind === "none" ? [{ rate: 0, kind: "zero" }] : [...rates].map(([rate, kind]) => ({ rate, kind })).sort((a, b) => b.rate - a.rate),
    openRates: !!pack?.indirectTax.rateSets.some((s) => s.subdivision),
    standardVatRate: taxKind === "none" ? null : standardVatRate(country, day),
    taxIdKinds: (pack?.taxIds ?? []).map((t) => ({ kind: t.kind, label: localized(t.label, "en"), example: t.example })),
    euVat: !!pack?.euMember || isEuCountry(country),
    domesticReverseCharge: !!pack?.indirectTax.reverseChargeNote?.domestic,
    buyerLookup: "registry",
  };
}

/**
 * The country context for the public guest form, which has no company: the
 * country the visitor picked (or the site's country) and their page language.
 * A country without a pack falls back to CZ, the form's own default. The
 * visitor may type in the page language too, so it joins the expected input
 * languages.
 */
export function guestAiCountryContext(opts: { country?: string | null; locale?: string | null; vatPayer: boolean }, day: string): AiCountryContext {
  const asked = (opts.country ?? "").trim().toUpperCase();
  const country = isLegacyCountry(asked) || countryPack(asked) ? asked : "CZ";
  const lang = (opts.locale ?? "").trim().toLowerCase().split("-")[0] ?? "";
  const ctx = aiCountryContext({ country, defaultLocale: /^[a-z]{2}$/.test(lang) ? lang : null, vatStatus: opts.vatPayer ? "payer" : "non_payer" }, day);
  if (!ctx.legacy && /^[a-z]{2}$/.test(lang) && !ctx.inputLanguages.includes(lang)) ctx.inputLanguages = [...ctx.inputLanguages, lang];
  return ctx;
}

/**
 * Whether an AI draft of a pack-country company starts with reverse charge
 * ticked: an EU cross-border B2B supply to a buyer with a VAT ID, or a
 * reverse charge the speaker asked for where the pack has a domestic one
 * (DE § 13b). Only a pre-filled box: the person still issues the invoice.
 * CZ / SK drafts never set it, as before (their § 92a needs a code).
 */
export function aiDraftReverseCharge(
  ctx: Pick<AiCountryContext, "legacy" | "country" | "domesticReverseCharge" | "taxKind">,
  seller: { vatStatus?: string | null },
  buyer: { country?: string | null; vatId?: string | null; mentioned?: boolean | null },
): boolean {
  if (ctx.legacy || ctx.taxKind === "none") return false;
  const registered = !!seller.vatStatus && seller.vatStatus !== "non_payer";
  if (!registered) return false;
  const buyerCountry = buyer.country?.trim().toUpperCase() || (buyer.vatId ? parseVatId(buyer.vatId)?.country : null) || null;
  if (isEuCrossBorderReverseCharge({ sellerCountry: ctx.country, sellerVatRegistered: true, buyerCountry, buyerVatId: buyer.vatId })) return true;
  return buyer.mentioned === true && ctx.domesticReverseCharge && (!buyerCountry || buyerCountry === ctx.country);
}

/**
 * Columns an AI draft sets beyond the column defaults: the document
 * language (the column default is 'cs', wrong for a Slovak company) and,
 * for a pack country, the reverse-charge box. CZ / SK drafts never pre-tick
 * reverse charge, as before.
 */
export function aiDraftDocumentFields(
  tenant: AiTenantFields,
  day: string,
  buyer: { country?: string | null; vatId?: string | null; mentioned?: boolean | null },
): { language?: string; reverseCharge?: boolean } {
  const ctx = aiCountryContext(tenant, day);
  if (ctx.legacy) return { language: ctx.documentLanguage };
  return { language: ctx.documentLanguage, reverseCharge: aiDraftReverseCharge(ctx, tenant, buyer) };
}

/** Whether `rate` is one the company can put on a line, so a guessed rate outside the pack is dropped. */
export function isAllowedAiRate(ctx: Pick<AiCountryContext, "vatPayer" | "vatRates" | "openRates" | "taxKind">, rate: number | null | undefined): boolean {
  if (rate == null) return true;
  if (!ctx.vatPayer || ctx.taxKind === "none") return false;
  if (ctx.openRates) return rate >= 0 && rate <= 30;
  return ctx.vatRates.some((r) => r.rate === rate);
}
