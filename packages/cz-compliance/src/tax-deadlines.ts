import { isVatStatus, type VatStatus } from './vat-status.js';
import { nextWorkingDay } from './public-holidays.js';

/**
 * Czech tax & insurance deadlines for the dashboard reminder (a calendar only,
 * no filings are tracked). Tax rows come from the official Finanční správa
 * calendar (backend `dashboard/tax-calendar.ts`, passed in as `official`); insurance advances and the
 * annual overviews aren't in it, so those — and everything, when the official
 * source is unreachable — are computed here (shared by the dashboard widget and the iCal feed): statutory due days, with a day on
 * a weekend or public holiday moved to the next working day (§ 33 daňového řádu).
 */

export const TAX_DEADLINE_KINDS = [
  'vat_monthly',
  'vat_quarterly',
  'control_statement',
  'vat_other',
  'vat_identified',
  'ec_sales_list',
  'health',
  'social',
  'income_tax',
  'flat_tax',
  'overviews',
  'payroll',
  'road_tax',
  'property_tax'
] as const;
export type TaxDeadlineKind = (typeof TAX_DEADLINE_KINDS)[number];

export interface TaxDeadline {
  kind: TaxDeadlineKind;
  date: Date;
  /** Whole days from today (0 = today). */
  daysLeft: number;
  /** Official wording (Finanční správa rows of the same kind on that day). */
  details?: string[];
  /**
   * Due only if something happened in the period and the app could not see
   * that it did (identified person: a service bought from abroad; souhrnné
   * hlášení: a service to an EU business). Shown as "only if …".
   */
  conditional?: boolean;
}

/**
 * What decides which deadlines apply to the account. `activity` lists the
 * months ("YYYY-MM") the app saw something in; missing = unknown (iCal feed),
 * and the conditional rows are then kept and flagged.
 */
export interface TaxProfile {
  country: string;
  vatStatus: VatStatus;
  /** s.r.o., a.s. …: no OSVČ insurance advances, no flat tax, no overviews. */
  legalEntity: boolean;
  /** Paušální režim from Settings (null = not answered). Only changes the default kinds, see defaultTaxDeadlineKinds. */
  flatTax?: boolean | null;
  activity?: {
    /** Months with an issued invoice for a service to a business in another EU state. */
    euSalesMonths: string[];
    /** Months with an expense from a supplier abroad (identified person: VAT due under reverse charge), over the last year. */
    foreignPurchaseMonths: string[];
  };
}

/** A row of `GET /api/v1/dashboard/tax-calendar`. */
export interface OfficialTaxEvent {
  date: string;
  tax: string;
  description: string;
  kind: 'vat' | 'vat_other' | 'income_tax' | 'flat_tax' | 'payroll' | 'road_tax' | 'property_tax' | 'other';
  quarterly: boolean;
}

/** Kinds the official calendar covers; the rest are always computed locally. */
const OFFICIAL_KINDS: readonly TaxDeadlineKind[] = ['vat_monthly', 'vat_quarterly', 'vat_other', 'income_tax', 'flat_tax', 'payroll', 'road_tax', 'property_tax'];

/**
 * What a company sees until it picks its own set in the dashboard customizer
 * (`true`/`false` = legacy plátce/neplátce). `flatTax` is the paušální režim
 * answer from Settings: there the one monthly flat tax replaces the social
 * and health advances, and there is no income tax return and no overviews
 * (§ 2a and § 7a ZDP). Unknown keeps the classic OSVČ set. Payroll, road and
 * property tax can't be told from the data, so they are never on by default.
 * A Slovak SZČO has no paušální daň (§ 2a ZDP is Czech law), so an answer
 * left over from when the company was Czech is ignored for `country` SK;
 * otherwise it would swap the SZČO's health and social advances for a flat
 * tax that `relevantTaxDeadlineKinds` then hides, leaving none of them.
 */
export function defaultTaxDeadlineKinds(status: VatStatus | boolean, flatTax: boolean | null = null, country = 'CZ'): TaxDeadlineKind[] {
  const s: VatStatus = isVatStatus(status) ? status : status ? 'payer' : 'non_payer';
  const vat: TaxDeadlineKind[] = s === 'payer' ? ['vat_monthly', 'ec_sales_list'] : s === 'identified' ? ['vat_identified', 'ec_sales_list'] : [];
  if (flatTax === true && country.toUpperCase() !== 'SK') return [...vat, 'flat_tax'];
  return [...vat, 'health', 'social', 'income_tax', 'overviews'];
}

