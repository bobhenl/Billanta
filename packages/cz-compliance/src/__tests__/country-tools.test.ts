import { describe, expect, it } from 'vitest';
import {
  COUNTRY_PACKS,
  MIN_INDEXED_DEADLINES,
  countryDeadlineList,
  countryInvoiceView,
  countryLessonQuiz,
  countryToolAvailable,
  countryToolIndexable,
  countryToolLocales,
  countryVatView,
  hasCalculableTax,
  isStatutoryRequirement,
  taxFromGross,
  taxFromNet,
} from '../index.js';

const DAY = '2026-06-15';
const SITE = ['cs', 'sk', 'en', 'de', 'pl', 'nl', 'fr'];

describe('countryVatView', () => {
  it('is null for CZ, SK and unknown codes', () => {
    expect(countryVatView('CZ', DAY)).toBeNull();
    expect(countryVatView('sk', DAY)).toBeNull();
    expect(countryVatView('XX', DAY)).toBeNull();
  });

  it('gives the nationwide rates of the day, highest first', () => {
    // GOV.UK VAT rates: 20 / 5 / 0 since 4 January 2011.
    const gb = countryVatView('gb', DAY)!;
    expect(gb.rates.map((r) => r.rate)).toEqual([20, 5, 0]);
    expect(gb.rates[0]!.kind).toBe('standard');
    expect(gb.currency).toBe('GBP');
    expect(gb.registrationThreshold).toEqual({ amount: 90000, currency: 'GBP' });
    expect(gb.smallBusiness).toBeNull();
    expect(gb.regions).toEqual([]);
  });

  it('keeps region rates apart from nationwide ones (US sales tax)', () => {
    const us = countryVatView('US', DAY)!;
    expect(us.kind).toBe('sales_tax');
    expect(us.rates).toEqual([]);
    const ca = us.regions.find((r) => r.code === 'US-CA')!;
    expect(ca.name).toBe('California');
    expect(ca.rates[0]!.rate).toBe(7.25);
    // Sorted by name, so Alabama comes first.
    expect(us.regions[0]!.name).toBe('Alabama');
    expect(hasCalculableTax(us)).toBe(true);
  });

  it('picks the set in force on the day and announces the next one', () => {
    // A synthetic history on a real pack: the view must follow validFrom, not array order.
    const pack = COUNTRY_PACKS.GB!;
    const original = pack.indirectTax.rateSets;
    (pack.indirectTax as { rateSets: unknown }).rateSets = [
      { validFrom: '2011-01-04', rates: [{ rate: 20, kind: 'standard' }] },
      { validFrom: '2027-01-01', rates: [{ rate: 22, kind: 'standard' }] },
    ];
    try {
      const before = countryVatView('GB', '2026-12-31')!;
      expect(before.rates[0]!.rate).toBe(20);
      expect(before.validFrom).toBe('2011-01-04');
      expect(before.upcoming).toEqual({ validFrom: '2027-01-01', rates: [{ rate: 22, kind: 'standard' }] });
      const after = countryVatView('GB', '2027-01-01')!;
      expect(after.rates[0]!.rate).toBe(22);
      expect(after.upcoming).toBeNull();
    } finally {
      (pack.indirectTax as { rateSets: unknown }).rateSets = original;
    }
  });

  it('reports no calculable tax for Hong Kong', () => {
    const hk = countryVatView('HK', DAY)!;
    expect(hk.kind).toBe('none');
    expect(hasCalculableTax(hk)).toBe(false);
  });

  it('carries the small-business note of the pack (§ 19 UStG)', () => {
    const de = countryVatView('DE', DAY)!;
    expect(de.smallBusiness?.threshold).toBe(25000);
    expect(de.smallBusiness?.invoiceNote.de).toMatch(/§ 19 UStG/);
  });
});

describe('countryInvoiceView', () => {
  it('marks a pack whose items are all common practice as not statutory', () => {
    expect(countryInvoiceView('HK')!.statutory).toBe(false);
    expect(countryInvoiceView('GB')!.statutory).toBe(true);
    expect(isStatutoryRequirement({ field: 'issue_date', rule: 'practice' })).toBe(false);
    expect(isStatutoryRequirement({ field: 'issue_date' })).toBe(false);
    expect(isStatutoryRequirement({ field: 'issue_date', rule: '§ 29 ZDPH' })).toBe(true);
  });

  it('copies the numbering, retention and e-invoicing data', () => {
    const gb = countryInvoiceView('GB')!;
    // VAT Notice 700 §16.6: simplified invoices up to GBP 250.
    expect(gb.simplifiedThreshold).toEqual({ amount: 250, currency: 'GBP' });
    expect(gb.retentionYears).toBe(6);
    expect(gb.numbering.seriesRegistration).toBe(false);
    expect(gb.einvoicing.every((m) => m.platform === 'Peppol')).toBe(true);
    expect(countryInvoiceView('CZ')).toBeNull();
  });
});

