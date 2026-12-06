import { easterSunday } from '../../public-holidays.js';
import type { CountryTaxDeadline } from '../types.js';

const iso = (y: number, m: number, d: number): string =>
  `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

function easterPlus(year: number, days: number): string {
  const e = easterSunday(year);
  const d = new Date(e.getFullYear(), e.getMonth(), e.getDate() + days);
  return iso(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

const lastDay = (year: number, month: number): number => new Date(year, month, 0).getDate();

/**
 * Days that extend a legal term (Algemene termijnenwet art. 3): New Year,
 * Good Friday, Easter Monday, King's Day, 5 May, Ascension, Whit Monday and
 * both Christmas days. King's Day moves to 26 April when 27 April is a
 * Sunday (Besluit van 2013 over de viering van Koningsdag). Easter Sunday and
 * Whit Sunday are Sundays anyway. Whether employees get Good Friday or
 * 5 May off depends on the collective agreement.
 */
export function nlHolidays(year: number): string[] {
  const kingsDay = new Date(year, 3, 27).getDay() === 0 ? iso(year, 4, 26) : iso(year, 4, 27);
  return [
    iso(year, 1, 1),
    easterPlus(year, -2),
    easterPlus(year, 1),
    kingsDay,
    iso(year, 5, 5),
    easterPlus(year, 39),
    easterPlus(year, 50),
    iso(year, 12, 25),
    iso(year, 12, 26),
  ].sort();
}

const CHECKED = '2026-12-06';
const AWR19 = { title: 'AWR art. 19 / Wet OB 1968 art. 14', url: 'https://wetten.overheid.nl/BWBR0002320' };
const WETOB37A = { title: 'Wet OB 1968 art. 37a', url: 'https://wetten.overheid.nl/BWBR0002629' };

/** Algemene termijnenwet art. 1: a statutory term ending on a Saturday, Sunday or holiday runs to the next working day. */
function nextWorkingDay(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number) as [number, number, number];
  const x = new Date(y, m - 1, d);
  for (;;) {
    const s = iso(x.getFullYear(), x.getMonth() + 1, x.getDate());
    if (x.getDay() !== 0 && x.getDay() !== 6 && !nlHolidays(x.getFullYear()).includes(s)) return s;
    x.setDate(x.getDate() + 1);
  }
}
const endOf = (year: number, m: number) => nextWorkingDay(iso(year, m, lastDay(year, m)));

/**
 * VAT return and payment: by the last day of the month after the period
 * (AWR art. 19, Wet OB art. 14). Quarterly is the default; monthly on
 * request. ICP (opgaaf intracommunautaire prestaties): by the end of the
 * month after the month, or after the quarter while intra-EU supplies of
 * goods stay at EUR 50,000 per quarter or less (Wet OB art. 37a). All moved
 * by the Algemene termijnenwet.
 * The income tax return (around 1 May) has no reviewed source and stays
 * hidden from users.
 */
export function nlDeadlines(year: number): CountryTaxDeadline[] {
  const out: CountryTaxDeadline[] = [];
  const cite = (source: { title: string; url: string }) => ({ source, checked: CHECKED });
  for (const m of [1, 4, 7, 10]) {
    out.push({
      date: endOf(year, m),
      kind: 'vat_return_quarterly',
      title: { nl: 'Btw-aangifte (kwartaal)', en: 'Quarterly VAT return' },
      appliesTo: 'quarterly VAT filers (default), for the previous quarter',
      frequency: 'quarterly',
      ...cite(AWR19),
    });
    out.push({
      date: endOf(year, m),
      kind: 'ec_sales_list_quarterly',
      title: { nl: 'Opgaaf intracommunautaire prestaties (kwartaal)', en: 'EC sales list (quarterly)' },
      appliesTo: 'intra-EU supplies of goods ≤ EUR 50,000 per quarter',
      audience: 'ec_sales_list',
      frequency: 'quarterly',
      ...cite(WETOB37A),
    });
  }
  for (let m = 1; m <= 12; m++) {
    out.push({
      date: endOf(year, m),
      kind: 'vat_return_monthly',
      title: { nl: 'Btw-aangifte (maand)', en: 'Monthly VAT return' },
      appliesTo: 'monthly VAT filers, for the previous month',
      frequency: 'monthly',
      ...cite(AWR19),
    });
    out.push({
      date: endOf(year, m),
      kind: 'ec_sales_list',
      title: { nl: 'Opgaaf intracommunautaire prestaties (maand)', en: 'EC sales list (monthly)' },
      appliesTo: 'businesses with intra-EU B2B supplies',
      audience: 'ec_sales_list',
      frequency: 'monthly',
      ...cite(WETOB37A),
    });
  }
  out.push({
    date: iso(year, 5, 1),
    kind: 'income_tax_return',
    title: { nl: 'Aangifte inkomstenbelasting', en: 'Income tax return' },
    appliesTo: 'sole traders (zzp), for the previous year; later with an extension',
    audience: 'sole_trader',
  });
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
