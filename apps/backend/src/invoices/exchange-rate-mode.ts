/**
 * How a foreign-currency document converts to the company's home currency
 * (Settings → Faktury → Kurz u faktur v cizí měně). The home currency is
 * CZK, or EUR for a Slovak company (`homeCurrencyOf`). A Slovak company
 * always gets the ECB rate of the day before the tax point (§ 26 ods. 1
 * zákona č. 222/2004 Z. z.), stored as `ecb_daily`; the settings below are
 * the Czech ones. Two separate choices:
 *
 * What the document prints (`tenants.invoice_form_prefs.exchangeRateMode`):
 *  - `cnb_daily`: the ČNB rate valid on the taxable supply date (DUZP, else
 *    the issue date); ČNB answers a weekend or holiday with the last working
 *    day's list (§ 38 odst. 1 ZDPH). A VAT payer always gets this one;
 *  - `none`: no conversion printed. Only for a company that is not a VAT
 *    payer, on a document that charges no VAT: a payer's tax document in a
 *    foreign currency must state the VAT in CZK (§ 29 odst. 2 ZDPH).
 *
 * Which rate reports, CZK totals and the income-tax estimate use
 * (`reportRateMode`):
 *  - `daily`: the rate stored on each document;
 *  - `annual`: the "jednotný kurz" of the year (§ 38 odst. 1 zákona
 *    o daních z příjmů), computed from ČNB month-end rates (uniform-rate.ts)
 *    unless the company typed its own for that year (`annualRates`).
 *    It never goes on a document: VAT needs the daily rate.
 *
 * The printed mode is stored on the document at issue
 * (`invoices.exchange_rate_mode`), so changing the setting later never
 * rewrites an issued document. Documents issued before this existed have
 * null there and keep printing exactly what they printed before; documents
 * issued with the old "annual" invoice setting keep `annual`.
 *
 * A company with another home currency (a pack country) gets the official
 * list of that currency (home-rates.ts), stored as that list's own mode
 * (`hmrc_monthly`, `nbp_daily`, `riksbank_daily`…), or `ecb_cross` when
 * the rate is an ECB cross rate. The setting `cnb_daily` then means "the
 * daily official rate", whichever list that is; it never prints ČNB.
 */

import { homeRateSource, rateSource, type HomeCurrency, type RateSourceId } from "@faktur/cz-compliance";
import type { RateOrigin } from "../exports/home-rates";

export const EXCHANGE_RATE_SETTINGS = ["cnb_daily", "none"] as const;
export type ExchangeRateSetting = (typeof EXCHANGE_RATE_SETTINGS)[number];

export const REPORT_RATE_MODES = ["daily", "annual"] as const;
export type ReportRateMode = (typeof REPORT_RATE_MODES)[number];

/** Stored mode of each official list a pack home currency converts at (rate-sources.ts in cz-compliance). */
const OFFICIAL_MODES = {
  nbp: "nbp_daily",
  mnb: "mnb_daily",
  bnr: "bnr_daily",
  riksbank: "riksbank_daily",
  nationalbanken: "dnb_daily",
  "norges-bank": "norgesbank_daily",
  hmrc: "hmrc_monthly",
  rba: "rba_daily",
  "bank-of-canada": "boc_daily",
  "us-treasury": "ustreasury_quarterly",
  estv: "estv_daily",
} as const satisfies Record<Exclude<RateSourceId, "ecb">, string>;

/**
 * Stored per document. `manual` = a rate typed by the user; `annual` only
 * on documents from the old setting. Keep in step with the
 * `invoices_exchange_rate_mode_check` constraint (migrations 0138, 0143).
 */
export const STORED_RATE_MODES = [
  "cnb_daily",
  "ecb_daily",
  "ecb_cross",
  "nbp_daily",
  "mnb_daily",
  "bnr_daily",
  "riksbank_daily",
  "dnb_daily",
  "norgesbank_daily",
  "hmrc_monthly",
  "rba_daily",
  "boc_daily",
  "ustreasury_quarterly",
  "estv_daily",
  "annual",
  "manual",
  "none",
] as const;
export type StoredRateMode = (typeof STORED_RATE_MODES)[number];

