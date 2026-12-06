import { easterSunday } from '../../public-holidays.js';
import { byDate, periodEnding } from '../calendar-utils.js';
import type { KeyedCalendar, KeyedDeadline, KeyedKind } from '../calendar-utils.js';
import type { Source } from '../types.js';

/**
 * Federal holidays and federal tax deadlines. Local calendar dates, like
 * `public-holidays.ts`.
 */

function iso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const ymd = (year: number, month: number, day: number) => iso(new Date(year, month - 1, day));

/** The `n`-th `weekday` (0 = Sunday) of a 1-based month. */
function nthWeekday(year: number, month: number, weekday: number, n: number): string {
  const first = new Date(year, month - 1, 1).getDay();
  return ymd(year, month, 1 + ((weekday - first + 7) % 7) + (n - 1) * 7);
}

/**
 * General holidays of the Canada Labour Code, s. 166 (federally regulated
 * employers): New Year's Day, Good Friday, Victoria Day (the Monday before
 * 25 May), Canada Day, Civic Holiday (first Monday of August), Labour Day,
 * National Day for Truth and Reconciliation (30 Sep, since 2021),
 * Thanksgiving (second Monday of October), Remembrance Day, Christmas Day
 * and Boxing Day. Canada Day moves to 2 July when 1 July is a Sunday
 * (Holidays Act, s. 2). Other weekend substitutions depend on the employer
 * and are left out.
 * https://laws-lois.justice.gc.ca/eng/acts/L-2/section-166.html
 *
 * Provincial holidays (Family Day in February in most provinces, Québec's
 * Fête nationale on 24 June and Journée nationale des patriotes, Easter
 * Monday in some provinces…) differ per province and are not in this list.
 */
export function caFederalHolidays(year: number): string[] {
  const easter = easterSunday(year);
  const goodFriday = iso(new Date(easter.getFullYear(), easter.getMonth(), easter.getDate() - 2));
  // Monday strictly before 25 May: 18–24 May.
  const may25 = new Date(year, 4, 25).getDay();
  const victoriaDay = ymd(year, 5, 25 - ((may25 + 6) % 7 || 7));
  const canadaDay = new Date(year, 6, 1).getDay() === 0 ? ymd(year, 7, 2) : ymd(year, 7, 1);
  return [
    ymd(year, 1, 1),
    goodFriday,
    victoriaDay,
    canadaDay,
    nthWeekday(year, 8, 1, 1),
    nthWeekday(year, 9, 1, 1),
    ...(year >= 2021 ? [ymd(year, 9, 30)] : []),
    nthWeekday(year, 10, 1, 2),
    ymd(year, 11, 11),
    ymd(year, 12, 25),
    ymd(year, 12, 26),
  ].sort();
}

/**
 * CRA treats a payment or return as on time when the due date falls on a
 * Saturday, Sunday or public holiday and it arrives the next business day.
 * https://www.canada.ca/en/revenue-agency/services/about-canada-revenue-agency-cra/when-you-pay-file-your-taxes-due-dates.html
 */
export function nextCaBusinessDay(date: string): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  for (let i = 0; ; i++) {
    const cur = new Date(y, m - 1, d + i);
    const s = iso(cur);
    const wd = cur.getDay();
    if (wd !== 0 && wd !== 6 && !caFederalHolidays(cur.getFullYear()).includes(s)) return s;
  }
}

const endOfMonth = (year: number, month: number) => iso(new Date(year, month, 0));

const CHECKED = '2026-12-06';
const WHEN_FILE: Source = {
  title: 'CRA – When to file your GST/HST return',
  url: 'https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/gst-hst-businesses/file-gst-hst-return/when-file-gst-hst-return.html',
};
const GST_INSTALMENTS: Source = {
  title: 'CRA – GST/HST instalments: when to pay',
  url: 'https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/gst-hst-businesses/pay-instalment/when-to-pay.html',
};
const INCOME_TAX_INSTALMENTS: Source = {
  title: 'CRA – Payment due dates: required tax instalments for individuals',
  url: 'https://www.canada.ca/en/revenue-agency/services/payments/payments-cra/individual-payments/income-tax-instalments/due-dates.html',
};
const BUSINESS_DEADLINES: Source = {
  title: 'Canada.ca – Tax deadlines for Canadian businesses and self-employed individuals',
  url: 'https://www.canada.ca/en/services/taxes/resources-for-small-and-medium-businesses/2026-tax-deadlines-canadian-businesses-self-employed-individuals.html',
};

const annual = { en: 'individuals with business income, a 31 December fiscal year-end and annual GST/HST filing', fr: 'particuliers ayant un revenu d’entreprise, un exercice se terminant le 31 décembre et une production annuelle' };

