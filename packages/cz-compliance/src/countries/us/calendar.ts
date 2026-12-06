import { byDate, isoDay, monthEnd, periodEnding } from '../calendar-utils.js';
import type { KeyedCalendar, KeyedDeadline, KeyedKind } from '../calendar-utils.js';
import type { Source } from '../types.js';

const iso = (d: Date) => d.toISOString().slice(0, 10);
const utc = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d));

/** The n-th weekday (0 = Sunday) of a month; n = -1 is the last one. */
function nthWeekday(year: number, month: number, weekday: number, n: number): Date {
  if (n === -1) {
    const last = utc(year, month + 1, 0);
    return utc(year, month, last.getUTCDate() - ((last.getUTCDay() - weekday + 7) % 7));
  }
  const first = utc(year, month, 1);
  return utc(year, month, 1 + ((weekday - first.getUTCDay() + 7) % 7) + (n - 1) * 7);
}

/** A fixed-date holiday on Saturday is observed on Friday, on Sunday on Monday (5 U.S.C. 6103(b), OPM). */
function observed(d: Date): Date {
  const day = d.getUTCDay();
  if (day === 6) return utc(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate() - 1);
  if (day === 0) return utc(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate() + 1);
  return d;
}

/**
 * The eleven federal holidays of 5 U.S.C. 6103(a), as observed dates, so they
 * can be used directly as non-working days. When 1 January falls on a
 * Saturday it is observed on 31 December of the year before, so that year
 * lists no New Year's Day and the year before lists 31 December.
 * https://www.opm.gov/policy-data-oversight/pay-leave/federal-holidays/
 */
export function usFederalHolidays(year: number): string[] {
  const dates = [
    observed(utc(year, 1, 1)),
    nthWeekday(year, 1, 1, 3), // Birthday of Martin Luther King, Jr.
    nthWeekday(year, 2, 1, 3), // Washington's Birthday
    nthWeekday(year, 5, 1, -1), // Memorial Day
    ...(year >= 2021 ? [observed(utc(year, 6, 19))] : []), // Juneteenth National Independence Day
    observed(utc(year, 7, 4)),
    nthWeekday(year, 9, 1, 1), // Labor Day
    nthWeekday(year, 10, 1, 2), // Columbus Day
    observed(utc(year, 11, 11)), // Veterans Day
    nthWeekday(year, 11, 4, 4), // Thanksgiving Day
    observed(utc(year, 12, 25)),
    observed(utc(year + 1, 1, 1)), // next New Year's Day, when observed on 31 December
  ];
  return dates.filter((d) => d.getUTCFullYear() === year).map(iso).sort();
}

/**
 * IRC §7503: a deadline on a weekend or a legal holiday moves to the next
 * business day. Legal holidays include DC Emancipation Day (16 April), which
 * is why the April deadline sometimes lands on the 17th or 18th.
 */
export function nextIrsBusinessDay(date: string): string {
  const year = Number(date.slice(0, 4));
  const closed = new Set([...usFederalHolidays(year), ...usFederalHolidays(year + 1), iso(observed(utc(year, 4, 16)))]);
  let d = utc(year, Number(date.slice(5, 7)), Number(date.slice(8, 10)));
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6 || closed.has(iso(d))) {
    d = utc(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate() + 1);
  }
  return iso(d);
}

const CHECKED = '2026-12-06';
const ESTIMATED: Source = { title: 'IRS – Estimated taxes', url: 'https://www.irs.gov/businesses/small-businesses-self-employed/estimated-taxes' };
const FORM_1040: Source = { title: 'IRS – When to file', url: 'https://www.irs.gov/filing/individuals/when-to-file' };
const FORM_1099: Source = { title: 'IRS – Instructions for Forms 1099-MISC and 1099-NEC', url: 'https://www.irs.gov/instructions/i1099mec' };
const FORM_W2: Source = { title: 'IRS – General Instructions for Forms W-2 and W-3', url: 'https://www.irs.gov/instructions/iw2w3' };
const FORM_941: Source = { title: 'IRS – Instructions for Form 941', url: 'https://www.irs.gov/instructions/i941' };
const FORM_1065: Source = { title: 'IRS – Instructions for Form 1065', url: 'https://www.irs.gov/instructions/i1065' };

