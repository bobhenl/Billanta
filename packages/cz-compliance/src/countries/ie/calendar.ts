import { easterSunday } from '../../public-holidays.js';
import { byDate, isoDay, periodEnding } from '../calendar-utils.js';
import type { KeyedCalendar, KeyedDeadline, KeyedKind } from '../calendar-utils.js';
import type { Source } from '../types.js';

const iso = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const firstMonday = (year: number, month: number): Date => {
  const d = new Date(year, month - 1, 1);
  d.setDate(1 + ((8 - d.getDay()) % 7));
  return d;
};

const lastMonday = (year: number, month: number): Date => {
  const d = new Date(year, month, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
};

/**
 * Public holidays (Organisation of Working Time Act 1997, Sch. 2, as amended;
 * list on citizensinformation.ie). Ireland has no automatic substitute day: a
 * holiday on a weekend stays on that date and employees get another benefit.
 * Good Friday is not a public holiday.
 */
export function ieHolidays(year: number): string[] {
  const easterMonday = easterSunday(year);
  easterMonday.setDate(easterMonday.getDate() + 1);
  const dates = [
    new Date(year, 0, 1),
    easterMonday,
    firstMonday(year, 5),
    firstMonday(year, 6),
    firstMonday(year, 8),
    lastMonday(year, 10),
    new Date(year, 2, 17),
    new Date(year, 11, 25),
    new Date(year, 11, 26),
  ];
  // St Brigid's Day since 2023 (S.I. 50/2022): first Monday of February, or
  // 1 February when that is a Friday.
  if (year >= 2023) {
    const feb1 = new Date(year, 1, 1);
    dates.push(feb1.getDay() === 5 ? feb1 : firstMonday(year, 2));
  }
  const out = dates.map(iso);
  if (year === 2022) out.push('2022-03-18'); // one-off Covid recognition day
  return out.sort();
}

const CHECKED = '2026-12-06';
const HOW_TO_ACCOUNT: Source = {
  title: 'Revenue – How to account for VAT: filing and paying',
  url: 'https://www.revenue.ie/en/vat/accounting-for-vat/how-to-account-for-value-added-tax/index.aspx',
};
const RTD: Source = {
  title: 'Revenue – VAT Return of Trading Details: guidance to assist filers',
  url: 'https://www.revenue.ie/en/tax-professionals/tdm/value-added-tax/part09-obligations-accountable-persons/return/VAT-RTD-S76.pdf',
};
const CALENDAR: Source = { title: 'Revenue – Calendar of key dates for tax professionals', url: 'https://www.revenue.ie/en/tax-professionals/calendar/index.aspx' };

export const IE_TAX_CALENDAR_KINDS: readonly KeyedKind[] = [
  {
    key: 'ie.vat3_bimonthly',
    title: { en: 'VAT3 return and payment (ROS)' },
    appliesTo: { en: 'bi-monthly VAT filers who file and pay on ROS (paper filers: the 19th)' },
    shownByDefault: 'tax_registered',
    taxRegisteredOnly: true,
    source: HOW_TO_ACCOUNT,
    checked: CHECKED,
  },
  {
    key: 'ie.vat3_monthly',
    title: { en: 'VAT3 return and payment, monthly (ROS)' },
    appliesTo: { en: 'monthly VAT filers who file and pay on ROS' },
    shownByDefault: 'opt_in',
    taxRegisteredOnly: true,
    source: CALENDAR,
    checked: CHECKED,
  },
  {
    key: 'ie.vat_rtd',
    title: { en: 'VAT Return of Trading Details' },
    appliesTo: { en: 'VAT-registered businesses whose accounting year ends on 31 December' },
    shownByDefault: 'tax_registered',
    taxRegisteredOnly: true,
    source: RTD,
    checked: CHECKED,
  },
  {
    key: 'ie.income_tax',
    title: { en: 'Income tax return (Form 11), balance and preliminary tax' },
    appliesTo: { en: 'self-employed individuals (ROS pay and file usually allows a few more weeks)' },
    shownByDefault: 'all',
    source: CALENDAR,
    checked: CHECKED,
  },
];

/**
 * Deadlines in `year`. VAT3 is due the 19th of the month after the taxable
 * period, extended to the 23rd when filed and paid on ROS; Billanta shows the
 * ROS date. The Return of Trading Details is due the 23rd of the month after
 * the accounting year (23 January for a calendar year). Form 11, the balance
 * and preliminary tax are due 31 October (Taxes Consolidation Act 1997
 * s. 959I). Revenue publishes no weekend roll-forward, so no date moves.
 */
export function ieDeadlines(year: number): KeyedDeadline[] {
  const out: KeyedDeadline[] = [];
  for (let m = 1; m <= 12; m++) {
    const end: [number, number] = m === 1 ? [year - 1, 12] : [year, m - 1];
    out.push({ key: 'ie.vat3_monthly', date: isoDay(year, m, 23), period: periodEnding(end[0], end[1], 1) });
    if (m % 2 === 1) out.push({ key: 'ie.vat3_bimonthly', date: isoDay(year, m, 23), period: periodEnding(end[0], end[1], 2) });
  }
  out.push(
    { key: 'ie.vat_rtd', date: `${year}-01-23`, period: { from: `${year - 1}-01-01`, to: `${year - 1}-12-31` } },
    { key: 'ie.income_tax', date: `${year}-10-31`, period: { from: `${year - 1}-01-01`, to: `${year - 1}-12-31` } },
  );
  return out.sort(byDate);
}

export const IE_TAX_CALENDAR: KeyedCalendar = { kinds: IE_TAX_CALENDAR_KINDS, deadlines: ieDeadlines };
