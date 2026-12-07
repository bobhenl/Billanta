import { describe, expect, it } from 'vitest';
import { countryPackProblems } from '../countries/contract.js';
import { HK } from '../countries/hk/index.js';
import { isValidHkBrNumber } from '../countries/hk/tax-ids.js';
import { JP } from '../countries/jp/index.js';
import { jpDeadlines, jpHolidays } from '../countries/jp/dates.js';
import { isValidJpBankAccount, isValidJpCorporateNumber, isValidJpInvoiceRegistrationNumber } from '../countries/jp/tax-ids.js';
import { TH } from '../countries/th/index.js';
import { thDeadlines, thHolidays } from '../countries/th/dates.js';
import { formatThBranch, isValidThBankAccount, isValidThBranch, isValidThTaxId, normalizeThBranch } from '../countries/th/tax-ids.js';
import { KR } from '../countries/kr/index.js';
import { krDeadlines, krHolidays } from '../countries/kr/dates.js';
import { formatKrBusinessNumber, isValidKrBusinessNumber, normalizeKrBusinessNumber } from '../countries/kr/tax-ids.js';
import { isPackReducedRate, packReducedRateMark, packTaxRounding, roundTaxAmount, taxIdFields } from '../country-profile.js';
import { wrapThaiText } from '../invoice-pdf.js';

describe.each([TH, JP, HK, KR])('$code pack', (pack) => {
  it('passes the contract checks', () => {
    expect(countryPackProblems(pack)).toEqual([]);
  });

  it('has holidays for 2027 inside the year', () => {
    const days = pack.holidays(2027);
    expect(days.length).toBeGreaterThan(5);
    for (const d of days) expect(d.startsWith('2027-')).toBe(true);
  });

  it('never uses the em dash', () => {
    expect(JSON.stringify(pack)).not.toContain(String.fromCharCode(0x2014));
  });
});

describe('TH', () => {
  it('validates the 13-digit tax ID check digit', () => {
    expect(isValidThTaxId('0107544000108')).toBe(true);
    expect(isValidThTaxId('0-1075-44000-10-8')).toBe(true);
    expect(isValidThTaxId('0107544000109')).toBe(false);
    // Built with the algorithm, not real IDs: they tell weights 13..2 from 12..1.
    expect(isValidThTaxId('3101234567893')).toBe(true);
    expect(isValidThTaxId('3101234567898')).toBe(false);
    expect(isValidThTaxId('0105555123450')).toBe(true);
    expect(isValidThTaxId('010754400010')).toBe(false);
    expect(isValidThTaxId('')).toBe(false);
  });

  it('accepts 10- and 12-digit bank accounts only', () => {
    expect(isValidThBankAccount('123-4-56789-0')).toBe(true);
    expect(isValidThBankAccount('123456789012')).toBe(true);
    expect(isValidThBankAccount('12345678901')).toBe(false);
  });

  it('uses 7 % VAT and the tax invoice title', () => {
    const current = TH.indirectTax.rateSets.at(-1)!;
    expect(current.rates.find((r) => r.kind === 'standard')?.rate).toBe(7);
    expect(TH.invoice.title?.standard.th).toBe('ใบกำกับภาษี');
    expect(TH.indirectTax.smallBusiness?.threshold).toBe(1_800_000);
    expect(TH.payments.qr).toContain('promptpay');
  });

  it('lists the Bank of Thailand holidays incl. lunar substitutes', () => {
    const y2026 = thHolidays(2026);
    expect(y2026).toContain('2026-03-03'); // Makha Bucha
    expect(y2026).toContain('2026-06-01'); // Visakha Bucha on Sunday 31 May, moved
    expect(y2026).not.toContain('2026-10-16'); // Bangkok only
    expect(thHolidays(2027)).toContain('2027-02-22');
    // Unpublished year: solar dates only.
    expect(thHolidays(2030)).toContain('2030-04-13');
  });

  it('puts P.P.30 on the 15th and the 23rd', () => {
    const vat = thDeadlines(2026).filter((d) => d.kind.startsWith('vat_return'));
    expect(vat).toHaveLength(24);
    expect(vat.map((d) => d.date)).toContain('2026-11-23');
  });
});

