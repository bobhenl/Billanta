import { describe, expect, it } from 'vitest';
import { checkInvoiceRequirements, type InvoiceRequirementsInput } from '../invoice-requirements.js';

// Fictitious parties.
const deSupplier = {
  legalName: 'Musterbau GmbH',
  dic: 'DE123456789',
  address: { street: 'Musterstraße 1', city: 'Berlin', postalCode: '10115', countryCode: 'DE' },
};
const deCustomer = {
  legalName: 'Beispiel AG',
  dic: 'DE987654321',
  isPerson: false,
  address: { street: 'Beispielweg 2', city: 'München', postalCode: '80331', countryCode: 'DE' },
};
const atSupplier = { legalName: 'Muster OG', dic: 'ATU12345678', address: { street: 'Ring 1', city: 'Wien', postalCode: '1010', countryCode: 'AT' } };
const atCustomer = { legalName: 'Kunde GmbH', isPerson: false, address: { street: 'Gasse 3', city: 'Graz', postalCode: '8010', countryCode: 'AT' } };
const frCustomer = { legalName: 'Exemple SARL', isPerson: false, address: { street: 'Rue 4', city: 'Lyon', postalCode: '69001', countryCode: 'FR' } };

const de = (o: Partial<InvoiceRequirementsInput> = {}): InvoiceRequirementsInput => ({
  country: 'DE',
  supplier: deSupplier,
  customer: deCustomer,
  vatStatus: 'payer',
  taxDocument: true,
  lines: [{ description: 'Beratung', quantity: 2 }],
  total: { amount: 1190, currency: 'EUR' },
  ...o,
});
const issues = (o: InvoiceRequirementsInput) => checkInvoiceRequirements(o).map((i) => `${i.field}:${i.code}:${i.severity}:${i.rule ?? ''}`);
const codes = (o: InvoiceRequirementsInput) => checkInvoiceRequirements(o).map((i) => `${i.field}:${i.code}`);

describe('checkInvoiceRequirements for a country pack', () => {
  it('passes a complete German invoice', () => {
    expect(checkInvoiceRequirements(de())).toEqual([]);
  });

  it('DE: Steuernummer or USt-IdNr. (§ 14 Abs. 4 Nr. 2 UStG)', () => {
    const noIds = { ...deSupplier, dic: undefined };
    expect(issues(de({ supplier: noIds }))).toEqual(['supplier:vatIdOrTaxNumberMissing:error:§ 14 Abs. 4 Nr. 2 UStG']);
    expect(checkInvoiceRequirements(de({ supplier: noIds, supplierTaxIds: { tax: '21/815/08150' } }))).toEqual([]);
  });

  it('DE: a Kleinbetragsrechnung up to EUR 250 needs no buyer or tax number (§ 33 UStDV)', () => {
    const small = de({ supplier: { ...deSupplier, dic: undefined }, customer: undefined, total: { amount: 250, currency: 'EUR' } });
    expect(codes(small)).toEqual(['customer:customerMissing']);
    expect(checkInvoiceRequirements(small)[0]!.severity).toBe('warning');
    expect(codes({ ...small, total: { amount: 250.01, currency: 'EUR' } })).toEqual(['customer:customerMissing', 'supplier:vatIdOrTaxNumberMissing']);
    // Another currency cannot prove the amount is small.
    expect(codes({ ...small, total: { amount: 100, currency: 'USD' } })).toContain('supplier:vatIdOrTaxNumberMissing');
  });

  it('DE: an intra-EU buyer must have a VAT number (§ 14a UStG)', () => {
    expect(issues(de({ customer: frCustomer }))).toEqual(['customer:dicMissingReverse:error:§ 14a Abs. 1 and 3 UStG']);
    expect(checkInvoiceRequirements(de({ customer: { ...frCustomer, dic: 'FR12345678901' } }))).toEqual([]);
  });

  it('DE: buyer name and address above the threshold', () => {
    expect(codes(de({ customer: { ...deCustomer, legalName: '', address: { ...deCustomer.address, street: '' } } }))).toEqual([
      'customer:nameMissing',
      'customer:addressIncomplete',
    ]);
  });

  it('DE: lines need a description; zero quantity is a warning', () => {
    expect(issues(de({ lines: [{ description: '', quantity: 0 }] }))).toEqual([
      'lines:lineNameMissing:error:§ 14 Abs. 4 Nr. 5 UStG',
      'lines:zeroQuantity:warning:§ 14 Abs. 4 Nr. 5 UStG',
    ]);
    expect(codes(de({ lines: [] }))).toEqual(['lines:noLines']);
  });

  it('a Kleinunternehmer gets only the practical checks, without a rule', () => {
    const input = de({ vatStatus: 'non_payer', supplier: { ...deSupplier, dic: undefined }, customer: undefined });
    expect(issues(input)).toEqual(['customer:customerMissing:warning:']);
  });

  it('a pro forma is not a tax invoice', () => {
    expect(codes(de({ taxDocument: false, supplier: { ...deSupplier, dic: undefined } }))).toEqual([]);
  });

  it('AT: the buyer UID only above EUR 10,000 (§ 11 Abs. 1 Z 3 lit. b UStG)', () => {
    const at = (amount: number) =>
      issues({ country: 'AT', supplier: atSupplier, customer: atCustomer, vatStatus: 'payer', taxDocument: true, lines: [{ description: 'Leistung', quantity: 1 }], total: { amount, currency: 'EUR' } });
    expect(at(10_000)).toEqual([]);
    expect(at(10_000.01)).toEqual(['customer:dicMissing:warning:§ 11 Abs. 1 Z 3 lit. b UStG']);
  });

  it('AT: an intra-EU buyer needs its UID at any amount (§ 11 Abs. 1a UStG)', () => {
    expect(
      issues({ country: 'AT', supplier: atSupplier, customer: frCustomer, vatStatus: 'payer', taxDocument: true, lines: [{ description: 'Leistung', quantity: 1 }], total: { amount: 50, currency: 'EUR' } }),
    ).toEqual(['customer:dicMissingReverse:error:§ 11 Abs. 1a UStG']);
  });

  it('CH: the MWST number on every invoice above CHF 400', () => {
    const ch = {
      country: 'CH',
      supplier: { legalName: 'Muster AG', address: { street: 'Bahnhofstrasse 1', city: 'Zürich', postalCode: '8001', countryCode: 'CH' } },
      customer: { legalName: 'Kunde GmbH', isPerson: false, address: { street: 'Gasse 1', city: 'Bern', postalCode: '3000', countryCode: 'CH' } },
      vatStatus: 'payer' as const,
      taxDocument: true,
      lines: [{ description: 'Beratung', quantity: 1 }],
      total: { amount: 500, currency: 'CHF' },
    };
    expect(issues(ch)).toEqual(['supplier:dicMissing:error:Art. 26 Abs. 2 lit. a MWSTG']);
  });

  it('an identified person invoicing an EU business gets the cross-border rules only', () => {
    const input = de({ vatStatus: 'identified', customer: frCustomer, supplier: { ...deSupplier, dic: undefined } });
    expect(codes(input)).toEqual(['supplier:vatIdOrTaxNumberMissing', 'customer:dicMissingReverse']);
    expect(codes({ ...input, customer: deCustomer })).toEqual([]);
  });

  it('keeps the Czech rules when the tax country is CZ, even with a German address', () => {
    const input = de({ country: 'CZ', supplier: { ...deSupplier, dic: undefined } });
    expect(checkInvoiceRequirements(input).every((i) => !i.rule?.includes('UStG'))).toBe(true);
  });
});
