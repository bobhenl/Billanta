import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { describe, expect, it } from 'vitest';
import type { IsdocInvoiceInput } from '../isdoc-generator.js';
import {
  generateXRechnungXml,
  isValidLeitwegId,
  validateXRechnung,
  XRECHNUNG_CUSTOMIZATION_ID,
  XRECHNUNG_SMALL_BUSINESS_REASON
} from '../xrechnung.js';

/** Fictitious German parties. */
function invoice(overrides: Partial<IsdocInvoiceInput> = {}): IsdocInvoiceInput {
  return {
    invoiceNumber: 'RE-2027-0042',
    issueDate: '2027-03-10',
    dueDate: '2027-03-24',
    taxableSupplyDate: '2027-03-05',
    currency: 'EUR',
    supplier: {
      legalName: 'Muster Webdesign GmbH',
      ico: 'HRB 99999',
      dic: 'DE999999999',
      isVatPayer: true,
      address: { street: 'Beispielweg', houseNumber: '7', city: 'Leipzig', postalCode: '04109', countryCode: 'DE' },
      email: 'rechnung@muster-webdesign.example',
      phone: '+49 341 0000000',
      contactName: 'Erika Beispiel'
    },
    customer: {
      legalName: 'Fiktiv Handels AG',
      dic: 'DE888888888',
      isVatPayer: true,
      address: { street: 'Testallee 3', city: 'Köln', postalCode: '50667', countryCode: 'DE' },
      email: 'einkauf@fiktiv.example'
    },
    lineItems: [
      { description: 'Website-Relaunch', quantity: 10, unit: 'hod', unitPriceWithoutVat: 95, vatRate: 'base', vatRatePercent: 19 },
      { description: 'Fachbuch', quantity: 1, unit: 'ks', unitPriceWithoutVat: 40, vatRate: 'reduced', vatRatePercent: 7 }
    ],
    totals: { totalWithoutVat: 990, totalVat: 183.3, totalWithVat: 1173.3, vatRecapitulation: [] },
    bankAccount: { iban: 'DE02 1203 0000 0000 2020 51', bic: 'BYLADEM1001' },
    ...overrides
  };
}

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', parseTagValue: false });
const parse = (xml: string) => parser.parse(xml).Invoice ?? parser.parse(xml).CreditNote;

describe('isValidLeitwegId', () => {
  it('accepts IDs whose MOD 97-10 check digits match and rejects the rest', () => {
    expect(isValidLeitwegId('04011000-1234512345-06')).toBe(true);
    expect(isValidLeitwegId('991-33333TEST-33')).toBe(true);
    expect(isValidLeitwegId('04011000-12345abcxyz-86')).toBe(true);
    expect(isValidLeitwegId('04011000-1234512345-07')).toBe(false);
    expect(isValidLeitwegId('991-01234-44')).toBe(false);
    expect(isValidLeitwegId('1-33')).toBe(false);
    expect(isValidLeitwegId('')).toBe(false);
  });
});

