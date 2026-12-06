import { describe, expect, it } from 'vitest';
import { checkPackInvoiceRequirements, type PackInvoiceInput } from '../pack-invoice-requirements.js';
import { packInvoiceTitle } from '../country-profile.js';

// Fictitious parties.
const supplier = {
  legalName: 'Thornbury Design Ltd',
  ico: '01234567',
  dic: 'GB123456789',
  address: { street: '1 Example Lane', city: 'Leeds', postalCode: 'LS1 1AA', countryCode: 'GB' },
};
const customer = {
  legalName: 'Kestrel Studio Ltd',
  address: { street: '9 Sample Road', city: 'York', postalCode: 'YO1 1AA', countryCode: 'GB' },
};
const base: PackInvoiceInput = {
  country: 'GB',
  supplier,
  customer,
  taxRegistered: true,
  taxDocument: true,
  totalWithTax: 1200,
  currency: 'GBP',
  lines: [{ description: 'Logo design', quantity: 1 }],
};
const codes = (input: Partial<PackInvoiceInput>) =>
  (checkPackInvoiceRequirements({ ...base, ...input }) ?? []).map((i) => `${i.field}:${i.code}`);

describe('checkPackInvoiceRequirements', () => {
  it('leaves CZ and SK to the ZDPH check', () => {
    expect(checkPackInvoiceRequirements({ ...base, country: 'CZ' })).toBeNull();
    expect(checkPackInvoiceRequirements({ ...base, country: 'sk' })).toBeNull();
    expect(checkPackInvoiceRequirements({ ...base, country: 'XX' })).toBeNull();
  });

  it('passes a complete GB VAT invoice', () => {
    expect(checkPackInvoiceRequirements(base)).toEqual([]);
  });

  it('GB: VAT number and customer details only for a VAT-registered supplier', () => {
    expect(codes({ supplier: { ...supplier, dic: '' } })).toEqual(['supplier:dicMissing']);
    expect(codes({ supplier: { ...supplier, dic: '' }, taxRegistered: false })).toEqual([]);
    expect(codes({ supplier: { ...supplier, dic: '' }, taxDocument: false })).toEqual([]);
    expect(codes({ customer: undefined })).toEqual(['customer:customerMissing']);
    expect(codes({ customer: undefined, taxRegistered: false })).toEqual([]);
    expect(codes({ customer: { ...customer, address: { ...customer.address, city: '' } } })).toEqual(['customer:addressIncomplete']);
  });

  it('GB: the issue cites the pack rule; a missing company number is a warning', () => {
    const [issue] = checkPackInvoiceRequirements({ ...base, supplier: { ...supplier, dic: '' } })!;
    expect(issue).toEqual({ rule: 'VAT Notice 700 §16.3', field: 'supplier', code: 'dicMissing', severity: 'error' });
    const [company] = checkPackInvoiceRequirements({ ...base, supplier: { ...supplier, ico: '' } })!;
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
    expect(codes({ ...au, customer: undefined, totalWithTax: 999.99 })).toEqual([]);
    expect(codes({ ...au, customer: undefined, totalWithTax: 1000 })).toEqual(['customer:customerMissing']);
    // Another currency cannot be compared with the threshold: full rules.
    expect(codes({ ...au, customer: undefined, totalWithTax: 10, currency: 'EUR' })).toEqual(['customer:customerMissing']);
    // ABN on every tax invoice.
    expect(codes({ ...au, supplier: { ...au.supplier, ico: '' } })).toEqual(['supplier:companyIdMissing']);
  });

  it('NZ and SG: buyer name and address above 1,000', () => {
    const nz = { country: 'NZ', currency: 'NZD', supplier: { ...supplier, dic: '123-456-789' } };
    expect(codes({ ...nz, customer: undefined, totalWithTax: 1000 })).toEqual([]);
    expect(codes({ ...nz, customer: undefined, totalWithTax: 1000.01 })).toEqual(['customer:customerMissing']);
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
    const issues = checkPackInvoiceRequirements({ ...base, country: 'HK', supplier: { ...supplier, legalName: '' } })!;
    expect(issues).toEqual([{ field: 'supplier', code: 'nameMissing', severity: 'warning' }]);
  });

  it('a plain B2B buyer without a VAT number is a warning', () => {
    const issues = checkPackInvoiceRequirements({ ...base, country: 'BE', supplier: { ...supplier, dic: 'BE0123456789' } })!;
    expect(issues.find((i) => i.field === 'customer')).toMatchObject({ code: 'customerTaxIdMissing', severity: 'warning' });
    const person = checkPackInvoiceRequirements({ ...base, country: 'BE', customer: { ...customer, isPerson: true } })!;
    expect(person.find((i) => i.code === 'customerTaxIdMissing')).toBeUndefined();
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
