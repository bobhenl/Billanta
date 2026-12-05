import { describe, expect, it } from 'vitest';
import {
  TAX_DEADLINE_KINDS,
  applyTaxActivity,
  defaultTaxDeadlineKinds,
  isLegalEntityName,
  relevantTaxDeadlineKinds,
  taxCalendarYear,
  taxDeadlinesFor,
  withImpliedTaxDeadlineKinds,
  type TaxProfile
} from '../tax-deadlines.js';

const profile = (o: Partial<TaxProfile> = {}): TaxProfile => ({ country: 'CZ', vatStatus: 'payer', legalEntity: false, ...o });
const all = [...TAX_DEADLINE_KINDS];

describe('relevantTaxDeadlineKinds', () => {
  it('payer: regular VAT return, KH and souhrnné hlášení, no identified-person return', () => {
    const kinds = relevantTaxDeadlineKinds(all, profile());
    expect(kinds).toEqual(expect.arrayContaining(['vat_monthly', 'vat_quarterly', 'vat_other', 'ec_sales_list', 'health', 'social']));
    expect(kinds).not.toContain('vat_identified');
  });

  it('a pack country (DE) gets no Czech or Slovak deadlines; a row without a country stays Czech', () => {
    expect(relevantTaxDeadlineKinds(all, profile({ country: 'DE' }))).toEqual([]);
    expect(taxDeadlinesFor(all, profile({ country: 'pl' }), null, new Date(2026, 0, 10), 60)).toEqual([]);
    expect(relevantTaxDeadlineKinds(all, profile({ country: '' }))).toContain('vat_monthly');
    expect(relevantTaxDeadlineKinds(all, profile({ country: 'SK' }))).toContain('vat_monthly');
  });

  it('identified person: own return and souhrnné hlášení only', () => {
    const kinds = relevantTaxDeadlineKinds(all, profile({ vatStatus: 'identified' }));
    expect(kinds.filter((k) => k.startsWith('vat_') || k === 'ec_sales_list')).toEqual(['vat_identified', 'ec_sales_list']);
  });

  it('non-payer: no VAT deadlines at all', () => {
    const kinds = relevantTaxDeadlineKinds(all, profile({ vatStatus: 'non_payer' }));
    expect(kinds.filter((k) => k.startsWith('vat_') || k === 'ec_sales_list')).toEqual([]);
    expect(kinds).toContain('social');
  });

  it('company: no OSVČ advances, flat tax or overviews', () => {
    const kinds = relevantTaxDeadlineKinds(all, profile({ legalEntity: true }));
    for (const k of ['health', 'social', 'flat_tax', 'overviews'] as const) expect(kinds).not.toContain(k);
    expect(kinds).toContain('payroll');
    expect(relevantTaxDeadlineKinds(all, profile())).toEqual(expect.arrayContaining(['health', 'social', 'flat_tax', 'overviews']));
  });

  it('Slovakia: no Czech flat tax and overviews, insurance advances stay', () => {
    const kinds = relevantTaxDeadlineKinds(all, profile({ country: 'SK' }));
    expect(kinds).not.toContain('flat_tax');
    expect(kinds).not.toContain('overviews');
    expect(kinds).toContain('health');
  });
});

describe('defaultTaxDeadlineKinds', () => {
  it('follows the VAT status, and still takes the legacy boolean', () => {
    expect(defaultTaxDeadlineKinds('payer').slice(0, 2)).toEqual(['vat_monthly', 'ec_sales_list']);
    expect(defaultTaxDeadlineKinds('identified').slice(0, 2)).toEqual(['vat_identified', 'ec_sales_list']);
    expect(defaultTaxDeadlineKinds('non_payer')).toEqual(['health', 'social', 'income_tax', 'overviews']);
    expect(defaultTaxDeadlineKinds(true)).toEqual(defaultTaxDeadlineKinds('payer'));
    expect(defaultTaxDeadlineKinds(false)).toEqual(defaultTaxDeadlineKinds('non_payer'));
  });

  it('paušální režim: the flat tax instead of insurance advances, return and overviews', () => {
    expect(defaultTaxDeadlineKinds('non_payer', true)).toEqual(['flat_tax']);
    expect(defaultTaxDeadlineKinds('identified', true)).toEqual(['vat_identified', 'ec_sales_list', 'flat_tax']);
    expect(defaultTaxDeadlineKinds('non_payer', false)).toEqual(['health', 'social', 'income_tax', 'overviews']);
    expect(defaultTaxDeadlineKinds('non_payer', null)).toEqual(defaultTaxDeadlineKinds('non_payer'));
    expect(defaultTaxDeadlineKinds('non_payer', true, 'cz')).toEqual(['flat_tax']);
  });

  it('ignores a leftover paušální režim answer for a Slovak SZČO', () => {
    const kinds = defaultTaxDeadlineKinds('non_payer', true, 'sk');
    expect(kinds).toEqual(['health', 'social', 'income_tax', 'overviews']);
    // After the SK filter the advances are still there.
    const sk = profile({ country: 'SK', vatStatus: 'non_payer', flatTax: true });
    expect(relevantTaxDeadlineKinds(kinds, sk)).toEqual(['health', 'social', 'income_tax']);
  });
});

