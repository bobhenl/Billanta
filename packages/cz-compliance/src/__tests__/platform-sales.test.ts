import { describe, expect, it } from 'vitest';
import {
  JP_REVERSE_CHARGE,
  nonEuBusinessIds,
  platformCheckoutNotice,
  platformInvoiceNote,
  platformVatTreatment,
  stripeTaxIdFor,
} from '../platform-sales.js';

describe('platformVatTreatment', () => {
  it('is domestic for CZ and reverse charge for the other EU states, SK and GR (EL) included', () => {
    expect(platformVatTreatment('CZ')).toBe('domestic');
    expect(platformVatTreatment('sk')).toBe('eu_reverse_charge');
    expect(platformVatTreatment('DE')).toBe('eu_reverse_charge');
    expect(platformVatTreatment('EL')).toBe('eu_reverse_charge');
  });

  it('is outside the EU for the opened countries', () => {
    for (const c of ['GB', 'AU', 'NZ', 'CA', 'US', 'SG', 'HK']) expect(platformVatTreatment(c)).toBe('outside_eu');
  });

  it('sells to CH and LI below the worldwide CHF 100,000 and to JP by reverse charge', () => {
    expect(platformVatTreatment('CH')).toBe('outside_eu');
    expect(platformVatTreatment('li')).toBe('outside_eu');
    expect(platformVatTreatment('JP')).toBe('outside_eu');
  });

  it('holds back other countries and nothing', () => {
    for (const c of ['NO', 'AE', 'KR', '', null, undefined]) expect(platformVatTreatment(c)).toBeNull();
  });
});

describe('nonEuBusinessIds', () => {
  it('accepts a valid UK VAT number before the company number', () => {
    expect(nonEuBusinessIds('GB', { ico: '00445790', dic: 'GB 999 9999 73' })).toEqual([
      { kind: 'vat', key: 'dic', label: 'VAT registration number', value: '999999973' },
      { kind: 'company', key: 'ico', label: 'Company number', value: '00445790' },
    ]);
  });

  it('drops numbers that fail the checksum', () => {
    expect(nonEuBusinessIds('GB', { ico: null, dic: 'GB 999 9999 74' })).toEqual([]);
    expect(nonEuBusinessIds('AU', { ico: '51 824 753 557', dic: null })).toEqual([]);
  });

  it('accepts an ABN and an EIN', () => {
    expect(nonEuBusinessIds('AU', { ico: '51 824 753 556', dic: null })).toMatchObject([{ kind: 'company', value: '51824753556' }]);
    expect(nonEuBusinessIds('US', { ico: '12-3456789', dic: null })).toMatchObject([{ kind: 'company', key: 'ico' }]);
  });

  it('never counts a US SSN as business proof', () => {
    expect(nonEuBusinessIds('US', { ico: null, dic: null, taxIds: { tax: '123-45-6789' } })).toEqual([]);
  });

  it('accepts a Swiss UID with or without the MWST / TVA / IVA suffix', () => {
    expect(nonEuBusinessIds('CH', { ico: 'CHE-123.456.788', dic: null })).toEqual([
      { kind: 'company', key: 'ico', label: 'Business ID (UID)', value: 'CHE-123.456.788' },
    ]);
    expect(nonEuBusinessIds('CH', { ico: 'CHE123456788 TVA', dic: null })).toMatchObject([{ kind: 'company', value: 'CHE-123.456.788' }]);
    expect(nonEuBusinessIds('CH', { ico: null, dic: 'CHE-123.456.788 IVA' })).toMatchObject([{ kind: 'vat', value: 'CHE-123.456.788 IVA' }]);
    expect(nonEuBusinessIds('CH', { ico: 'CHE-123.456.789', dic: null })).toEqual([]);
  });

  it('accepts a Liechtenstein MWST or register number', () => {
    expect(nonEuBusinessIds('LI', { ico: null, dic: 'FL 12345' })).toMatchObject([{ kind: 'vat', value: '12345' }]);
    expect(nonEuBusinessIds('LI', { ico: 'FL-0002.123.456-7', dic: null })).toMatchObject([{ kind: 'company', value: 'FL-0002.123.456-7' }]);
    expect(nonEuBusinessIds('LI', { ico: 'FL-0002.123', dic: '123' })).toEqual([]);
  });

  it('accepts a Japanese corporate number or T registration number with a good check digit', () => {
    expect(nonEuBusinessIds('JP', { ico: '7000012050002', dic: 'T7000012050002' })).toEqual([
      { kind: 'vat', key: 'dic', label: 'Invoice registration number', value: 'T7000012050002' },
      { kind: 'company', key: 'ico', label: 'Corporate number', value: '7000012050002' },
    ]);
    expect(nonEuBusinessIds('JP', { ico: '8000012050002', dic: 'T8000012050002' })).toEqual([]);
  });

  it('is empty for a country without a pack', () => {
    expect(nonEuBusinessIds('CZ', { ico: '27604977', dic: 'CZ27604977' })).toEqual([]);
  });
});

