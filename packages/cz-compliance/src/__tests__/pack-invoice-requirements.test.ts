import { describe, expect, it } from 'vitest';
import { checkInvoiceRequirements } from '../invoice-requirements.js';
import { packInvoiceTitle } from '../country-profile.js';
import type { IsdocParty } from '../isdoc-generator.js';

// The English-speaking packs through the one requirements check every country uses.

// Fictitious parties.
const supplier = {
  legalName: 'Thornbury Design Ltd',
  ico: '01234567',
  dic: 'GB123456789',
  address: { street: '1 Example Lane', city: 'Leeds', postalCode: 'LS1 1AA', countryCode: 'GB' },
};
const customer = {
  legalName: 'Kestrel Studio Ltd',
  isPerson: false,
  address: { street: '9 Sample Road', city: 'York', postalCode: 'YO1 1AA', countryCode: 'GB' },
};

interface Input {
  country: string;
  supplier: IsdocParty;
  customer?: IsdocParty & { isPerson?: boolean };
  taxRegistered: boolean;
  taxDocument: boolean;
  reverseCharge?: boolean;
  totalWithTax?: number;
  currency?: string;
  lines: { description: string; quantity: number }[];
}
const base: Input = {
  country: 'GB',
  supplier,
  customer,
  taxRegistered: true,
  taxDocument: true,
  totalWithTax: 1200,
  currency: 'GBP',
  lines: [{ description: 'Logo design', quantity: 1 }],
};
const check = (input: Partial<Input>) => {
  const i = { ...base, ...input };
  return checkInvoiceRequirements({
    country: i.country,
    supplier: i.supplier,
    customer: i.customer,
    vatStatus: i.taxRegistered ? 'payer' : 'non_payer',
    taxDocument: i.taxDocument,
    reverseCharge: i.reverseCharge,
    total: i.totalWithTax == null ? undefined : { amount: i.totalWithTax, currency: i.currency ?? 'GBP' },
    lines: i.lines,
  });
};
const codes = (input: Partial<Input>) => check(input).map((i) => `${i.field}:${i.code}`);
const issues = (input: Partial<Input>) => check(input).map((i) => `${i.field}:${i.code}:${i.severity}:${i.rule ?? ''}`);

