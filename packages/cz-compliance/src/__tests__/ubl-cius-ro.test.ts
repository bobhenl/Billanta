import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { describe, expect, it } from 'vitest';
import { EInvoiceRefusal } from '../einvoice-refusal.js';
import type { IsdocInvoiceInput } from '../isdoc-generator.js';
import { checkCiusRo, CIUS_RO_CUSTOMIZATION_ID, generateCiusRoXml, RO_ANONYMOUS_BUYER_ID, romanianPostalArea } from '../ubl-cius-ro.js';
import { generateUblInvoiceXml, PEPPOL_CUSTOMIZATION_ID } from '../ubl-generator.js';

// Fictitious parties; the CUIs are made up.
function invoice(overrides: Partial<IsdocInvoiceInput> = {}): IsdocInvoiceInput {
  return {
    invoiceNumber: 'FCT-2027-0042',
    issueDate: '2027-03-01',
    dueDate: '2027-03-31',
    taxableSupplyDate: '2027-03-01',
    currency: 'RON',
    localCurrency: 'RON',
    supplier: {
      legalName: 'Exemplu Software SRL',
      ico: '11223344',
      dic: 'RO11223344',
      isVatPayer: true,
      address: { street: 'Strada Fictivă 10', city: 'Cluj-Napoca', postalCode: '400001', countryCode: 'RO' },
    },
    customer: {
      legalName: 'Client Inventat SA',
      ico: '55667788',
      dic: 'RO55667788',
      isVatPayer: true,
      address: { street: 'Bulevardul Imaginar 5', city: 'București', postalCode: '030167', countryCode: 'RO' },
    },
    lineItems: [{ description: 'Servicii de consultanță', quantity: 4, unit: 'h', unitPriceWithoutVat: 250, vatRate: 'base', vatRatePercent: 21 }],
    totals: { totalWithoutVat: 1000, totalVat: 210, totalWithVat: 1210, vatRecapitulation: [] },
    bankAccount: { iban: 'RO49 AAAA 1B31 0075 9384 0000' },
    ...overrides,
  };
}

const parser = new XMLParser({ ignoreAttributes: false, removeNSPrefix: true, parseTagValue: false, isArray: (n) => n === 'TaxTotal' || n === 'PartyTaxScheme' });

function parse(xml: string) {
  expect(XMLValidator.validate(xml)).toBe(true);
  const doc = parser.parse(xml);
  return doc.Invoice ?? doc.CreditNote;
}

describe('romanianPostalArea', () => {
  it('maps the postal prefix to the ISO 3166-2:RO county', () => {
    expect(romanianPostalArea('400001')).toEqual({ county: 'RO-CJ' });
    expect(romanianPostalArea('700259')).toEqual({ county: 'RO-IS' });
    expect(romanianPostalArea('077190')).toEqual({ county: 'RO-IF' });
    expect(romanianPostalArea('900178')).toEqual({ county: 'RO-CT' });
  });

  it('maps 01–06 to the Bucharest sectors', () => {
    expect(romanianPostalArea('010011')).toEqual({ county: 'RO-B', sector: 1 });
    expect(romanianPostalArea('030167')).toEqual({ county: 'RO-B', sector: 3 });
    expect(romanianPostalArea('061344')).toEqual({ county: 'RO-B', sector: 6 });
  });

  it('knows nothing of unused prefixes and malformed codes', () => {
    expect(romanianPostalArea('150000')).toBeUndefined();
    expect(romanianPostalArea('4000')).toBeUndefined();
    expect(romanianPostalArea(undefined)).toBeUndefined();
  });
});