/** The stored mode for a rate from `origin` (HomeRate.source). */
export function rateModeOf(origin: RateOrigin): StoredRateMode {
  if (origin === "cnb") return "cnb_daily";
  if (origin === "ecb") return "ecb_daily";
  if (origin === "ecb_cross") return "ecb_cross";
  return OFFICIAL_MODES[origin];
}

/** The official list behind a stored mode, or null for ČNB, ECB and the non-list modes. */
export function officialSourceOfMode(mode: string | null | undefined): Exclude<RateSourceId, "ecb"> | null {
  const hit = (Object.entries(OFFICIAL_MODES) as [Exclude<RateSourceId, "ecb">, string][]).find(([, m]) => m === mode);
  return hit ? hit[0] : null;
}

/**
 * The mode a document of this home currency gets when the rate is not
 * known yet (the list could not be loaded): the list it would come from.
 */
export function homeRateMode(home: HomeCurrency): StoredRateMode {
  if (home === "CZK") return "cnb_daily";
  if (home === "EUR") return "ecb_daily";
  const official = homeRateSource(home);
  return official ? rateModeOf(official.spec.id as Exclude<RateSourceId, "ecb">) : "ecb_cross";
}

export interface AnnualRate {
  year: number;
  currency: string;
  /** CZK per 1 unit. */
  rate: number;
}

export interface ExchangeRateSettings {
  mode: ExchangeRateSetting;
  reportMode: ReportRateMode;
  /** The company's own jednotný kurz per year and currency; overrides the computed one. */
  annualRates: AnnualRate[];
}

type VatStatus = "payer" | "identified" | "non_payer";

/**
 * The company's rate settings from its stored prefs; old or unknown values
 * fall back to the daily ČNB rate. The old single setting "annual" (annual
 * rate printed on invoices) reads as daily on invoices + annual in reports.
 */
export function exchangeRateSettingsOf(prefs: unknown): ExchangeRateSettings {
  const p = (prefs ?? {}) as { exchangeRateMode?: unknown; reportRateMode?: unknown; annualRates?: unknown };
  const mode = (EXCHANGE_RATE_SETTINGS as readonly unknown[]).includes(p.exchangeRateMode) ? (p.exchangeRateMode as ExchangeRateSetting) : "cnb_daily";
  const reportMode = (REPORT_RATE_MODES as readonly unknown[]).includes(p.reportRateMode)
    ? (p.reportRateMode as ReportRateMode)
    : p.exchangeRateMode === "annual"
      ? "annual"
      : "daily";
  const annualRates = Array.isArray(p.annualRates)
    ? (p.annualRates as Partial<AnnualRate>[]).filter(
        (r): r is AnnualRate =>
          !!r &&
          typeof r.year === "number" &&
          Number.isInteger(r.year) &&
          typeof r.currency === "string" &&
          /^[A-Z]{3}$/.test(r.currency) &&
          typeof r.rate === "number" &&
          Number.isFinite(r.rate) &&
          r.rate > 0,
      )
    : [];
  return { mode, reportMode, annualRates };
}

/** The company's own rate for `currency` in `year`, or null when it has none. */
export function annualRateFor(rates: readonly AnnualRate[], currency: string, year: number): number | null {
  const code = currency.toUpperCase();
  return rates.find((r) => r.year === year && r.currency === code)?.rate ?? null;
}

/**
 * Whether the conversion may be left off the document: never for a VAT
 * payer, and only on a document that charges no VAT.
 */
export function mayHideConversion(vatStatus: VatStatus, totalVat: number): boolean {
  return vatStatus !== "payer" && Math.abs(totalVat) < 0.005;
}

/**
 * The mode a document gets at issue and where its rate comes from.
 *  - a rate typed on the draft wins (`manual`), unless it is the official
 *    rate of the document's day (the form's "Načíst z ČNB" button): the
 *    caller passes `manualIsOfficial` and it is stored as that list's mode;
 *  - `none` is honoured only when `mayHideConversion` allows it, otherwise
 *    the document prints the daily official conversion. The rate is still
 *    kept on a hidden document, for reports and exports.
 * The official mode is the list the rate really came from (`official`,
 * HomeRate.source), else the one the home currency would use.
 */