describe('generateXRechnungXml', () => {
  it('writes an XRechnung 3.0 invoice with the German mandatory parts', () => {
    const xml = generateXRechnungXml(invoice());
    expect(XMLValidator.validate(xml)).toBe(true);
    const doc = parse(xml);
    expect(doc['cbc:CustomizationID']).toBe(XRECHNUNG_CUSTOMIZATION_ID);
    // BR-DE-15 without a Leitweg-ID or order: the invoice number.
    expect(doc['cbc:BuyerReference']).toBe('RE-2027-0042');
    // BT-72 Leistungsdatum, not BT-7.
    expect(doc['cac:Delivery']['cbc:ActualDeliveryDate']).toBe('2027-03-05');
    expect(doc['cbc:TaxPointDate']).toBeUndefined();
    const seller = doc['cac:AccountingSupplierParty']['cac:Party'];
    expect(seller['cbc:EndpointID']['@schemeID']).toBe('9930');
    expect(seller['cac:Contact']).toEqual({
      'cbc:Name': 'Erika Beispiel',
      'cbc:Telephone': '+49 341 0000000',
      'cbc:ElectronicMail': 'rechnung@muster-webdesign.example'
    });
    expect(seller['cac:PostalAddress']['cbc:StreetName']).toBe('Beispielweg 7');
    const totals = doc['cac:LegalMonetaryTotal'];
    expect(totals['cbc:TaxExclusiveAmount']['#text']).toBe('990.00');
    expect(totals['cbc:PayableAmount']['#text']).toBe('1173.30');
    expect(doc['cac:PaymentMeans']['cbc:PaymentMeansCode']).toBe('58');
    expect(doc['cac:PaymentMeans']['cbc:PaymentID']).toBe('RE-2027-0042');
    expect(doc['cac:PaymentMeans']['cac:PayeeFinancialAccount']['cbc:ID']).toBe('DE02120300000000202051');
  });

  it('routes a public buyer by its Leitweg-ID', () => {
    const doc = parse(generateXRechnungXml(invoice({ orderNumber: 'B-77' }), { leitwegId: '991-33333test-33' }));
    expect(doc['cbc:BuyerReference']).toBe('991-33333TEST-33');
    expect(doc['cac:AccountingCustomerParty']['cac:Party']['cbc:EndpointID']).toEqual({ '#text': '991-33333TEST-33', '@schemeID': '0204' });
    const b2b = parse(generateXRechnungXml(invoice({ orderNumber: 'B-77' })));
    expect(b2b['cbc:BuyerReference']).toBe('B-77');
  });

  it('bills a Kleinunternehmer under category E with the § 19 note and the Steuernummer', () => {
    const base = invoice();
    const xml = generateXRechnungXml(
      invoice({
        supplier: { ...base.supplier, dic: undefined, isVatPayer: false },
        lineItems: [{ description: 'Beratung', quantity: 2, unitPriceWithoutVat: 80, vatRate: 'zero', vatRatePercent: 0 }],
        totals: { totalWithoutVat: 160, totalVat: 0, totalWithVat: 160, vatRecapitulation: [] }
      }),
      { sellerTaxNumber: '231/123/45678' }
    );
    const doc = parse(xml);
    const category = doc['cac:TaxTotal']['cac:TaxSubtotal']['cac:TaxCategory'];
    expect(category['cbc:ID']).toBe('E');
    expect(category['cbc:Percent']).toBe('0');
    expect(category['cbc:TaxExemptionReason']).toBe(XRECHNUNG_SMALL_BUSINESS_REASON);
    const seller = doc['cac:AccountingSupplierParty']['cac:Party'];
    expect(seller['cac:PartyTaxScheme']).toEqual({ 'cbc:CompanyID': '231/123/45678', 'cac:TaxScheme': { 'cbc:ID': 'FC' } });
    // Without a VAT number the seller is reached by e-mail.
    expect(seller['cbc:EndpointID']).toEqual({ '#text': 'rechnung@muster-webdesign.example', '@schemeID': 'EM' });
  });

  it('marks reverse charge as AE and sends a card payment as ZZZ', () => {
    const doc = parse(generateXRechnungXml(invoice(), { reverseCharge: true, paymentMethod: 'card' }));
    const subtotal = doc['cac:TaxTotal']['cac:TaxSubtotal'];
    expect(subtotal['cac:TaxCategory']['cbc:ID']).toBe('AE');
    expect(subtotal['cac:TaxCategory']['cbc:Percent']).toBe('0');
    expect(doc['cac:PaymentMeans']['cbc:PaymentMeansCode']).toBe('ZZZ');
    expect(doc['cac:PaymentMeans']['cac:PayeeFinancialAccount']).toBeUndefined();
  });

  it('writes a credit note as 381 with the corrected invoice', () => {
    const xml = generateXRechnungXml(
      invoice({
        lineItems: [{ description: 'Gutschrift', quantity: 1, unitPriceWithoutVat: -100, vatRate: 'base', vatRatePercent: 19 }],
        totals: { totalWithoutVat: -100, totalVat: -19, totalWithVat: -119, vatRecapitulation: [] }
      }),
      { documentType: 'credit_note', precedingInvoice: { number: 'RE-2027-0041', issueDate: '2027-03-01' } }
    );
    const doc = parser.parse(xml).CreditNote;
    expect(doc['cbc:CreditNoteTypeCode']).toBe('381');
    expect(doc['cac:BillingReference']['cac:InvoiceDocumentReference']['cbc:ID']).toBe('RE-2027-0041');
    expect(doc['cac:LegalMonetaryTotal']['cbc:PayableAmount']['#text']).toBe('119.00');
    expect(doc['cac:CreditNoteLine']['cbc:CreditedQuantity']['#text']).toBe('1');
  });
});

describe('validateXRechnung', () => {
  const rules = (input: IsdocInvoiceInput, options = {}) =>
    validateXRechnung(input, options)
      .filter((i) => i.severity === 'error')
      .map((i) => i.rule);

  it('passes a complete invoice', () => {
    expect(validateXRechnung(invoice())).toEqual([]);
  });

  it('asks for the seller contact, addresses and account the German rules require', () => {
    const base = invoice();
    expect(rules(invoice({ supplier: { ...base.supplier, phone: undefined } }))).toEqual(['BR-DE-6']);
    expect(rules(invoice({ supplier: { ...base.supplier, email: undefined } }))).toEqual(['BR-DE-7']);
    expect(rules(invoice({ customer: { ...base.customer, address: { ...base.customer.address, postalCode: '' } } }))).toEqual(['BR-DE-9']);
    expect(rules(invoice({ supplier: { ...base.supplier, address: { ...base.supplier.address, city: '' } } }))).toEqual(['BR-DE-3']);
    expect(rules(invoice({ bankAccount: undefined }))).toEqual(['BR-DE-23']);
  });

  it('needs a USt-IdNr. or Steuernummer from the seller', () => {
    const base = invoice();
    const small = invoice({
      supplier: { ...base.supplier, dic: undefined, isVatPayer: false },
      lineItems: [{ description: 'Beratung', quantity: 1, unitPriceWithoutVat: 80, vatRate: 'zero', vatRatePercent: 0 }]
    });
    expect(rules(small)).toEqual(['BR-DE-16']);
    expect(rules(small, { sellerTaxNumber: '231/123/45678' })).toEqual([]);
  });

  it('rejects a Leitweg-ID with wrong check digits', () => {
    expect(rules(invoice(), { leitwegId: '991-33333TEST-34' })).toEqual(['BR-DE-15']);
    expect(rules(invoice(), { leitwegId: '991-33333TEST-33' })).toEqual([]);
  });
});