const VAT_KINDS: readonly TaxDeadlineKind[] = ['vat_monthly', 'vat_quarterly', 'vat_other', 'vat_identified', 'ec_sales_list'];
/** Only a payer files the regular return and kontrolní hlášení (§101c ZDPH); OSS and the like are payer-only too. */
const PAYER_ONLY: readonly TaxDeadlineKind[] = ['vat_monthly', 'vat_quarterly', 'vat_other'];
const OSVC_ONLY: readonly TaxDeadlineKind[] = ['health', 'social', 'flat_tax', 'overviews'];
/** Czech-only: paušální daň and the ČSSZ / health-insurer overviews. */
const CZ_ONLY: readonly TaxDeadlineKind[] = ['flat_tax', 'overviews'];

/**
 * Drops the kinds that can't apply to this account (a chosen kind that doesn't fit is hidden, not deleted).
 * `control_statement` is never picked by hand, it follows from `vat_quarterly` (see `withImpliedTaxDeadlineKinds`).
 */
export function relevantTaxDeadlineKinds(kinds: readonly TaxDeadlineKind[], profile: TaxProfile): TaxDeadlineKind[] {
  const country = profile.country.toUpperCase();
  // Every kind here is a Czech or Slovak deadline; a pack country (DE, PL…)
  // would otherwise get the Czech calendar, so it gets none until it has its own.
  if (country && country !== 'CZ' && country !== 'SK') return [];
  const sk = country === 'SK';
  return kinds.filter((k) => {
    if (k === 'control_statement') return false;
    if (profile.legalEntity && OSVC_ONLY.includes(k)) return false;
    if (sk && CZ_ONLY.includes(k)) return false;
    if (profile.vatStatus === 'non_payer' && VAT_KINDS.includes(k)) return false;
    if (profile.vatStatus === 'identified' && PAYER_ONLY.includes(k)) return false;
    if (profile.vatStatus === 'payer' && k === 'vat_identified') return false;
    return true;
  });
}

/**
 * A Czech legal entity files kontrolní hlášení for every month even when its
 * VAT period is a quarter (§ 101e odst. 1 ZDPH), so a quarterly company also
 * gets the monthly rows. A Slovak payer files kontrolný výkaz for its own tax
 * period (§ 78a ods. 3 ZoDPH), so nothing changes there.
 */
export function withImpliedTaxDeadlineKinds(kinds: readonly TaxDeadlineKind[], profile: Pick<TaxProfile, 'country' | 'legalEntity'>): TaxDeadlineKind[] {
  const cz = profile.country.toUpperCase() !== 'SK';
  return cz && profile.legalEntity && kinds.includes('vat_quarterly') && !kinds.includes('control_statement') ? [...kinds, 'control_statement'] : [...kinds];
}

const monthKeyOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

/**
 * Applies the account's activity to the conditional kinds; a deadline on the
 * 25th covers the month before it. Souhrnné hlášení without an EU service
 * that month is dropped. An identified person's return is due for a month
 * with a foreign purchase or an EU service sale; without either it stays, flagged "only if …", only when the account has
 * bought abroad at all in the window `activity` covers (a year): a regular
 * ad buyer may simply not have booked this month's invoice yet, while
 * someone who never buys abroad would only be nagged by it.
 */
export function applyTaxActivity(deadlines: TaxDeadline[], profile: TaxProfile): TaxDeadline[] {
  const out: TaxDeadline[] = [];
  for (const d of deadlines) {
    if (d.kind !== 'ec_sales_list' && d.kind !== 'vat_identified') {
      out.push(d);
      continue;
    }
    const period = monthKeyOf(new Date(d.date.getFullYear(), d.date.getMonth() - 1, 1));
    const a = profile.activity;
    // The identified person's return also carries services sold to EU businesses (ř. 21).
    const due = a ? (d.kind === 'ec_sales_list' ? a.euSalesMonths : [...a.foreignPurchaseMonths, ...a.euSalesMonths]) : null;
    if (due?.includes(period)) out.push(d);
    else if (!a || (d.kind === 'vat_identified' && a.foreignPurchaseMonths.length > 0)) out.push({ ...d, conditional: true });
  }
  return out;
}

/** Upcoming deadlines for this account: relevant kinds only, conditional rows flagged or dropped (see `applyTaxActivity`). */
export function taxDeadlinesFor(
  kinds: readonly TaxDeadlineKind[],
  profile: TaxProfile,
  official: OfficialTaxEvent[] | null,
  today = new Date(),
  horizonDays = 45
): TaxDeadline[] {
  const chosen = withImpliedTaxDeadlineKinds(relevantTaxDeadlineKinds(kinds, profile), profile);
  return applyTaxActivity(mergeTaxDeadlines(chosen, official, today, horizonDays, profile.country), profile);
}

