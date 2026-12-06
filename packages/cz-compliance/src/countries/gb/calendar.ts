import { easterSunday } from '../../public-holidays.js';
import { byDate, isoDay, periodEnding } from '../calendar-utils.js';
import type { KeyedCalendar, KeyedDeadline, KeyedKind } from '../calendar-utils.js';
import type { Source } from '../types.js';

export type UkNation = 'GB-ENG' | 'GB-WLS' | 'GB-SCT' | 'GB-NIR';

const iso = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** The n-th `weekday` (0 = Sunday) of a month. */
const nthWeekday = (year: number, month: number, weekday: number, n: number): Date => {
  const d = new Date(year, month - 1, 1);
  d.setDate(1 + ((weekday - d.getDay() + 7) % 7) + (n - 1) * 7);
  return d;
};

const lastWeekday = (year: number, month: number, weekday: number): Date => {
  const d = new Date(year, month, 0);
  d.setDate(d.getDate() - ((d.getDay() - weekday + 7) % 7));
  return d;
};

const easter = (year: number, offset: number): Date => {
  const d = easterSunday(year);
  d.setDate(d.getDate() + offset);
  return d;
};

/**
 * One-off changes by Royal Proclamation (https://www.gov.uk/bank-holidays),
 * the same in all four nations. `drop` removes the regular day that moved.
 */
const ONE_OFF: Record<number, { add: string[]; drop: string[] }> = {
  2020: { add: ['2020-05-08'], drop: ['2020-05-04'] }, // VE Day 75
  2022: { add: ['2022-06-02', '2022-06-03', '2022-09-19'], drop: ['2022-05-30'] }, // Platinum Jubilee, State Funeral
  2023: { add: ['2023-05-08'], drop: [] }, // Coronation
};

/**
 * Bank holidays per nation (Banking and Financial Dealings Act 1971, Sch. 1;
 * dates as published on https://www.gov.uk/bank-holidays). A fixed-date
 * holiday on a weekend moves to the next free weekday ("substitute day").
 */
export function ukBankHolidays(year: number, nation: UkNation = 'GB-ENG'): string[] {
  const fixed: [number, number][] = [[1, 1]];
  if (nation === 'GB-SCT') fixed.push([1, 2]);
  if (nation === 'GB-NIR') fixed.push([3, 17], [7, 12]);
  if (nation === 'GB-SCT') fixed.push([11, 30]);
  fixed.push([12, 25], [12, 26]);

  const taken = new Set<string>();
  for (const [m, day] of fixed) {
    const d = new Date(year, m - 1, day);
    while (d.getDay() === 0 || d.getDay() === 6 || taken.has(iso(d))) d.setDate(d.getDate() + 1);
    taken.add(iso(d));
  }

  const movable = [easter(year, -2), nthWeekday(year, 5, 1, 1), lastWeekday(year, 5, 1)];
  if (nation !== 'GB-SCT') movable.push(easter(year, 1));
  // Scotland's summer bank holiday is the first Monday of August, elsewhere the last.
  movable.push(nation === 'GB-SCT' ? nthWeekday(year, 8, 1, 1) : lastWeekday(year, 8, 1));
  for (const d of movable) taken.add(iso(d));

  const special = ONE_OFF[year];
  for (const d of special?.drop ?? []) taken.delete(d);
  for (const d of special?.add ?? []) taken.add(d);
  return [...taken].sort();
}

/**
 * VAT return and payment are due one calendar month and 7 days after the end
 * of the VAT period (https://www.gov.uk/vat-returns/deadlines). Periods end on
 * a month end, so the deadline is the 7th of the second following month.
 */
export function ukVatReturnDue(periodEnd: string): string {
  const [y, m] = periodEnd.split('-').map(Number) as [number, number];
  return iso(new Date(y, m + 1, 7));
}

const CHECKED = '2026-12-06';
const VAT_DEADLINES: Source = { title: 'GOV.UK – VAT returns: deadlines', url: 'https://www.gov.uk/vat-returns/deadlines' };
const SA_DEADLINES: Source = { title: 'GOV.UK – Self Assessment tax returns: deadlines', url: 'https://www.gov.uk/self-assessment-tax-returns/deadlines' };
const MTD_ITSA: Source = {
  title: 'GOV.UK – Check if you’re eligible for Making Tax Digital for Income Tax',
  url: 'https://www.gov.uk/guidance/check-if-youre-eligible-for-making-tax-digital-for-income-tax',
};