describe('generateCiusRoXml', () => {
  it('declares CIUS-RO 1.0.1 and no Peppol process', () => {
    const doc = parse(generateCiusRoXml(invoice()));
    expect(doc.CustomizationID).toBe(CIUS_RO_CUSTOMIZATION_ID);
    expect(doc.ProfileID).toBeUndefined();
    expect(doc.InvoiceTypeCode).toBe('380');
  });

  it('writes the county and the Bucharest sector (BR-RO-100, BR-RO-110)', () => {
    const doc = parse(generateCiusRoXml(invoice()));
    const seller = doc.AccountingSupplierParty.Party.PostalAddress;
    expect(seller.CountrySubentity).toBe('RO-CJ');
    expect(seller.CityName).toBe('Cluj-Napoca');
    const buyer = doc.AccountingCustomerParty.Party.PostalAddress;
    expect(buyer.CountrySubentity).toBe('RO-B');
    expect(buyer.CityName).toBe('SECTOR3');
  });

  it('leaves a foreign address without a subdivision', () => {
    const doc = parse(
      generateCiusRoXml(
        invoice({
          customer: { legalName: 'Beispiel GmbH', dic: 'DE123456789', address: { street: 'Musterweg 1', city: 'Berlin', postalCode: '10115', countryCode: 'DE' } },
        })
      )
    );
    expect(doc.AccountingCustomerParty.Party.PostalAddress.CountrySubentity).toBeUndefined();
  });

  it('adds the VAT total in RON for another currency (BR-RO-030)', () => {
    const doc = parse(generateCiusRoXml(invoice({ currency: 'EUR', exchangeRate: 5.0912 })));
    expect(doc.DocumentCurrencyCode).toBe('EUR');
    expect(doc.TaxCurrencyCode).toBe('RON');
    expect(doc.TaxTotal).toHaveLength(2);
    expect(doc.TaxTotal[0].TaxAmount).toEqual({ '#text': '210.00', '@_currencyID': 'EUR' });
    // 210 EUR × 5.0912 = 1069.152 → 1069.15 RON.
    expect(doc.TaxTotal[1].TaxAmount).toEqual({ '#text': '1069.15', '@_currencyID': 'RON' });
    expect(doc.TaxTotal[1].TaxSubtotal).toBeUndefined();
  });

  it('keeps one TaxTotal for an invoice in lei', () => {
    const doc = parse(generateCiusRoXml(invoice()));
    expect(doc.TaxCurrencyCode).toBeUndefined();
    expect(doc.TaxTotal).toHaveLength(1);
  });

  it('refuses another currency without a rate to lei', () => {
    expect(() => generateCiusRoXml(invoice({ currency: 'EUR' }))).toThrow(EInvoiceRefusal);
    expect(checkCiusRo(invoice({ currency: 'EUR' }))).toContainEqual({ rule: 'BR-RO-030', code: 'ro_exchange_rate_missing' });
  });

  it('gives a seller outside VAT its CUI as tax registration id (BR-RO-065) and no VAT number', () => {
    const seller = { ...invoice().supplier, isVatPayer: false, dic: undefined };
    const doc = parse(
      generateCiusRoXml(invoice({ supplier: seller, lineItems: [{ ...invoice().lineItems[0]!, vatRatePercent: 0, vatRate: 'zero' }] }))
    );
    const schemes = doc.AccountingSupplierParty.Party.PartyTaxScheme;
    expect(schemes).toEqual([{ CompanyID: '11223344', TaxScheme: { ID: 'TAX' } }]);
    expect(doc.AccountingSupplierParty.Party.PartyLegalEntity.CompanyID).toBe('11223344');
  });

  it('writes the VAT number of a VAT payer and no tax registration id', () => {
    const schemes = parse(generateCiusRoXml(invoice())).AccountingSupplierParty.Party.PartyTaxScheme;
    expect(schemes).toEqual([{ CompanyID: 'RO11223344', TaxScheme: { ID: 'VAT' } }]);
  });

  it('identifies a private buyer without a CNP by thirteen zeros (BR-RO-120)', () => {
    const person = { legalName: 'Ion Popescu', address: { street: 'Strada Lungă 1', city: 'Iași', postalCode: '700259', countryCode: 'RO' } };
    expect(checkCiusRo(invoice({ customer: person }))).toContainEqual({ rule: 'BR-RO-120', code: 'ro_customer_id_missing' });
    const doc = parse(generateCiusRoXml(invoice({ customer: person }), { customerIsPerson: true }));
    expect(doc.AccountingCustomerParty.Party.PartyLegalEntity.CompanyID).toBe(RO_ANONYMOUS_BUYER_ID);
  });

  it('cuts the item name at 100 characters and keeps the text as description (BR-RO-L100)', () => {
    const long = 'Analiză '.repeat(20).trim();
    const doc = parse(generateCiusRoXml(invoice({ lineItems: [{ ...invoice().lineItems[0]!, description: long }] })));
    const item = doc.InvoiceLine.Item;
    expect(item.Name).toHaveLength(100);
    expect(item.Description).toBe(long);
  });

  it('writes a credit note (381) that points at the invoice', () => {
    const doc = parse(
      generateCiusRoXml(invoice({ lineItems: [{ ...invoice().lineItems[0]!, quantity: -1 }] }), {
        documentType: 'credit_note',
        precedingInvoice: { number: 'FCT-2027-0041', issueDate: '2027-02-01' },
      })
    );
    expect(doc.CreditNoteTypeCode).toBe('381');
    expect(doc.BillingReference.InvoiceDocumentReference.ID).toBe('FCT-2027-0041');
  });

  it('lists the BR-RO problems of the data', () => {
    const bad = invoice({
      invoiceNumber: 'FARA-NUMAR',
      supplier: { ...invoice().supplier, address: { street: '', city: 'Cluj-Napoca', postalCode: '999999', countryCode: 'RO' } },
      customer: { ...invoice().customer, ico: undefined, dic: undefined, address: { ...invoice().customer.address, city: '' } },
      note: 'x'.repeat(301),
    });
    expect(checkCiusRo(bad).map((i) => i.rule)).toEqual(['BR-RO-010', 'BR-RO-080', 'BR-RO-110', 'BR-RO-090', 'BR-RO-120', 'BR-RO-L300']);
  });

  it('wants the VAT number of a VAT payer (BR-S-02) and of a reverse-charge buyer (BR-AE-02)', () => {
    expect(checkCiusRo(invoice({ supplier: { ...invoice().supplier, dic: undefined } }))).toContainEqual({ rule: 'BR-S-02', code: 'ro_supplier_vat_missing' });
    expect(checkCiusRo(invoice({ customer: { ...invoice().customer, dic: undefined } }), { reverseCharge: true })).toContainEqual({
      rule: 'BR-AE-02',
      code: 'ro_customer_vat_missing',
    });
  });

  it('wants some seller identifier (BR-RO-065) and caps the street at 150 (BR-RO-L150)', () => {
    expect(checkCiusRo(invoice({ supplier: { ...invoice().supplier, ico: undefined, dic: undefined } }))).toEqual([
      { rule: 'BR-RO-065', code: 'ro_supplier_tax_id_missing' },
    ]);
    const long = invoice({ supplier: { ...invoice().supplier, address: { ...invoice().supplier.address, street: 'S'.repeat(151) } } });
    expect(checkCiusRo(long)).toEqual([{ rule: 'BR-RO-L150', code: 'ro_supplier_street_too_long' }]);
  });

  it('leaves out the Czech variable symbol', () => {
    expect(generateCiusRoXml(invoice({ variableSymbol: '987654321' }))).not.toContain('987654321');
  });
});

describe('generateUblInvoiceXml defaults stay Peppol', () => {
  it('still writes the Peppol ids and no subdivision without options', () => {
    const doc = parse(generateUblInvoiceXml(invoice()));
    expect(doc.CustomizationID).toBe(PEPPOL_CUSTOMIZATION_ID);
    expect(doc.ProfileID).toBeDefined();
    expect(doc.AccountingSupplierParty.Party.PostalAddress.CountrySubentity).toBeUndefined();
    expect(doc.TaxTotal).toHaveLength(1);
  });
});
