import { describe, expect, it } from 'vitest';
import { nonEuBusinessIds, platformInvoiceNote, platformVatTreatment, stripeTaxIdFor } from '../platform-sales.js';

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

  it('holds back CH, LI, other countries and nothing', () => {
    for (const c of ['CH', 'LI', 'NO', 'JP', 'AE', '', null, undefined]) expect(platformVatTreatment(c)).toBeNull();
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
  });
});