describe('JP', () => {
  it('validates the corporate number check digit', () => {
    expect(isValidJpCorporateNumber('7000012050002')).toBe(true);
    expect(isValidJpCorporateNumber('2010001008824')).toBe(true);
    expect(isValidJpCorporateNumber('8000012050002')).toBe(false);
    expect(isValidJpCorporateNumber('700001205000')).toBe(false);
  });

  it('validates the qualified invoice registration number', () => {
    expect(isValidJpInvoiceRegistrationNumber('T7000012050002')).toBe(true);
    expect(isValidJpInvoiceRegistrationNumber('t7000-0120-50002')).toBe(true);
    expect(isValidJpInvoiceRegistrationNumber('7000012050002')).toBe(false);
    expect(isValidJpInvoiceRegistrationNumber('T8000012050002')).toBe(false);
  });

  it('validates a zengin account', () => {
    expect(isValidJpBankAccount('0001-001-1234567')).toBe(true);
    expect(isValidJpBankAccount('0001-001-123456')).toBe(false);
  });

  it('has 10 % and the reduced 8 % and no yen decimals', () => {
    const rates = JP.indirectTax.rateSets.at(-1)!.rates.map((r) => r.rate);
    expect(rates).toEqual([10, 8, 0]);
    expect(JP.currencyMinorUnits).toBe(0);
    expect(JP.indirectTax.smallBusiness?.threshold).toBe(10_000_000);
  });

  it('computes 2026 holidays with the substitute and citizens’ holidays', () => {
    expect(jpHolidays(2026)).toEqual([
      '2026-01-01', '2026-01-12', '2026-02-11', '2026-02-23', '2026-03-20', '2026-04-29',
      '2026-05-03', '2026-05-04', '2026-05-05', '2026-05-06', '2026-07-20', '2026-08-11',
      '2026-09-21', '2026-09-22', '2026-09-23', '2026-10-12', '2026-11-03', '2026-11-23',
    ]);
  });

  it('moves the 2027 vernal equinox off Sunday', () => {
    const y = jpHolidays(2027);
    expect(y).toContain('2027-03-21');
    expect(y).toContain('2027-03-22');
    expect(y).toContain('2027-09-23');
    expect(y).not.toContain('2027-09-22');
  });

  it('moves deadlines off weekends', () => {
    const d2026 = Object.fromEntries(jpDeadlines(2026).map((d) => [d.kind, d.date]));
    expect(d2026.income_tax_individual).toBe('2026-03-16'); // 15 March is a Sunday
    expect(d2026.consumption_tax_individual).toBe('2026-03-31');
    expect(d2026.corporate_tax_march_fy).toBe('2026-06-01'); // 31 May is a Sunday
    const d2027 = Object.fromEntries(jpDeadlines(2027).map((d) => [d.kind, d.date]));
    expect(d2027.income_tax_individual).toBe('2027-03-15');
  });
});

describe('HK', () => {
  it('checks the BR number shape', () => {
    expect(isValidHkBrNumber('12345678')).toBe(true);
    expect(isValidHkBrNumber('12345678-000')).toBe(true);
    expect(isValidHkBrNumber('12345678-000-07-26-a')).toBe(true);
    expect(isValidHkBrNumber('1234567')).toBe(false);
    expect(isValidHkBrNumber('12345678-00')).toBe(false);
  });

  it('has no indirect tax', () => {
    expect(HK.indirectTax.kind).toBe('none');
    expect(HK.indirectTax.rateSets).toHaveLength(0);
    expect(HK.payments.qr).toEqual(['fps']);
  });

  it('lists gazetted holidays and falls back to Easter-based ones', () => {
    expect(HK.holidays(2026)).toContain('2026-02-17');
    expect(HK.holidays(2027)).toContain('2027-12-27');
    // Easter 2030 is 21 April.
    expect(HK.holidays(2030)).toEqual(expect.arrayContaining(['2030-04-19', '2030-04-20', '2030-04-22']));
  });
});