describe('checkInvoiceRequirements for the English-speaking packs', () => {
  it('leaves CZ and SK to the ZDPH check', () => {
    const noName = { supplier: { ...supplier, legalName: '' } };
    expect(check({ ...noName, country: 'CZ' }).find((i) => i.code === 'nameMissing')?.rule).toBe('§435 OZ');
    expect(check({ ...noName, country: 'sk' }).find((i) => i.code === 'nameMissing')?.rule).toBe('§3a ObZ');
  });

  it('passes a complete GB VAT invoice', () => {
    expect(check(base)).toEqual([]);
  });

  it('GB: VAT number and customer details only for a VAT-registered supplier', () => {
    expect(codes({ supplier: { ...supplier, dic: '' } })).toEqual(['supplier:dicMissing']);
    expect(codes({ supplier: { ...supplier, dic: '' }, taxRegistered: false })).toEqual([]);
    expect(codes({ supplier: { ...supplier, dic: '' }, taxDocument: false })).toEqual([]);
    expect(issues({ customer: undefined })).toEqual(['customer:customerMissing:error:VAT Notice 700 §16.3']);
    // Not registered: no VAT rule, only the practical reminder every document gets.
    expect(issues({ customer: undefined, taxRegistered: false })).toEqual(['customer:customerMissing:warning:']);
    expect(codes({ customer: { ...customer, address: { ...customer.address, city: '' } } })).toEqual(['customer:addressIncomplete']);
  });

  it('GB: the issue cites the pack rule; a missing company number is a warning', () => {
    const [issue] = check({ supplier: { ...supplier, dic: '' } });
    expect(issue).toEqual({ rule: 'VAT Notice 700 §16.3', field: 'supplier', code: 'dicMissing', severity: 'error' });
    const [company] = check({ supplier: { ...supplier, ico: '' } });
    expect(company).toMatchObject({ code: 'companyIdMissing', severity: 'warning' });
  });

  it('GB: buyer VAT number only for reverse charge', () => {
    expect(codes({ reverseCharge: true })).toEqual(['customer:dicMissingReverse']);
    expect(codes({ reverseCharge: true, customer: { ...customer, dic: 'DE123456789' } })).toEqual([]);
  });

  it('lines: none, unnamed, zero quantity', () => {
    expect(codes({ lines: [] })).toEqual(['lines:noLines']);
    expect(codes({ lines: [{ description: ' ', quantity: 1 }] })).toEqual(['lines:lineNameMissing']);
    expect(codes({ lines: [{ description: 'Logo', quantity: 0 }] })).toEqual(['lines:zeroQuantity']);
  });

  it('AU: buyer identity from AUD 1,000 incl. GST', () => {
    const au = { country: 'AU', currency: 'AUD', supplier: { ...supplier, dic: '', ico: '51824753556' } };
    const rule = 'Buyer identity or ABN from AUD 1,000 incl. GST';
    expect(issues({ ...au, customer: undefined, totalWithTax: 999.99 })).toEqual(['customer:customerMissing:warning:']);
    expect(issues({ ...au, customer: undefined, totalWithTax: 1000 })).toEqual([`customer:customerMissing:error:${rule}`]);
    // Another currency cannot be compared with the threshold: full rules.
    expect(issues({ ...au, customer: undefined, totalWithTax: 10, currency: 'EUR' })).toEqual([`customer:customerMissing:error:${rule}`]);
    // ABN on every tax invoice.
    expect(codes({ ...au, supplier: { ...au.supplier, ico: '' } })).toEqual(['supplier:companyIdMissing']);
  });

  it('NZ and SG: buyer name and address above 1,000', () => {
    const nz = { country: 'NZ', currency: 'NZD', supplier: { ...supplier, dic: '123-456-789' } };
    expect(issues({ ...nz, customer: undefined, totalWithTax: 1000 })).toEqual(['customer:customerMissing:warning:']);
    expect(check({ ...nz, customer: undefined, totalWithTax: 1000.01 })).toEqual([
      expect.objectContaining({ field: 'customer', code: 'customerMissing', severity: 'error', rule: expect.any(String) }),
    ]);
    const sg = { country: 'SG', currency: 'SGD', supplier: { ...supplier, dic: 'M90312345X' } };
    expect(codes({ ...sg, customer: { ...customer, address: { ...customer.address, street: '' } }, totalWithTax: 5000 })).toEqual([
      'customer:addressIncomplete',
    ]);
  });

  it('CA: GST number from CAD 100', () => {
    const ca = { country: 'CA', currency: 'CAD', supplier: { ...supplier, dic: '' } };
    expect(codes({ ...ca, totalWithTax: 99.99 })).toEqual([]);
    expect(codes({ ...ca, totalWithTax: 100 })).toEqual(['supplier:dicMissing']);
  });

  it('US: sold-to address matters only when collecting sales tax', () => {
    const us = { country: 'US', currency: 'USD', supplier: { ...supplier, dic: '' } };
    const noAddress = { ...customer, address: { ...customer.address, street: '' } };
    expect(codes({ ...us, customer: noAddress })).toEqual(['customer:addressIncomplete']);
    expect(codes({ ...us, customer: noAddress, taxRegistered: false })).toEqual([]);
  });

  it('HK: common practice only, so warnings without a rule', () => {
    expect(check({ country: 'HK', supplier: { ...supplier, legalName: '' } })).toEqual([{ field: 'supplier', code: 'nameMissing', severity: 'warning' }]);
  });

  it('a plain B2B buyer without a VAT number is a warning', () => {
    const be = check({ country: 'BE', supplier: { ...supplier, dic: 'BE0123456789' } });
    expect(be.find((i) => i.field === 'customer')).toMatchObject({ code: 'dicMissing', severity: 'warning' });
    const person = check({ country: 'BE', customer: { ...customer, isPerson: true } });
    expect(person.find((i) => i.field === 'customer' && i.code === 'dicMissing')).toBeUndefined();
  });
});

describe('packInvoiceTitle', () => {
  it('prints the title the law prescribes for a registered seller', () => {
    expect(packInvoiceTitle('AU', 'en', true)).toBe('Tax invoice');
    expect(packInvoiceTitle('SG', 'en', true)).toBe('Tax Invoice');
  });
  it('prints a plain invoice where there is no tax invoice or the seller is not registered', () => {
    expect(packInvoiceTitle('US', 'en', true)).toBe('Invoice');
    expect(packInvoiceTitle('AU', 'en', false)).toBe('Invoice');
  });
  it('keeps the default where no title is prescribed and for CZ / SK', () => {
    expect(packInvoiceTitle('GB', 'en', true)).toBeNull();
    expect(packInvoiceTitle('NZ', 'en', true)).toBeNull();
    expect(packInvoiceTitle('CZ', 'en', true)).toBeNull();
    expect(packInvoiceTitle('SK', 'sk', true)).toBeNull();
  });
});
