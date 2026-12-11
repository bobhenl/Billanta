import { describe, expect, it } from 'vitest';
import { isValidFiReference } from '../countries/fi/ids.js';
import {
  code128cCheckValue,
  fiInvoiceReference,
  fiReferenceFromInvoiceNumber,
  fiRfReference,
  fiVirtualBarcode,
  formatFiReference,
} from '../countries/fi/payments.js';

// Test vectors from Finanssiala, "Bank Bar Code Guide" v5.3, chapter 13:
// account, amount, reference, due date, the Code 128 C digit pairs after the
// start code, and the Code 128 check value.
// https://www.finanssiala.fi/wp-content/uploads/2021/03/Bank_bar_code_guide.pdf
const pairs = (s: string) => s.replace(/\s+/g, '');

const V4 = [
  { iban: 'FI79 4405 2020 0360 82', amount: 4883.15, ref: '86851 62596 19897', due: '2010-06-12', code: '47 94 40 52 02 00 36 08 20 04 88 31 50 00 00 00 08 68 51 62 59 61 98 97 10 06 12', check: 40 },
  { iban: 'FI58 1017 1000 0001 22', amount: 482.99, ref: '55958 22432 94671', due: '2012-01-31', code: '45 81 01 71 00 00 00 12 20 00 48 29 90 00 00 00 05 59 58 22 43 29 46 71 12 01 31', check: 55 },
  { iban: 'FI02 5000 4640 0013 02', amount: 693.8, ref: '69 87567 20834 35364', due: '2011-07-24', code: '40 25 00 04 64 00 01 30 20 00 69 38 00 00 00 06 98 75 67 20 83 43 53 64 11 07 24', check: 14 },
  { iban: 'FI15 6601 0001 5306 41', amount: 7444.54, ref: '7 75847 47906 47489', due: '2019-12-19', code: '41 56 60 10 00 15 30 64 10 07 44 45 40 00 00 00 77 58 47 47 90 64 74 89 19 12 19', check: 63 },
  { iban: 'FI16 8000 1400 0502 67', amount: 935.85, ref: '78 77767 96566 28687', due: null, code: '41 68 00 01 40 00 50 26 70 00 93 58 50 00 00 07 87 77 67 96 56 62 86 87 00 00 00', check: 30 },
  { iban: 'FI73 3131 3001 0000 58', amount: 0, ref: '8 68624', due: '2013-08-09', code: '47 33 13 13 00 10 00 05 80 00 00 00 00 00 00 00 00 00 00 00 00 86 86 24 13 08 09', check: 68 },
  { iban: 'FI83 3301 0001 1007 75', amount: 150000.2, ref: '92125 37425 25398 97737', due: '2016-05-25', code: '48 33 30 10 00 11 00 77 51 50 00 02 00 00 92 12 53 74 25 25 39 89 77 37 16 05 25', check: 45 },
  { iban: 'FI39 3636 3002 0924 92', amount: 1.03, ref: '5907 38390', due: '2023-03-11', code: '43 93 63 63 00 20 92 49 20 00 00 10 30 00 00 00 00 00 00 05 90 73 83 90 23 03 11', check: 9 },
  { iban: 'FI92 3939 0001 0033 91', amount: 0.02, ref: '13 57914', due: '2099-12-24', code: '49 23 93 90 00 10 03 39 10 00 00 00 20 00 00 00 00 00 00 00 01 35 79 14 99 12 24', check: 30 },
];