describe('TH head office / branch', () => {
  it('stores the 5-digit number from the words or digits', () => {
    expect(normalizeThBranch('สำนักงานใหญ่')).toBe('00000');
    expect(normalizeThBranch('Head office')).toBe('00000');
    expect(normalizeThBranch('สาขาที่ 1')).toBe('00001');
    expect(normalizeThBranch('Branch No. 00012')).toBe('00012');
    expect(isValidThBranch('00012')).toBe(true);
    expect(isValidThBranch('0012')).toBe(false);
    expect(isValidThBranch(normalizeThBranch('branch 123456'))).toBe(false);
  });

  it('prints the words of DG Notification No. 199', () => {
    expect(formatThBranch('00000', 'th')).toBe('สำนักงานใหญ่');
    expect(formatThBranch('00003', 'th')).toBe('สาขาที่ 00003');
    expect(formatThBranch('00000', 'en')).toBe('Head office');
    expect(formatThBranch('00003', 'en')).toBe('Branch No. 00003');
  });

  it('is a tax_ids field with its own key and formatter', () => {
    const branch = taxIdFields('TH').find((f) => f.key === 'branch')!;
    expect(branch.column).toBe('tax_ids');
    expect(branch.format?.('00000', 'th')).toBe('สำนักงานใหญ่');
  });

  it('sources the e-filing 23rd only while the extension runs', () => {
    const vat = (y: number) => thDeadlines(y).filter((d) => d.kind.startsWith('vat_return'));
    expect(vat(2027).find((d) => d.date === '2027-01-23')?.source).toBeDefined();
    const feb = vat(2027).find((d) => d.date === '2027-02-23');
    expect(feb).toBeDefined();
    expect(feb?.source).toBeUndefined();
    expect(vat(2026).find((d) => d.date === '2026-12-15')?.source?.url).toContain('rd.go.th');
  });
});

describe('JP qualified invoice tax', () => {
  it('rounds once per rate per invoice, down to whole yen', () => {
    expect(packTaxRounding('JP', 'JPY')).toEqual({ mode: 'down', decimals: 0 });
    expect(packTaxRounding('jp', null)).toEqual({ mode: 'down', decimals: 0 });
    // A foreign-currency invoice keeps the currency's cents.
    expect(packTaxRounding('JP', 'USD')).toEqual({ mode: 'down', decimals: 2 });
    expect(packTaxRounding('DE', 'EUR')).toBeNull();
    expect(packTaxRounding('CZ', 'CZK')).toBeNull();
  });

  it('truncates symmetrically and ignores float noise', () => {
    const yen = { mode: 'down', decimals: 0 } as const;
    // Two 8 % lines of 1,049 yen: 83.92 + 83.92 = 167.84, so 167, where
    // rounding each line first would give 83 + 83 = 166.
    expect(roundTaxAmount(1049 * 0.08 + 1049 * 0.08, yen)).toBe(167);
    expect(roundTaxAmount(1049 * 0.08, yen) * 2).toBe(166);
    expect(roundTaxAmount(-167.84, yen)).toBe(-167);
    expect(Object.is(roundTaxAmount(-0.4, yen), 0)).toBe(true);
    expect(roundTaxAmount(0.1 * 3, { mode: 'down', decimals: 1 })).toBe(0.3);
    // 0.29 * 100 is 28.999999999999996 in floating point.
    expect(roundTaxAmount(0.29, { mode: 'down', decimals: 2 })).toBe(0.29);
    expect(roundTaxAmount(2.5, { mode: 'half_up', decimals: 0 })).toBe(3);
    expect(roundTaxAmount(2.1, { mode: 'up', decimals: 0 })).toBe(3);
  });

  it('marks reduced-rate lines with a legend', () => {
    expect(packReducedRateMark('JP', 'ja')).toEqual({ mark: '※', legend: '※は軽減税率（8%）対象' });
    expect(packReducedRateMark('JP', 'en')?.legend).toContain('8 %');
    expect(packReducedRateMark('DE', 'de')).toBeNull();
    expect(isPackReducedRate('JP', 8, '2026-12-01')).toBe(true);
    expect(isPackReducedRate('JP', 10, '2026-12-01')).toBe(false);
    expect(isPackReducedRate('JP', 0, '2026-12-01')).toBe(false);
    expect(isPackReducedRate('JP', null, '2026-12-01')).toBe(false);
  });

  it('sources the 2026 and 2027 due dates', () => {
    for (const y of [2026, 2027]) {
      const dated = jpDeadlines(y).filter((d) => d.source);
      expect(dated.length).toBeGreaterThan(0);
      expect(dated.every((d) => d.checked === '2026-12-07')).toBe(true);
    }
  });
});