describe('taxDeadlinesFor', () => {
  // 1 Oct 2026; 25 Oct is a Sunday → 26 Oct (covers September).
  const today = new Date(2026, 9, 1);
  const kinds = ['vat_identified', 'ec_sales_list'] as const;

  it('shifts the 25th to the next working day', () => {
    const [first] = taxDeadlinesFor(kinds, profile({ vatStatus: 'identified' }), null, today, 30);
    expect(first?.date).toEqual(new Date(2026, 9, 26));
  });

  it('identified person: return plain with a foreign purchase that month, "only if" for a regular buyer, gone for someone who never buys abroad', () => {
    const none = profile({ vatStatus: 'identified', activity: { euSalesMonths: [], foreignPurchaseMonths: [] } });
    expect(taxDeadlinesFor(kinds, none, null, today, 30)).toEqual([]);
    const earlier = profile({ vatStatus: 'identified', activity: { euSalesMonths: [], foreignPurchaseMonths: ['2026-03'] } });
    expect(taxDeadlinesFor(kinds, earlier, null, today, 30).map((d) => [d.kind, !!d.conditional])).toEqual([['vat_identified', true]]);
    const unknown = profile({ vatStatus: 'identified' });
    expect(taxDeadlinesFor(kinds, unknown, null, today, 30).map((d) => [d.kind, !!d.conditional])).toEqual([
      ['vat_identified', true],
      ['ec_sales_list', true]
    ]);
    const seen = profile({ vatStatus: 'identified', activity: { euSalesMonths: ['2026-09'], foreignPurchaseMonths: ['2026-09'] } });
    expect(taxDeadlinesFor(kinds, seen, null, today, 30).map((d) => [d.kind, !!d.conditional])).toEqual([
      ['vat_identified', false],
      ['ec_sales_list', false]
    ]);
  });

  it('identified person: an EU service sale alone makes the return due (ř. 21), a sale in another month does not', () => {
    const sold = profile({ vatStatus: 'identified', activity: { euSalesMonths: ['2026-09'], foreignPurchaseMonths: [] } });
    expect(taxDeadlinesFor(['vat_identified'], sold, null, today, 30).map((d) => [d.kind, !!d.conditional])).toEqual([['vat_identified', false]]);
    const soldEarlier = profile({ vatStatus: 'identified', activity: { euSalesMonths: ['2026-07'], foreignPurchaseMonths: [] } });
    expect(taxDeadlinesFor(['vat_identified'], soldEarlier, null, today, 30)).toEqual([]);
  });

  it('souhrnné hlášení: only for a month with an EU service, the month before the deadline', () => {
    const august = profile({ activity: { euSalesMonths: ['2026-08'], foreignPurchaseMonths: [] } });
    expect(taxDeadlinesFor(['ec_sales_list'], august, null, today, 30)).toEqual([]);
    const unknown = profile();
    expect(taxDeadlinesFor(['ec_sales_list'], unknown, null, today, 30).map((d) => d.conditional)).toEqual([true]);
  });

  it('non-payer gets nothing even with VAT kinds chosen', () => {
    expect(taxDeadlinesFor(['vat_monthly', 'vat_identified', 'ec_sales_list'], profile({ vatStatus: 'non_payer' }), null, today, 30)).toEqual([]);
  });

  it('leaves other kinds alone', () => {
    const d = { kind: 'social' as const, date: new Date(2026, 9, 20), daysLeft: 19 };
    expect(applyTaxActivity([d], profile({ activity: { euSalesMonths: [], foreignPurchaseMonths: [] } }))).toEqual([d]);
  });
});

describe('taxDeadlinesFor in Slovakia', () => {
  const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const sk = profile({ country: 'SK' });

  it('uses Slovak due days: sociálne poistenie by the 8th, daňové priznanie by 31 March', () => {
    expect(taxDeadlinesFor(['social'], sk, null, new Date(2026, 9, 1), 30).map((d) => ymd(d.date))).toEqual(['2026-10-08']);
    expect(taxDeadlinesFor(['social'], profile(), null, new Date(2026, 9, 1), 30).map((d) => ymd(d.date))).toEqual(['2026-10-20']);
    expect(taxDeadlinesFor(['income_tax'], sk, null, new Date(2026, 2, 1), 45).map((d) => ymd(d.date))).toEqual(['2026-03-31']);
  });

  it('ignores the Czech official calendar and its wording', () => {
    const official = [{ date: '2026-10-26', tax: 'Daň z přidané hodnoty', description: 'Přiznání a splatnost daně za září', kind: 'vat' as const, quarterly: false }];
    const [vat] = taxDeadlinesFor(['vat_monthly'], sk, official, new Date(2026, 9, 1), 30);
    expect(ymd(vat!.date)).toBe('2026-10-26');
    expect(vat!.details).toBeUndefined();
  });
});

