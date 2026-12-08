import { XMLParser } from 'fast-xml-parser';
import { describe, expect, it } from 'vitest';
import { generateCiiXml } from '../cii-generator.js';
import type { IsdocInvoiceInput } from '../isdoc-generator.js';
import { generateUblInvoiceXml, vatAccountingCurrency } from '../ubl-generator.js';
import { generateXRechnungXml } from '../xrechnung.js';

/**
 * VAT Directive art. 230: when the invoice is in another currency, the VAT
 * must also be stated in the currency of the seller's country. The e-invoice
 * carries it as BT-6 (tax currency) and BT-111 (VAT total in that currency).
 * Fictitious Swedish parties, an EUR invoice, home currency SEK.
 */
function invoice(overrides: Partial<IsdocInvoiceInput> = {}): IsdocInvoiceInput {
  return {
    invoiceNumber: 'F-2027-0007',
    issueDate: '2027-04-01',
    dueDate: '2027-04-30',
    taxableSupplyDate: '2027-03-31',
    currency: 'EUR',
    localCurrency: 'SEK',
    exchangeRate: 11.5,
    supplier: {
      legalName: 'Exempel Konsult AB',
      ico: '559999-0000',
      dic: 'SE559999000001',
      isVatPayer: true,
      address: { street: 'Provgatan 1', city: 'Uppsala', postalCode: '75320', countryCode: 'SE' },
      email: 'faktura@exempel.example',
      phone: '+46 18 000 000',
      contactName: 'Anna Prov'
    },
    customer: {
      legalName: 'Påhittad Handel AB',
      dic: 'SE556666000001',
      isVatPayer: true,
      address: { street: 'Testvägen 2', city: 'Malmö', postalCode: '21100', countryCode: 'SE' }
    },
    lineItems: [
      { description: 'Konsulttimmar', quantity: 10, unit: 'hod', unitPriceWithoutVat: 100, vatRate: 'base', vatRatePercent: 25 },
      { description: 'Bok', quantity: 1, unit: 'ks', unitPriceWithoutVat: 33.33, vatRate: 'reduced', vatRatePercent: 6 }
    ],
    totals: { totalWithoutVat: 1033.33, totalVat: 252, totalWithVat: 1285.33, vatRecapitulation: [] },
    bankAccount: { iban: 'SE45 5000 0000 0583 9825 7466', bic: 'ESSESESS' },
    ...overrides
  };
}

// VAT per rate converted on its own: 250 * 11.5 + 2.00 * 11.5 = 2875 + 23 = 2898.
const HOME_VAT = '2898.00';

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', parseTagValue: false });
const list = <T>(v: T | T[] | undefined): T[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]);

describe('vatAccountingCurrency', () => {
  it('gives the home currency and rate for a foreign-currency VAT invoice', () => {
    expect(vatAccountingCurrency(invoice())).toEqual({ code: 'SEK', rate: 11.5 });
  });

  it('is undefined in the home currency, without a rate, or for a seller outside VAT', () => {
    expect(vatAccountingCurrency(invoice({ currency: 'SEK' }))).toBeUndefined();
    expect(vatAccountingCurrency(invoice({ exchangeRate: undefined }))).toBeUndefined();
    expect(vatAccountingCurrency(invoice({ localCurrency: undefined }))).toBeUndefined();
    const nonPayer = invoice();
    nonPayer.supplier = { ...nonPayer.supplier, isVatPayer: false };
    expect(vatAccountingCurrency(nonPayer)).toBeUndefined();
  });
});

describe('BT-6 / BT-111 in the e-invoice exports', () => {
  const taxCurrency = vatAccountingCurrency(invoice());

  it('UBL (Peppol BIS) states the VAT in the home currency', () => {
    const doc = parser.parse(generateUblInvoiceXml(invoice(), { taxCurrency })).Invoice;
    expect(doc['cbc:TaxCurrencyCode']).toBe('SEK');
    const totals = list(doc['cac:TaxTotal']);
    expect(totals).toHaveLength(2);
    expect(totals[1]['cbc:TaxAmount']).toEqual({ '#text': HOME_VAT, '@currencyID': 'SEK' });
    expect(totals[1]['cac:TaxSubtotal']).toBeUndefined();
  });

  it('XRechnung states the VAT in the home currency', () => {
    const doc = parser.parse(generateXRechnungXml(invoice(), { taxCurrency })).Invoice;
    expect(doc['cbc:TaxCurrencyCode']).toBe('SEK');
    const totals = list(doc['cac:TaxTotal']);
    expect(totals).toHaveLength(2);
    expect(totals[1]['cbc:TaxAmount']).toEqual({ '#text': HOME_VAT, '@currencyID': 'SEK' });
  });

  it('CII (Factur-X / ZUGFeRD) states the VAT in the home currency, TaxCurrencyCode before InvoiceCurrencyCode', () => {
    const xml = generateCiiXml(invoice(), { taxCurrency });
    expect(xml.indexOf('<ram:TaxCurrencyCode>SEK</ram:TaxCurrencyCode>')).toBeGreaterThan(-1);
    expect(xml.indexOf('<ram:TaxCurrencyCode>')).toBeLessThan(xml.indexOf('<ram:InvoiceCurrencyCode>'));
    expect(xml).toContain(`<ram:TaxTotalAmount currencyID="SEK">${HOME_VAT}</ram:TaxTotalAmount>`);
    expect(xml).toContain('<ram:TaxTotalAmount currencyID="EUR">252.00</ram:TaxTotalAmount>');
  });

  it('adds nothing when the invoice is already in the home currency', () => {
    const same = { code: 'EUR', rate: 1 };
    expect(generateUblInvoiceXml(invoice(), { taxCurrency: same })).not.toContain('TaxCurrencyCode');
    expect(generateXRechnungXml(invoice(), { taxCurrency: same })).not.toContain('TaxCurrencyCode');
    expect(generateCiiXml(invoice(), { taxCurrency: same })).not.toContain('TaxCurrencyCode');
    expect(generateCiiXml(invoice())).not.toContain('TaxCurrencyCode');
  });
});