export const CA_TAX_CALENDAR_KINDS: readonly KeyedKind[] = [
  {
    key: 'ca.gst_hst_quarterly',
    title: { en: 'GST/HST return and payment (quarterly)', fr: 'Déclaration et paiement de TPS/TVH (trimestriel)' },
    appliesTo: { en: 'quarterly GST/HST filers on calendar quarters', fr: 'déclarants trimestriels de TPS/TVH (trimestres civils)' },
    shownByDefault: 'tax_registered',
    taxRegisteredOnly: true,
    source: WHEN_FILE,
    checked: CHECKED,
  },
  {
    key: 'ca.gst_hst_monthly',
    title: { en: 'GST/HST return and payment (monthly)', fr: 'Déclaration et paiement de TPS/TVH (mensuel)' },
    appliesTo: { en: 'monthly GST/HST filers', fr: 'déclarants mensuels de TPS/TVH' },
    shownByDefault: 'opt_in',
    taxRegisteredOnly: true,
    source: WHEN_FILE,
    checked: CHECKED,
  },
  {
    key: 'ca.gst_hst_annual_payment',
    title: { en: 'GST/HST payment (annual filers)', fr: 'Paiement de TPS/TVH (déclarants annuels)' },
    appliesTo: annual,
    shownByDefault: 'opt_in',
    taxRegisteredOnly: true,
    source: WHEN_FILE,
    checked: CHECKED,
  },
  {
    key: 'ca.gst_hst_annual_return',
    title: { en: 'GST/HST return (annual filers)', fr: 'Déclaration de TPS/TVH (déclarants annuels)' },
    appliesTo: annual,
    shownByDefault: 'opt_in',
    taxRegisteredOnly: true,
    source: WHEN_FILE,
    checked: CHECKED,
  },
  {
    key: 'ca.gst_hst_instalment',
    title: { en: 'GST/HST instalment (annual filers)', fr: 'Acompte provisionnel de TPS/TVH (déclarants annuels)' },
    appliesTo: { en: 'annual filers with a 31 December fiscal year-end who must pay instalments', fr: 'déclarants annuels (exercice au 31 décembre) tenus de verser des acomptes' },
    shownByDefault: 'opt_in',
    taxRegisteredOnly: true,
    source: GST_INSTALMENTS,
    checked: CHECKED,
  },
  {
    key: 'ca.income_tax_balance',
    title: { en: 'Personal income tax balance owing (and return, if not self-employed)', fr: 'Solde d’impôt des particuliers (et déclaration, sauf travailleurs autonomes)' },
    appliesTo: { en: 'individuals, including the self-employed, who must pay by this date', fr: 'particuliers, y compris les travailleurs autonomes, qui doivent payer à cette date' },
    shownByDefault: 'all',
    source: BUSINESS_DEADLINES,
    checked: CHECKED,
  },
  {
    key: 'ca.t1_return_self_employed',
    title: { en: 'Personal income tax return (self-employed)', fr: 'Déclaration de revenus (travailleurs autonomes)' },
    appliesTo: { en: 'self-employed individuals and their spouse or common-law partner', fr: 'travailleurs autonomes et leur époux ou conjoint de fait' },
    shownByDefault: 'all',
    source: BUSINESS_DEADLINES,
    checked: CHECKED,
  },
  {
    key: 'ca.income_tax_instalment',
    title: { en: 'Income tax instalment', fr: 'Acompte provisionnel d’impôt' },
    appliesTo: { en: 'individuals whose net tax owing is over CAD 3,000 (CAD 1,800 in Québec) this year and in one of the two years before', fr: 'particuliers dont l’impôt net à payer dépasse 3 000 $ (1 800 $ au Québec)' },
    shownByDefault: 'opt_in',
    source: INCOME_TAX_INSTALMENTS,
    checked: CHECKED,
  },
];

/**
 * Federal deadlines in `year`, on the next business day when they fall on a
 * weekend or holiday:
 * - GST/HST return and payment, monthly and quarterly filers: one month
 *   after the end of the reporting period (ETA s. 238(1)(a), (b)).
 * - Annual filers who are individuals with business income and a
 *   31 December year-end: return by 15 June, payment by 30 April
 *   (ETA s. 238(1)(c), s. 228); instalments one month after each fiscal
 *   quarter (30 April, 31 July, 31 October, 31 January).
 * - T1: balance owing 30 April; self-employed return 15 June (ITA s. 150(1)(d)).
 * - Income tax instalments: 15 March, 15 June, 15 September, 15 December.
 *
 * Provincial deadlines (PST in BC, SK, MB; QST in Québec) and corporate T2
 * depend on the province or the fiscal year and are not listed.
 */
export function caFederalDeadlines(year: number): KeyedDeadline[] {
  const out: KeyedDeadline[] = [];
  for (let month = 1; month <= 12; month++) {
    const end = month === 1 ? [year - 1, 12] : [year, month - 1];
    out.push({ key: 'ca.gst_hst_monthly', date: nextCaBusinessDay(endOfMonth(year, month)), period: periodEnding(end[0]!, end[1]!, 1) });
  }
  for (const month of [1, 4, 7, 10]) {
    const end = month === 1 ? [year - 1, 12] : [year, month - 1];
    const period = periodEnding(end[0]!, end[1]!, 3);
    const date = nextCaBusinessDay(endOfMonth(year, month));
    out.push({ key: 'ca.gst_hst_quarterly', date, period }, { key: 'ca.gst_hst_instalment', date, period });
  }
  const lastYear = { from: `${year - 1}-01-01`, to: `${year - 1}-12-31` };
  const thisYear = { from: `${year}-01-01`, to: `${year}-12-31` };
  out.push(
    { key: 'ca.gst_hst_annual_payment', date: nextCaBusinessDay(ymd(year, 4, 30)), period: lastYear },
    { key: 'ca.gst_hst_annual_return', date: nextCaBusinessDay(ymd(year, 6, 15)), period: lastYear },
    { key: 'ca.income_tax_balance', date: nextCaBusinessDay(ymd(year, 4, 30)), period: lastYear },
    { key: 'ca.t1_return_self_employed', date: nextCaBusinessDay(ymd(year, 6, 15)), period: lastYear },
  );
  for (const month of [3, 6, 9, 12]) {
    out.push({ key: 'ca.income_tax_instalment', date: nextCaBusinessDay(ymd(year, month, 15)), period: thisYear });
  }
  return out.sort(byDate);
}

export const CA_TAX_CALENDAR: KeyedCalendar = { kinds: CA_TAX_CALENDAR_KINDS, deadlines: caFederalDeadlines };
