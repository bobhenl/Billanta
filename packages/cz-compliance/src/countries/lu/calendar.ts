import { easterSunday } from '../../public-holidays.js';
import type { CountryTaxDeadline, Source } from '../types.js';

const iso = (y: number, m: number, d: number): string =>
  `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

function easterPlus(year: number, days: number): string {
  const e = easterSunday(year);
  const d = new Date(e.getFullYear(), e.getMonth(), e.getDate() + days);
  return iso(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

/**
 * Legal public holidays (Code du travail art. L.232-2; Europe Day 9 May
 * added by the law of 26 April 2019).
 */
export function luHolidays(year: number): string[] {
  return [
    iso(year, 1, 1),
    easterPlus(year, 1),
    iso(year, 5, 1),
    ...(year >= 2019 ? [iso(year, 5, 9)] : []),
    easterPlus(year, 39),
    easterPlus(year, 50),
    iso(year, 6, 23),
    iso(year, 8, 15),
    iso(year, 11, 1),
    iso(year, 12, 25),
    iso(year, 12, 26),
  ].sort();
}

const GUICHET_VAT: Source = {
  title: 'Guichet.lu – Filing VAT returns',
  url: 'https://guichet.public.lu/en/entreprises/fiscalite/impots-benefices/tva/declarations/declaration-tva.html',
};
const GUICHET_RECAP: Source = {
  title: 'Guichet.lu – Recapitulative statements for goods and services',
  url: 'https://guichet.public.lu/en/entreprises/fiscalite/impots-benefices/tva/declarations/etats-recapitulatifs.html',
};
const CHECKED = '2026-12-06';
const cite = (source: Source) => ({ source, checked: CHECKED });

/**
 * VAT returns (loi TVA art. 64): monthly and quarterly returns are due
 * "before the 15th day" of the month after the period, so the last day is
 * the 14th. Annual-only filers (turnover below EUR 112,000) file before
 * 1 March, monthly and quarterly filers send the annual return before 1 May.
 * Recapitulative statements (art. 64bis) are due before the 25th. The
 * sources state no shift for weekends or holidays, so none is applied.
 * Income tax advances are left out until checked against the LIR.
 */
export function luDeadlines(year: number): CountryTaxDeadline[] {
  const out: CountryTaxDeadline[] = [];
  for (let m = 1; m <= 12; m++) {
    out.push({
      date: iso(year, m, 14),
      kind: 'vat_return_monthly',
      title: { fr: 'Déclaration mensuelle de TVA', de: 'Monatliche MwSt-Erklärung', en: 'Monthly VAT return' },
      appliesTo: 'monthly filers (turnover over EUR 620,000), for the previous month',
      frequency: 'monthly',
      ...cite(GUICHET_VAT),
    });
    out.push({
      date: iso(year, m, 24),
      kind: 'ec_sales_list',
      title: { fr: 'État récapitulatif', de: 'Zusammenfassende Meldung', en: 'EC sales list' },
      appliesTo: 'businesses with intra-EU B2B supplies (monthly, or quarterly below EUR 50,000 of goods)',
      audience: 'ec_sales_list',
      frequency: 'monthly',
      ...cite(GUICHET_RECAP),
    });
  }
  for (const m of [1, 4, 7, 10]) {
    out.push({
      date: iso(year, m, 14),
      kind: 'vat_return_quarterly',
      title: { fr: 'Déclaration trimestrielle de TVA', de: 'Vierteljährliche MwSt-Erklärung', en: 'Quarterly VAT return' },
      appliesTo: 'quarterly filers (turnover EUR 112,000–620,000), for the previous quarter',
      frequency: 'quarterly',
      ...cite(GUICHET_VAT),
    });
  }
  out.push({
    date: iso(year, 2, new Date(Date.UTC(year, 2, 0)).getUTCDate()), // last day of February
    kind: 'vat_return_annual_only',
    title: { fr: 'Déclaration annuelle de TVA (régime annuel)', de: 'Jährliche MwSt-Erklärung (Jahreszahler)', en: 'Annual VAT return (annual filers)' },
    appliesTo: 'annual-only filers (turnover below EUR 112,000), for the previous year',
    frequency: 'annual',
    ...cite(GUICHET_VAT),
  });
  out.push({
    date: iso(year, 4, 30),
    kind: 'vat_return_annual',
    title: { fr: 'Déclaration annuelle de TVA', de: 'Jährliche MwSt-Erklärung', en: 'Annual VAT return' },
    appliesTo: 'monthly and quarterly filers, for the previous year',
    frequency: 'annual',
    ...cite(GUICHET_VAT),
  });
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