describe('wrapThaiText', () => {
  const text = 'ค่าบริการพัฒนาซอฟต์แวร์รายเดือนสำหรับลูกค้า';
  const measure = (s: string) => s.length;

  it('breaks only between words, within the width', () => {
    const lines = wrapThaiText(text, 12, measure).split('\n');
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join('')).toBe(text);
    for (const line of lines) {
      // A vowel or tone mark parted from its consonant would start a line.
      expect(line).not.toMatch(/^[ัิ-ฺ็-๎]/);
      expect(measure(line)).toBeLessThanOrEqual(12);
    }
  });

  it('leaves text without Thai and short text alone', () => {
    expect(wrapThaiText('Consulting services for December', 5, measure)).toBe('Consulting services for December');
    expect(wrapThaiText('ค่าบริการ', 100, measure)).toBe('ค่าบริการ');
  });
});

describe('KR', () => {
  it('validates the business registration number check digit', () => {
    expect(isValidKrBusinessNumber('1248100998')).toBe(true);
    expect(isValidKrBusinessNumber(normalizeKrBusinessNumber('124-81-00998'))).toBe(true);
    expect(isValidKrBusinessNumber('1248100999')).toBe(false);
    expect(isValidKrBusinessNumber('2208100998')).toBe(false);
    expect(isValidKrBusinessNumber('124810099')).toBe(false);
    expect(formatKrBusinessNumber('1248100998')).toBe('124-81-00998');
  });

  it('has 10 % VAT in whole won and the NTS e-tax invoice mandate', () => {
    expect(KR.indirectTax.rateSets.at(-1)!.rates.map((r) => r.rate)).toEqual([10, 0]);
    expect(KR.currencyMinorUnits).toBe(0);
    expect(KR.invoice.title?.standard.ko).toBe('세금계산서');
    expect(KR.einvoicing).toEqual([expect.objectContaining({ scope: 'b2b', model: 'real_time_reporting', from: 'in_force' })]);
    expect(KR.caveats[0]).toMatch(/^NOT READY/);
  });

  it('lists the 2026 holidays incl. the restored Labour and Constitution days', () => {
    expect(krHolidays(2026)).toEqual(expect.arrayContaining(['2026-05-01', '2026-07-17', '2026-06-03', '2026-09-25', '2026-10-05']));
    // Unpublished year: solar dates only.
    expect(krHolidays(2030)).toContain('2030-03-01');
    expect(krHolidays(2030)).toHaveLength(10);
  });

  it('matches the NTS 2026 calendar and moves deadlines off holidays', () => {
    const d = Object.fromEntries(krDeadlines(2026).map((x) => [x.kind, x.date]));
    expect(d).toEqual({
      vat_final_2: '2026-01-26',
      corporate_tax_dec_fy: '2026-03-31',
      vat_preliminary_1: '2026-04-27',
      income_tax_individual: '2026-06-01',
      vat_final_1: '2026-07-27',
      vat_preliminary_2: '2026-10-26',
    });
    expect(krDeadlines(2026).every((x) => x.source && x.checked)).toBe(true);
    expect(krDeadlines(2030).some((x) => x.source)).toBe(false);
  });
});