// Example 3 prints check value [59], but its own digit pairs give 34 (every
// other vector agrees with the formula), so only its digits are compared.
const V5: Array<{ iban: string; amount: number; ref: string; due: string | null; code: string; check: number | null }> = [
  { iban: 'FI79 4405 2020 0360 82', amount: 4883.15, ref: 'RF09 8685 1625 9619 897', due: '2010-06-12', code: '57 94 40 52 02 00 36 08 20 04 88 31 50 90 00 00 08 68 51 62 59 61 98 97 10 06 12', check: 74 },
  { iban: 'FI58 1017 1000 0001 22', amount: 482.99, ref: 'RF06 5595 8224 3294 671', due: '2010-01-31', code: '55 81 01 71 00 00 00 12 20 00 48 29 90 60 00 00 05 59 58 22 43 29 46 71 10 01 31', check: 31 },
  { iban: 'FI02 5000 4640 0013 02', amount: 693.8, ref: 'RF61 6987 5672 0839', due: '2011-07-24', code: '50 25 00 04 64 00 01 30 20 00 69 38 06 10 00 00 00 00 69 87 56 72 08 39 11 07 24', check: null },
  { iban: 'FI15 6601 0001 5306 41', amount: 7444.54, ref: 'RF84 7758 4747 9064 7489', due: '2019-12-19', code: '51 56 60 10 00 15 30 64 10 07 44 45 48 40 00 00 77 58 47 47 90 64 74 89 19 12 19', check: 16 },
  { iban: 'FI16 8000 1400 0502 67', amount: 935.85, ref: 'RF60 7877 7679 6566 2868 7', due: null, code: '51 68 00 01 40 00 50 26 70 00 93 58 56 00 00 07 87 77 67 96 56 62 86 87 00 00 00', check: 15 },
  { iban: 'FI73 3131 3001 0000 58', amount: 0, ref: 'RF10 8686 24', due: '2013-08-09', code: '57 33 13 13 00 10 00 05 80 00 00 00 01 00 00 00 00 00 00 00 00 86 86 24 13 08 09', check: 91 },
  { iban: 'FI83 3301 0001 1007 75', amount: 150000.2, ref: 'RF71 9212 5374 2525 3989 7737', due: '2016-05-25', code: '58 33 30 10 00 11 00 77 51 50 00 02 07 10 92 12 53 74 25 25 39 89 77 37 16 05 25', check: 80 },
  { iban: 'FI39 3636 3002 0924 92', amount: 1.03, ref: 'RF66 5907 3839 0', due: '2023-03-11', code: '53 93 63 63 00 20 92 49 20 00 00 10 36 60 00 00 00 00 00 05 90 73 83 90 23 03 11', check: 10 },
  { iban: 'FI92 3939 0001 0033 91', amount: 0.02, ref: 'RF95 1357 914', due: '2099-12-24', code: '59 23 93 90 00 10 03 39 10 00 00 00 29 50 00 00 00 00 00 00 01 35 79 14 99 12 24', check: 33 },
];

describe('fiVirtualBarcode – Finanssiala test vectors', () => {
  for (const [version, cases] of [['4', V4], ['5', V5]] as const) {
    cases.forEach((c, i) => {
      it(`version ${version}, example ${i + 1}`, () => {
        const code = fiVirtualBarcode({ iban: c.iban, amount: c.amount, reference: c.ref, dueDate: c.due });
        expect(code).toBe(pairs(c.code));
        expect(code).toHaveLength(54);
        if (c.check !== null) expect(code128cCheckValue(code!)).toBe(c.check);
      });
    });
  }

  it('matches the worked version 5 example of chapter 12', () => {
    expect(fiVirtualBarcode({ iban: 'FI58 1017 1000 0001 22', amount: 482.99, reference: 'RF06 5595 8224 3294 671', dueDate: '2010-01-31' })).toBe(
      '558101710000001220004829906000000559582243294671100131',
    );
  });

  it('zeroes the amount when it does not fit into 6 + 2 digits', () => {
    const code = fiVirtualBarcode({ iban: 'FI79 4405 2020 0360 82', amount: 1_000_000, reference: '86851 62596 19897', dueDate: '2010-06-12' });
    expect(code!.slice(17, 25)).toBe('00000000');
    expect(fiVirtualBarcode({ iban: 'FI79 4405 2020 0360 82', amount: 999_999.99, reference: '86851 62596 19897' })!.slice(17, 25)).toBe('99999999');
  });

  it('has no barcode for a foreign or broken IBAN, a bad reference or a letter RF body', () => {
    const base = { amount: 10, dueDate: '2026-01-31' };
    expect(fiVirtualBarcode({ ...base, iban: 'DE89 3704 0044 0532 0130 00', reference: '86851 62596 19897' })).toBeNull();
    expect(fiVirtualBarcode({ ...base, iban: 'FI79 4405 2020 0360 83', reference: '86851 62596 19897' })).toBeNull();
    expect(fiVirtualBarcode({ ...base, iban: 'FI79 4405 2020 0360 82', reference: '86851 62596 19898' })).toBeNull();
    expect(fiVirtualBarcode({ ...base, iban: 'FI79 4405 2020 0360 82', reference: 'RF18 5390 0754 7034' })).not.toBeNull();
    expect(fiVirtualBarcode({ ...base, iban: 'FI79 4405 2020 0360 82', reference: 'RF45 G72U UR' })).toBeNull();
    expect(fiVirtualBarcode({ ...base, iban: 'FI79 4405 2020 0360 82', reference: '86851 62596 19897', amount: -1 })).toBeNull();
    expect(fiVirtualBarcode({ ...base, iban: 'FI79 4405 2020 0360 82', reference: '86851 62596 19897', dueDate: '2100-01-01' })).toBeNull();
  });
});