/** s.r.o., spol. s r.o., a.s., v.o.s., k.s., z.s., z.ú., o.p.s., družstvo, SE at the end of the registered name. */
const LEGAL_FORM = /(s\.?\s?r\.\s?o\.|spol\.|a\.\s?s\.|v\.\s?o\.\s?s\.|k\.\s?s\.|z\.\s?s\.|z\.\s?ú\.|o\.\s?p\.\s?s\.|družstvo|\bSE)\s*$/i;

/** A company (not an OSVČ / SZČO), told from the legal form at the end of its registered name. */
export const isLegalEntityName = (legalName: string | null | undefined) => LEGAL_FORM.test((legalName ?? '').trim());

const day = (y: number, m: number, d: number) => new Date(y, m, d);

/**
 * Slovak due days where they differ from the Czech ones; `[]` = no fixed day
 * worth a calendar row. Sociálne poistenie SZČO do 8. dňa nasledujúceho
 * mesiaca (§ 139 zákona č. 461/2003 Z. z.); zdravotné poistenie do 8. dňa
 * like the Czech one (§ 24 zákona č. 580/2004 Z. z.); daňové priznanie FO
 * a PO do 31. marca (§ 49 ods. 1 zákona č. 595/2003 Z. z.); daň
 * z motorových vozidiel do 31. januára (zákon č. 361/2014 Z. z.). Payroll
 * (preddavky do 5 dní po výplate) and property tax (paid on the municipality's
 * decision) have no fixed day. VAT, kontrolný výkaz and súhrnný výkaz are due
 * on the 25th like in Czechia (§ 78, § 78a, § 80 zákona č. 222/2004 Z. z.).
 */
function rawDatesSk(kind: TaxDeadlineKind, year: number): Date[] | null {
  const months = Array.from({ length: 12 }, (_, m) => m);
  switch (kind) {
    case 'social':
      return months.map((m) => day(year, m, 8));
    case 'income_tax':
      return [day(year, 2, 31)];
    case 'payroll':
    case 'property_tax':
    case 'flat_tax':
    case 'overviews':
    case 'control_statement':
      return [];
    default:
      return null;
  }
}

/** Statutory (unshifted) due days of one kind falling in `year`. */
function rawDates(kind: TaxDeadlineKind, year: number, country = 'CZ'): Date[] {
  if (country.toUpperCase() === 'SK') {
    const sk = rawDatesSk(kind, year);
    if (sk) return sk;
  }
  const months = Array.from({ length: 12 }, (_, m) => m);
  switch (kind) {
    // DPH přiznání + kontrolní hlášení (+ souhrnné hlášení) za předchozí měsíc.
    case 'vat_monthly':
      return months.map((m) => day(year, m, 25));
    // Čtvrtletní plátce: 25. den po skončení čtvrtletí.
    case 'vat_quarterly':
      return [0, 3, 6, 9].map((m) => day(year, m, 25));
    // Právnická osoba se čtvrtletním obdobím: kontrolní hlášení i za měsíce uvnitř čtvrtletí (§ 101e odst. 1 ZDPH);
    // v lednu, dubnu, červenci a říjnu ho pokrývá řádek čtvrtletního přiznání.
    case 'control_statement':
      return [1, 2, 4, 5, 7, 8, 10, 11].map((m) => day(year, m, 25));
    // OSS/CESOP/SME podání: only from the official calendar.
    case 'vat_other':
      return [];
    // Identifikovaná osoba: přiznání do 25 dnů po měsíci, ve kterém měla povinnost přiznat daň (§101/1 a 5 ZDPH).
    case 'vat_identified':
      return months.map((m) => day(year, m, 25));
    // Souhrnné hlášení do 25 dnů po skončení měsíce (§102 ZDPH; SK súhrnný výkaz §80 ZoDPH).
    case 'ec_sales_list':
      return months.map((m) => day(year, m, 25));
    // Záloha OSVČ na zdravotní pojištění za předchozí měsíc.
    case 'health':
      return months.map((m) => day(year, m, 8));
    // Záloha OSVČ na sociální pojištění za předchozí měsíc.
    case 'social':
      return months.map((m) => day(year, m, 20));
    // Přiznání DPFO/DPPO podané elektronicky (papírově do 1. 4., s poradcem do 1. 7.).
    case 'income_tax':
      return [day(year, 4, 1)];
    // Splatnost měsíční zálohy v paušálním režimu.
    case 'flat_tax':
      return months.map((m) => day(year, m, 20));
    // Zaměstnavatel: odvod záloh na daň ze závislé činnosti za předchozí měsíc.
    case 'payroll':
      return months.map((m) => day(year, m, 20));
    // Přehledy OSVČ pro ČSSZ a zdravotní pojišťovnu (měsíc po elektronickém přiznání).
    case 'overviews':
      return [day(year, 5, 1)];
    case 'road_tax':
      return [day(year, 0, 31)];
    case 'property_tax':
      return [day(year, 4, 31)];
  }
}