export const US_TAX_CALENDAR_KINDS: readonly KeyedKind[] = [
  {
    key: 'us.estimated_tax',
    title: { en: 'Estimated tax payment (Form 1040-ES)' },
    appliesTo: { en: 'sole proprietors and others who expect to owe USD 1,000 or more' },
    shownByDefault: 'all',
    source: ESTIMATED,
    checked: CHECKED,
  },
  {
    key: 'us.income_tax_return',
    title: { en: 'Individual income tax return and payment (Form 1040 with Schedule C)' },
    appliesTo: { en: 'calendar-year filers, including sole proprietors and single-member LLCs' },
    shownByDefault: 'all',
    source: FORM_1040,
    checked: CHECKED,
  },
  {
    key: 'us.form_1099_nec',
    title: { en: 'Form 1099-NEC to contractors and the IRS' },
    appliesTo: { en: 'businesses that paid an independent contractor USD 600 or more (USD 2,000 for payments from 2026)' },
    shownByDefault: 'opt_in',
    source: FORM_1099,
    checked: CHECKED,
  },
  {
    key: 'us.form_w2',
    title: { en: 'Forms W-2 to employees and the SSA' },
    appliesTo: { en: 'employers' },
    shownByDefault: 'opt_in',
    source: FORM_W2,
    checked: CHECKED,
  },
  {
    key: 'us.form_941',
    title: { en: 'Quarterly federal tax return for employers (Form 941)' },
    appliesTo: { en: 'employers who withhold income tax, Social Security or Medicare tax' },
    shownByDefault: 'opt_in',
    source: FORM_941,
    checked: CHECKED,
  },
  {
    key: 'us.partnership_s_corp_return',
    title: { en: 'Partnership and S-corporation return (Form 1065, 1120-S)' },
    appliesTo: { en: 'calendar-year partnerships, multi-member LLCs and S corporations' },
    shownByDefault: 'opt_in',
    source: FORM_1065,
    checked: CHECKED,
  },
];

/**
 * Federal deadlines in `year`, moved to the next business day (IRC §7503).
 * Estimated tax: 15 April, 15 June, 15 September and 15 January for the
 * periods Jan–Mar, Apr–May, Jun–Aug and Sep–Dec. Form 941: the last day of
 * the month after each quarter. State income and sales-tax returns differ
 * per state and filing frequency and are not listed.
 */
export function usDeadlines(year: number): KeyedDeadline[] {
  const at = (month: number, day: number) => nextIrsBusinessDay(isoDay(year, month, day));
  const p = (from: string, to: string) => ({ from, to });
  const out: KeyedDeadline[] = [
    { key: 'us.estimated_tax', date: at(1, 15), period: p(`${year - 1}-09-01`, `${year - 1}-12-31`) },
    { key: 'us.estimated_tax', date: at(4, 15), period: p(`${year}-01-01`, `${year}-03-31`) },
    { key: 'us.estimated_tax', date: at(6, 15), period: p(`${year}-04-01`, `${year}-05-31`) },
    { key: 'us.estimated_tax', date: at(9, 15), period: p(`${year}-06-01`, `${year}-08-31`) },
    { key: 'us.income_tax_return', date: at(4, 15), period: p(`${year - 1}-01-01`, `${year - 1}-12-31`) },
    { key: 'us.form_1099_nec', date: at(1, 31), period: p(`${year - 1}-01-01`, `${year - 1}-12-31`) },
    { key: 'us.form_w2', date: at(1, 31), period: p(`${year - 1}-01-01`, `${year - 1}-12-31`) },
    { key: 'us.partnership_s_corp_return', date: at(3, 15), period: p(`${year - 1}-01-01`, `${year - 1}-12-31`) },
  ];
  for (const [month, end] of [[1, 12], [4, 3], [7, 6], [10, 9]] as const) {
    const endYear = month === 1 ? year - 1 : year;
    out.push({ key: 'us.form_941', date: nextIrsBusinessDay(monthEnd(year, month)), period: periodEnding(endYear, end, 3) });
  }
  return out.sort(byDate);
}

export const US_TAX_CALENDAR: KeyedCalendar = { kinds: US_TAX_CALENDAR_KINDS, deadlines: usDeadlines };