describe('Finnish references', () => {
  it('accepts every national reference of the guide', () => {
    for (const c of V4) expect(isValidFiReference(c.ref)).toBe(true);
  });

  it('derives each RF reference of the guide from its national one', () => {
    // Example 3 uses a different RF body (698756720839) than its national reference.
    V4.forEach((c, i) => {
      if (i !== 2) expect(fiRfReference(c.ref)).toBe(V5[i]!.ref.replace(/\s+/g, ''));
    });
    // Guide, chapter 4: "the national reference 9991 is RF04 9991".
    expect(fiRfReference('9991')).toBe('RF049991');
    expect(fiRfReference('9992')).toBeNull();
  });

  it('builds the national reference from the invoice number', () => {
    // 2026000123, weights 7-3-1 from the right: 21 + 6 + 1 + 0 + 0 + 0 + 42 + 6 + 0 + 14 = 90, check 0
    expect(fiReferenceFromInvoiceNumber('2026000123')).toBe('20260001230');
    expect(fiReferenceFromInvoiceNumber('FV-2026/0042')).toBe('202600428');
    expect(fiReferenceFromInvoiceNumber('0000123')).toBe('1232');
    expect(fiReferenceFromInvoiceNumber('A-12')).toBeNull();
    const long = fiReferenceFromInvoiceNumber('99999123456789012345678');
    expect(long).toBe('9123456789012345678' + long!.slice(-1));
    expect(isValidFiReference(long!)).toBe(true);
  });

  it('picks national for domestic EUR and RF otherwise, unless the seller chose', () => {
    const n = '2026000123';
    expect(fiInvoiceReference({ invoiceNumber: n, currency: 'EUR', buyerCountry: 'FI' })).toEqual({ kind: 'national', reference: '20260001230' });
    expect(fiInvoiceReference({ invoiceNumber: n, currency: 'EUR' })!.kind).toBe('national');
    expect(fiInvoiceReference({ invoiceNumber: n, currency: 'EUR', buyerCountry: 'DE' })).toEqual({ kind: 'rf', reference: fiRfReference('20260001230') });
    expect(fiInvoiceReference({ invoiceNumber: n, currency: 'SEK', buyerCountry: 'FI' })!.kind).toBe('rf');
    expect(fiInvoiceReference({ invoiceNumber: n, currency: 'EUR', buyerCountry: 'DE', preference: 'national' })!.kind).toBe('national');
    expect(fiInvoiceReference({ invoiceNumber: n, currency: 'EUR', buyerCountry: 'FI', preference: 'rf' })!.kind).toBe('rf');
    expect(fiInvoiceReference({ invoiceNumber: '7', currency: 'EUR' })).toBeNull();
  });

  it('prints references the way the guide does', () => {
    expect(formatFiReference('69875672083435364')).toBe('69 87567 20834 35364');
    expect(formatFiReference('868624')).toBe('8 68624');
    expect(formatFiReference('RF098685162596198 97')).toBe('RF09 8685 1625 9619 897');
    expect(formatFiReference('rf108686 24')).toBe('RF10 8686 24');
  });
});