const VAT_PERIODS: ReadonlyArray<{ key: string; endMonths: readonly number[]; months: number; label: string; shown: KeyedKind['shownByDefault'] }> = [
  { key: 'gb.vat_quarterly', endMonths: [3, 6, 9, 12], months: 3, label: 'quarters ending March, June, September and December', shown: 'tax_registered' },
  { key: 'gb.vat_quarterly_jan', endMonths: [1, 4, 7, 10], months: 3, label: 'quarters ending January, April, July and October', shown: 'opt_in' },
  { key: 'gb.vat_quarterly_feb', endMonths: [2, 5, 8, 11], months: 3, label: 'quarters ending February, May, August and November', shown: 'opt_in' },
  { key: 'gb.vat_monthly', endMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], months: 1, label: 'monthly VAT returns', shown: 'opt_in' },
];

export const GB_TAX_CALENDAR_KINDS: readonly KeyedKind[] = [
  ...VAT_PERIODS.map(
    (s): KeyedKind => ({
      key: s.key,
      title: { en: s.months === 1 ? 'VAT return and payment (monthly)' : 'VAT return and payment' },
      appliesTo: { en: `VAT-registered businesses with ${s.label}` },
      shownByDefault: s.shown,
      taxRegisteredOnly: true,
      source: VAT_DEADLINES,
      checked: CHECKED,
    }),
  ),
  {
    key: 'gb.self_assessment',
    title: { en: 'Self Assessment online return and balancing payment' },
    appliesTo: { en: 'sole traders, partners and others in Self Assessment; also the first payment on account' },
    shownByDefault: 'all',
    source: SA_DEADLINES,
    checked: CHECKED,
  },
  {
    key: 'gb.self_assessment_poa',
    title: { en: 'Self Assessment second payment on account' },
    appliesTo: { en: 'taxpayers who make payments on account' },
    shownByDefault: 'all',
    source: SA_DEADLINES,
    checked: CHECKED,
  },
  {
    key: 'gb.self_assessment_paper',
    title: { en: 'Self Assessment paper return' },
    appliesTo: { en: 'taxpayers who file on paper' },
    shownByDefault: 'opt_in',
    source: SA_DEADLINES,
    checked: CHECKED,
  },
  {
    key: 'gb.self_assessment_register',
    title: { en: 'Register for Self Assessment' },
    appliesTo: { en: 'people who started working for themselves in the last tax year' },
    shownByDefault: 'opt_in',
    source: SA_DEADLINES,
    checked: CHECKED,
  },
  {
    key: 'gb.mtd_itsa_update',
    title: { en: 'Making Tax Digital for Income Tax quarterly update' },
    appliesTo: { en: 'sole traders and landlords in Making Tax Digital for Income Tax (from April 2026, qualifying income over GBP 50,000)' },
    shownByDefault: 'opt_in',
    source: MTD_ITSA,
    checked: CHECKED,
  },
];

/** The UK tax year 6 April `start` – 5 April `start + 1`. */
const taxYear = (start: number) => ({ from: `${start}-04-06`, to: `${start + 1}-04-05` });

/**
 * Deadlines in `year`. VAT: one calendar month and 7 days after the end of
 * the period, not moved for weekends (gov.uk/vat-returns/deadlines). Self
 * Assessment: 31 January online return and payment, 31 July second payment
 * on account, 31 October paper return, 5 October registration. MTD for
 * Income Tax (from 6 April 2026): the 7th of the month after each standard
 * quarter of the tax year (7 August, 7 November, 7 February, 7 May).
 */
export function ukDeadlines(year: number): KeyedDeadline[] {
  const out: KeyedDeadline[] = [];
  for (const s of VAT_PERIODS) {
    for (const y of [year - 1, year]) {
      for (const m of s.endMonths) {
        const period = periodEnding(y, m, s.months);
        const date = ukVatReturnDue(period.to);
        if (date.startsWith(`${year}-`)) out.push({ key: s.key, date, period });
      }
    }
  }
  out.push(
    { key: 'gb.self_assessment', date: `${year}-01-31`, period: taxYear(year - 2) },
    { key: 'gb.self_assessment_poa', date: `${year}-07-31`, period: taxYear(year - 1) },
    { key: 'gb.self_assessment_register', date: `${year}-10-05`, period: taxYear(year - 1) },
    { key: 'gb.self_assessment_paper', date: `${year}-10-31`, period: taxYear(year - 1) },
  );
  const quarters: Array<[number, { from: string; to: string }]> = [
    [2, { from: `${year - 1}-10-06`, to: `${year}-01-05` }],
    [5, { from: `${year}-01-06`, to: `${year}-04-05` }],
    [8, { from: `${year}-04-06`, to: `${year}-07-05` }],
    [11, { from: `${year}-07-06`, to: `${year}-10-05` }],
  ];
  for (const [m, period] of quarters) {
    if (period.from >= '2026-04-06') out.push({ key: 'gb.mtd_itsa_update', date: isoDay(year, m, 7), period });
  }
  return out.sort(byDate);
}

export const GB_TAX_CALENDAR: KeyedCalendar = { kinds: GB_TAX_CALENDAR_KINDS, deadlines: ukDeadlines };