const parseIso = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return day(y!, m! - 1, d!);
};

function officialKind(e: OfficialTaxEvent, kinds: readonly TaxDeadlineKind[]): TaxDeadlineKind | null {
  if (e.kind === 'vat') {
    if (kinds.includes('vat_monthly')) return 'vat_monthly';
    return kinds.includes('vat_quarterly') && e.quarterly ? 'vat_quarterly' : null;
  }
  if (e.kind === 'other') return null;
  return kinds.includes(e.kind) ? e.kind : null;
}

/**
 * Upcoming deadlines: official rows for the tax kinds (grouped per kind and
 * day) plus locally computed insurance ones. `official` = null → all local.
 * The official calendar is the Czech Finanční správa one, so a Slovak
 * account never uses it and gets everything computed by Slovak law.
 */
export function mergeTaxDeadlines(
  kinds: readonly TaxDeadlineKind[],
  official: OfficialTaxEvent[] | null,
  today = new Date(),
  horizonDays = 45,
  country = 'CZ'
): TaxDeadline[] {
  if (!official || country.toUpperCase() === 'SK') return upcomingTaxDeadlines(kinds, today, horizonDays, country);
  const start = day(today.getFullYear(), today.getMonth(), today.getDate());
  const groups = new Map<string, TaxDeadline>();
  for (const e of official) {
    const kind = officialKind(e, kinds);
    if (!kind) continue;
    const date = parseIso(e.date);
    const daysLeft = Math.round((date.getTime() - start.getTime()) / 86_400_000);
    if (daysLeft < 0 || daysLeft > horizonDays) continue;
    const id = `${kind}-${e.date}`;
    const group = groups.get(id) ?? { kind, date, daysLeft, details: [] };
    group.details!.push(e.description);
    groups.set(id, group);
  }
  const local = upcomingTaxDeadlines(
    kinds.filter((k) => !OFFICIAL_KINDS.includes(k)),
    today,
    horizonDays
  );
  return [...groups.values(), ...local].sort((a, b) => a.daysLeft - b.daysLeft || TAX_DEADLINE_KINDS.indexOf(a.kind) - TAX_DEADLINE_KINDS.indexOf(b.kind));
}

/** Upcoming deadlines of the chosen kinds within `horizonDays`, soonest first (computed locally by `country` law and holidays). */
export function upcomingTaxDeadlines(kinds: readonly TaxDeadlineKind[], today = new Date(), horizonDays = 45, country = 'CZ'): TaxDeadline[] {
  const start = day(today.getFullYear(), today.getMonth(), today.getDate());
  const out: TaxDeadline[] = [];
  for (const kind of kinds) {
    for (const year of [start.getFullYear(), start.getFullYear() + 1]) {
      for (const raw of rawDates(kind, year, country)) {
        const date = nextWorkingDay(raw, country);
        const daysLeft = Math.round((date.getTime() - start.getTime()) / 86_400_000);
        if (daysLeft >= 0 && daysLeft <= horizonDays) out.push({ kind, date, daysLeft });
      }
    }
  }
  return out.sort((a, b) => a.daysLeft - b.daysLeft || TAX_DEADLINE_KINDS.indexOf(a.kind) - TAX_DEADLINE_KINDS.indexOf(b.kind));
}

/** One row of a whole-year calendar (`taxCalendarYear`). */
export interface TaxCalendarEntry {
  kind: TaxDeadlineKind;
  /** The due day, moved to the next working day when needed. */
  date: Date;
  /** The day the law names, before the move. */
  statutory: Date;
}

/**
 * Every deadline of the chosen kinds falling in `year` (the public tax
 * calendar and its iCal feed), computed by law for `country` (CZ or SK). A
 * due day on a weekend or public holiday moves to the next working day there
 * (CZ § 33 daňového řádu, SK § 27 daňového poriadku). Unlike the dashboard it
 * does not use the official Czech calendar, so a Slovak and a Czech year come
 * out of the same rules and need no network.
 */
export function taxCalendarYear(kinds: readonly TaxDeadlineKind[], year: number, country = 'CZ'): TaxCalendarEntry[] {
  const out: TaxCalendarEntry[] = [];
  for (const kind of kinds) {
    // A row moved past New Year belongs to the next year; one from December of the year before can land here.
    for (const y of [year - 1, year]) {
      for (const statutory of rawDates(kind, y, country)) {
        const date = nextWorkingDay(statutory, country);
        if (date.getFullYear() === year) out.push({ kind, date, statutory });
      }
    }
  }
  return out.sort((a, b) => a.date.getTime() - b.date.getTime() || TAX_DEADLINE_KINDS.indexOf(a.kind) - TAX_DEADLINE_KINDS.indexOf(b.kind));
}