describe('monthly kontrolní hlášení of a quarterly company', () => {
  const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const company = profile({ legalEntity: true });

  it('is implied by vat_quarterly for a Czech legal entity only', () => {
    expect(withImpliedTaxDeadlineKinds(['vat_quarterly'], company)).toEqual(['vat_quarterly', 'control_statement']);
    expect(withImpliedTaxDeadlineKinds(['vat_quarterly'], profile())).toEqual(['vat_quarterly']);
    expect(withImpliedTaxDeadlineKinds(['vat_quarterly'], profile({ legalEntity: true, country: 'SK' }))).toEqual(['vat_quarterly']);
    expect(withImpliedTaxDeadlineKinds(['vat_monthly'], company)).toEqual(['vat_monthly']);
  });

  it('cannot be picked by hand', () => {
    expect(relevantTaxDeadlineKinds(['control_statement'], company)).toEqual([]);
  });

  it('falls in the months inside a quarter; the quarterly row covers the rest', () => {
    // 25 Nov 2026 is a Wednesday, 25 Oct a Sunday.
    const rows = taxDeadlinesFor(['vat_quarterly'], company, null, new Date(2026, 9, 1), 60).map((d) => [d.kind, ymd(d.date)]);
    expect(rows).toEqual([
      ['vat_quarterly', '2026-10-26'],
      ['control_statement', '2026-11-25']
    ]);
    const year = taxCalendarYear(['control_statement'], 2026, 'CZ').map((r) => r.statutory.getMonth());
    expect(year).toEqual([1, 2, 4, 5, 7, 8, 10, 11]);
    expect(taxCalendarYear(['control_statement'], 2026, 'SK')).toEqual([]);
  });

  it('a self-employed quarterly payer files kontrolní hlášení with the quarterly return only', () => {
    expect(taxDeadlinesFor(['vat_quarterly'], profile(), null, new Date(2026, 9, 1), 60).map((d) => d.kind)).toEqual(['vat_quarterly']);
  });
});

describe('isLegalEntityName', () => {
  it('tells a company from an OSVČ by the legal form', () => {
    for (const n of ['Firma s.r.o.', 'Firma, spol. s r.o.', 'Firma a.s.', 'Firma s. r. o.', 'Bytové družstvo', 'Firma k.s.']) expect(isLegalEntityName(n)).toBe(true);
    for (const n of ['Jan Novák', 'Jan Novák – grafika', '', null]) expect(isLegalEntityName(n)).toBe(false);
  });
});

describe('taxCalendarYear', () => {
  const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  it('CZ monthly VAT: twelve rows, a Sunday 25th moves to Monday', () => {
    const rows = taxCalendarYear(['vat_monthly'], 2026, 'CZ');
    expect(rows).toHaveLength(12);
    expect(ymd(rows[0]!.date)).toBe('2026-01-26');
    expect(ymd(rows[0]!.statutory)).toBe('2026-01-25');
  });

  it('CZ income tax 2027: 1 May is a Saturday and a holiday, so Monday 3 May', () => {
    expect(taxCalendarYear(['income_tax'], 2027, 'CZ').map((r) => ymd(r.date))).toEqual(['2027-05-03']);
  });

  it('SK: social advance on the 8th, return on 31 March, no Czech-only rows', () => {
    const social = taxCalendarYear(['social'], 2026, 'SK');
    expect(social).toHaveLength(12);
    // 8 February 2026 is a Sunday.
    expect(ymd(social[1]!.date)).toBe('2026-02-09');
    expect(taxCalendarYear(['income_tax'], 2026, 'SK').map((r) => ymd(r.date))).toEqual(['2026-03-31']);
    expect(taxCalendarYear(['flat_tax', 'overviews', 'payroll', 'property_tax'], 2026, 'SK')).toEqual([]);
  });

  it('CZ social advance stays on the 20th', () => {
    expect(taxCalendarYear(['social'], 2026, 'CZ').map((r) => r.statutory.getDate())).toEqual(Array(12).fill(20));
  });

  it('sorted by date, then by kind order', () => {
    const rows = taxCalendarYear(['ec_sales_list', 'vat_monthly', 'health'], 2026, 'CZ');
    expect(rows.slice(0, 3).map((r) => r.kind)).toEqual(['health', 'vat_monthly', 'ec_sales_list']);
  });

  it('quarterly VAT: four rows, each moved off the weekend', () => {
    const rows = taxCalendarYear(['vat_quarterly'], 2026, 'CZ');
    expect(rows.map((r) => ymd(r.date))).toEqual(['2026-01-26', '2026-04-27', '2026-07-27', '2026-10-26']);
  });
});