describe('country tool pages', () => {
  it('has a calendar page only where the pack has deadlines', () => {
    expect(countryToolAvailable('tax-calendar', 'GB', 2026)).toBe(true);
    expect(countryToolAvailable('tax-calendar', 'XX', 2026)).toBe(false);
    expect(countryDeadlineList('XX', 2026)).toBeNull();
    // Hong Kong has a calendar of one date: served, but too thin to index.
    expect(countryToolAvailable('tax-calendar', 'HK', 2026)).toBe(true);
    expect(countryToolIndexable('tax-calendar', 'HK', DAY)).toBe(false);
    const gb = countryDeadlineList('GB', 2026)!;
    expect([...gb].map((d) => d.date)).toEqual([...gb].map((d) => d.date).sort());
    expect(countryToolAvailable('vat', 'CZ', 2026)).toBe(false);
  });

  it('indexes only pages with content of their own', () => {
    expect(countryToolIndexable('vat', 'GB', DAY)).toBe(true);
    expect(countryToolIndexable('vat', 'US', DAY)).toBe(true);
    // Served (an honest "no VAT here" notice) but not indexed.
    expect(countryToolAvailable('vat', 'HK', 2026)).toBe(true);
    expect(countryToolIndexable('vat', 'HK', DAY)).toBe(false);
    expect(countryToolIndexable('invoice-requirements', 'HK', DAY)).toBe(false);
    expect(countryToolIndexable('invoice-requirements', 'AT', DAY)).toBe(true);
    expect(countryToolIndexable('tax-calendar', 'GB', DAY)).toBe(true);
  });

  it('does not index a calendar with fewer than four dates', () => {
    const qa = countryDeadlineList('QA', 2026)!;
    expect(qa.length).toBeLessThan(MIN_INDEXED_DEADLINES);
    expect(countryToolAvailable('tax-calendar', 'QA', 2026)).toBe(true);
    expect(countryToolIndexable('tax-calendar', 'QA', DAY)).toBe(false);
    const om = countryDeadlineList('OM', 2026)!;
    expect(om.length).toBe(MIN_INDEXED_DEADLINES);
    expect(countryToolIndexable('tax-calendar', 'OM', DAY)).toBe(true);
  });

  it('publishes a country page in English and the country’s own languages the site has', () => {
    expect(countryToolLocales('GB', SITE)).toEqual(['en']);
    // de-AT folds into de.
    expect(countryToolLocales('AT', SITE)).toEqual(['en', 'de']);
    expect(countryToolLocales('BE', SITE)).toEqual(['en', 'nl', 'fr', 'de']);
    // Danish is not a site language.
    expect(countryToolLocales('DK', SITE)).toEqual(['en']);
    expect(countryToolLocales('CZ', SITE)).toEqual([]);
    expect(countryToolLocales('AT', ['cs', 'sk'])).toEqual([]);
  });
});

describe('tax rounding', () => {
  it('rounds to the currency’s minor units', () => {
    expect(taxFromNet(1000, 20)).toEqual({ net: 1000, tax: 200, gross: 1200 });
    expect(taxFromGross(1000, 20)).toEqual({ net: 833.33, tax: 166.67, gross: 1000 });
    // JPY has no minor unit.
    expect(taxFromGross(1000, 10, 0)).toEqual({ net: 909, tax: 91, gross: 1000 });
    expect(taxFromNet(1005, 8, 0)).toEqual({ net: 1005, tax: 80, gross: 1085 });
  });
});

describe('countryLessonQuiz', () => {
  it('builds the VAT rate exercise from the pack', () => {
    const q = countryLessonQuiz('GB', 'vat_rates', DAY);
    expect(q.map((x) => x.id)).toEqual(['standard_rate', 'reduced_rates', 'tax_from_net', 'tax_from_gross']);
    expect(q[0]).toEqual({ id: 'standard_rate', rate: 20 });
    expect(q[1]).toEqual({ id: 'reduced_rates', rates: [5] });
    expect(q[3]).toMatchObject({ net: 833.33, tax: 166.67, currency: 'GBP' });
  });

  it('answers "no tax" for a country without VAT instead of inventing rates', () => {
    expect(countryLessonQuiz('HK', 'vat_rates', DAY)).toEqual([{ id: 'no_tax' }]);
    expect(countryLessonQuiz('HK', 'cross_border', DAY)).toEqual([{ id: 'no_tax' }]);
  });

  it('asks only what the pack knows', () => {
    // GB has a registration threshold but no small-business exemption note.
    expect(countryLessonQuiz('GB', 'vat_registration', DAY).map((x) => x.id)).toEqual(['registration']);
    expect(countryLessonQuiz('DE', 'vat_registration', DAY).map((x) => x.id)).toEqual(['small_business']);
    const au = countryLessonQuiz('AU', 'invoice_content', DAY);
    expect(au.find((x) => x.id === 'document_title')).toMatchObject({ title: { en: 'Tax invoice' } });
    expect(countryLessonQuiz('GB', 'invoice_content', DAY).some((x) => x.id === 'document_title')).toBe(false);
    expect(countryLessonQuiz('CZ', 'vat_rates', DAY)).toEqual([]);
  });

  it('reads supply date and e-invoicing from the pack', () => {
    expect(countryLessonQuiz('GB', 'tax_point', DAY)).toEqual([
      { id: 'supply_date', required: true },
      { id: 'einvoicing', from: '2029-04-01' },
    ]);
    expect(countryLessonQuiz('HK', 'tax_point', DAY)).toEqual([
      { id: 'supply_date', required: false },
      { id: 'einvoicing', from: null },
    ]);
  });
});