describe('stripeTaxIdFor', () => {
  it('maps the main numbers to Stripe types', () => {
    expect(stripeTaxIdFor('GB', { kind: 'vat', key: 'dic', value: '999999973' })).toEqual({ type: 'gb_vat', value: 'GB999999973' });
    expect(stripeTaxIdFor('AU', { kind: 'company', key: 'ico', value: '51824753556' })).toEqual({ type: 'au_abn', value: '51824753556' });
    expect(stripeTaxIdFor('US', { kind: 'company', key: 'ico', value: '12-3456789' })).toEqual({ type: 'us_ein', value: '12-3456789' });
    expect(stripeTaxIdFor('HK', { kind: 'company', key: 'ico', value: '12345678-000' })).toEqual({ type: 'hk_br', value: '12345678' });
    expect(stripeTaxIdFor('DE', { kind: 'vat', key: 'dic', value: 'DE136695976' })).toEqual({ type: 'eu_vat', value: 'DE136695976' });
  });

  it('maps the CH, LI and JP numbers, but not the LI register number', () => {
    expect(stripeTaxIdFor('CH', { kind: 'vat', key: 'dic', value: 'CHE-123.456.788 MWST' })).toEqual({ type: 'ch_vat', value: 'CHE-123.456.788 MWST' });
    expect(stripeTaxIdFor('CH', { kind: 'company', key: 'ico', value: 'CHE-123.456.788' })).toEqual({ type: 'ch_uid', value: 'CHE-123.456.788' });
    expect(stripeTaxIdFor('LI', { kind: 'vat', key: 'dic', value: '12345' })).toEqual({ type: 'li_vat', value: '12345' });
    expect(stripeTaxIdFor('LI', { kind: 'company', key: 'ico', value: 'FL-0002.123.456-7' })).toBeNull();
    expect(stripeTaxIdFor('JP', { kind: 'vat', key: 'dic', value: 'T7000012050002' })).toEqual({ type: 'jp_trn', value: 'T7000012050002' });
    expect(stripeTaxIdFor('JP', { kind: 'company', key: 'ico', value: '7000012050002' })).toEqual({ type: 'jp_cn', value: '7000012050002' });
  });

  it('has no type for a UK company number, a 12-digit UK VAT number or a second ID in tax_ids', () => {
    expect(stripeTaxIdFor('GB', { kind: 'company', key: 'ico', value: '00445790' })).toBeNull();
    expect(stripeTaxIdFor('GB', { kind: 'vat', key: 'dic', value: '999999973001' })).toBeNull();
    expect(stripeTaxIdFor('CA', { kind: 'vat', key: 'vat', value: '1234567890TQ0001' })).toBeNull();
    expect(stripeTaxIdFor('DE', { kind: 'company', key: 'ico', value: 'HRB 12345' })).toBeNull();
  });
});

describe('platformInvoiceNote', () => {
  it('has no note for a Czech buyer', () => {
    expect(platformInvoiceNote('domestic', 'cs')).toBeNull();
  });

  it('always carries the Czech reverse-charge wording, then Slovak or English', () => {
    expect(platformInvoiceNote('eu_reverse_charge', 'cs')).toMatch(/^Daň odvede zákazník\./);
    expect(platformInvoiceNote('eu_reverse_charge', 'cs')).not.toContain('\n');
    expect(platformInvoiceNote('eu_reverse_charge', 'sk')).toMatch(/\nPrenesenie daňovej povinnosti/);
    expect(platformInvoiceNote('eu_reverse_charge', 'de')).toMatch(/^Daň odvede zákazník.*\nReverse charge/s);
  });

  it('says outside the scope of Czech VAT for buyers outside the EU', () => {
    expect(platformInvoiceNote('outside_eu', 'en')).toMatch(/^Plnění nepodléhá DPH v ČR.*\nOutside the scope of Czech VAT/s);
    expect(platformInvoiceNote('outside_eu', 'en', 'GB')!.split('\n')).toHaveLength(2);
  });

  it('adds the Swiss acquisition-tax line for CH and LI buyers', () => {
    for (const c of ['CH', 'li']) {
      const lines = platformInvoiceNote('outside_eu', 'de', c)!.split('\n');
      expect(lines, c).toHaveLength(3);
      expect(lines[1]).toMatch(/^Outside the scope of Czech VAT/);
      expect(lines[2]).toMatch(/Bezugsteuer, Art\. 45 MWSTG.*accounted for by the customer/);
    }
  });

  it('tells a Japanese buyer in English and Japanese that it pays the consumption tax', () => {
    const lines = platformInvoiceNote('outside_eu', 'en', 'JP')!.split('\n');
    expect(lines.slice(2)).toEqual([JP_REVERSE_CHARGE.en, JP_REVERSE_CHARGE.ja]);
    expect(lines[3]).toContain('リバースチャージ方式');
    // Never on an EU invoice, even if the country were passed.
    expect(platformInvoiceNote('eu_reverse_charge', 'en', 'JP')).not.toContain('Japanese');
  });
});

describe('platformCheckoutNotice', () => {
  it('shows the Japanese reverse-charge notice before payment, only for JP', () => {
    expect(platformCheckoutNotice('jp')).toBe(`${JP_REVERSE_CHARGE.en}\n${JP_REVERSE_CHARGE.ja}`);
    for (const c of ['CH', 'GB', 'CZ', null]) expect(platformCheckoutNotice(c)).toBeNull();
  });
});