export function resolveRateMode(input: {
  setting: ExchangeRateSetting;
  vatStatus: VatStatus;
  totalVat: number;
  manualRate: number | null;
  manualIsOfficial?: boolean;
  /** Home currency; EUR (a Slovak company) converts at the ECB rate, a pack currency at its own list. */
  home?: HomeCurrency;
  /** Where the official rate of the day came from; null when it could not be loaded. */
  official?: RateOrigin | null;
}): { mode: StoredRateMode; source: "manual" | "official" } {
  const source = input.manualRate != null && input.manualRate > 0 && !input.manualIsOfficial ? "manual" : "official";
  if (input.setting === "none" && mayHideConversion(input.vatStatus, input.totalVat)) return { mode: "none", source };
  if (source === "manual") return { mode: "manual", source };
  return { mode: input.official ? rateModeOf(input.official) : homeRateMode(input.home ?? "CZK"), source };
}

/**
 * Whether a typed rate is the ČNB rate (`cnb`, CZK per 1 unit): the form
 * fills the button's rate rounded to 4 decimals.
 */
export function isCnbRate(typed: number, cnb: number | null | undefined): boolean {
  return cnb != null && cnb > 0 && Math.abs(typed - cnb) < 0.00005 + 1e-9;
}

/** Year of the day the rate belongs to (DUZP, else the issue date), in Prague time. */
export function rateYearOf(day: Date): number {
  return Number(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague", year: "numeric" }).format(day));
}

/** "DD.MM.YYYY" from a stored "YYYY-MM-DD". */
export function czechDay(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}.${m}.${y}`;
}

export interface RateLineLabels {
  fxRate: string;
  fxRateOn: string;
  fxRateEcbOn: string;
  /** ECB cross rate of a pack home currency: "{date}". */
  fxRateEcbCrossOn: string;
  /** Another official list on a day: "{bank}", "{date}". */
  fxRateBankOn: string;
  /** A monthly list (HMRC): "{bank}", "{month}" as MM/YYYY. */
  fxRateBankMonth: string;
  fxRateAnnual: string;
  fxRateManual: string;
}

/** `label` with each `{key}` replaced; split/join because a bilingual label holds a placeholder twice. */
function fill(label: string, vars: Record<string, string>): string {
  return Object.entries(vars).reduce((out, [k, v]) => out.split(`{${k}}`).join(v), label);
}

/**
 * The words before the rate on the PDF, per stored mode; null = print no
 * conversion at all. Documents from before the setting (`mode` null) keep
 * the old wording. Other banks keep the name they publish under (NBP,
 * HMRC, Riksbank); only ČNB and the ECB have a label per language.
 */
export function rateLineLabel(
  labels: RateLineLabels,
  invoice: { exchangeRateMode: string | null; exchangeRateDate: string | null },
  fallbackDay: Date | null,
): string | null {
  const iso = invoice.exchangeRateDate ?? (fallbackDay ? isoPragueDay(fallbackDay) : null);
  const day = iso ? czechDay(iso) : null;
  switch (invoice.exchangeRateMode) {
    case "none":
      return null;
    case "annual": {
      const year = invoice.exchangeRateDate ? invoice.exchangeRateDate.slice(0, 4) : fallbackDay ? String(rateYearOf(fallbackDay)) : "";
      return labels.fxRateAnnual.split("{year}").join(year).trim();
    }
    case "manual":
      return labels.fxRateManual;
    case "cnb_daily":
      return day ? fill(labels.fxRateOn, { date: day }) : labels.fxRate;
    case "ecb_daily":
      return day ? fill(labels.fxRateEcbOn, { date: day }) : labels.fxRate;
    case "ecb_cross":
      return day ? fill(labels.fxRateEcbCrossOn, { date: day }) : labels.fxRateManual;
    default: {
      const official = officialSourceOfMode(invoice.exchangeRateMode);
      if (!official) return labels.fxRate;
      const bank = rateSource(official)!.short;
      if (!iso) return labels.fxRateManual;
      // An HMRC list holds for a calendar month; its stored day is the first.
      if (invoice.exchangeRateMode === "hmrc_monthly") return fill(labels.fxRateBankMonth, { bank, month: `${iso.slice(5, 7)}/${iso.slice(0, 4)}` });
      return fill(labels.fxRateBankOn, { bank, date: day! });
    }
  }
}

/** Calendar day in Prague as YYYY-MM-DD (dates are stored as timestamps). */
export function isoPragueDay(day: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague", year: "numeric", month: "2-digit", day: "2-digit" }).format(day);
}
