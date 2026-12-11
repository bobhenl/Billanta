import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { describe, expect, it } from 'vitest';
import {
  encodeLatin9Xml,
  encodeWindows1252,
  type FiAccountingDoc,
  finvoiceXml,
  netvisorFinvoiceFiles,
  procountorCsv,
} from '../fi-accounting.js';

function doc(overrides: Partial<FiAccountingDoc> = {}, invoice: Partial<FiAccountingDoc['invoice']> = {}): FiAccountingDoc {
  return {
    invoice: {
      invoiceNumber: '2026000123',
      documentType: 'invoice',
      variableSymbol: null,
      constantSymbol: null,
      specificSymbol: null,
      issueDate: '2026-03-02',
      taxableSupplyDate: '2026-02-27',
      dueDate: '2026-03-16',
      paymentMethod: 'bank_transfer',
      noteBelow: 'Kiitos tilauksesta; maksa ajallaan',
      internalNote: null,
      currency: 'EUR',
      exchangeRate: null,
      reverseCharge: false,
      ...invoice,
    },
    contact: {
      legalName: 'Asiakas Oy',
      addressStreet: 'Mannerheimintie 1',
      addressCity: 'Helsinki',
      addressPostalCode: '00100',
      addressCountry: 'FI',
      ico: '0112038-9',
      dic: 'FI01120389',
    },
    // 2 × 100 at 25.5 % and 3 × 10 less 10 % at 13.5 %: 200 + 51 and 27 + 3.65.
    lineItems: [
      { description: 'Konsultointi', unit: 'h', quantity: '2', unitPrice: '100', vatRate: '25.5', discountPercent: null },
      { description: 'Kirja', unit: 'kpl', quantity: 3, unitPrice: 10, vatRate: 13.5, discountPercent: 10 },
    ],
    totals: {
      byRate: [
        { vatRatePercent: 25.5, totalWithoutVat: 200, vatAmount: 51 },
        { vatRatePercent: 13.5, totalWithoutVat: 27, vatAmount: 3.65 },
      ],
      totalWithVat: 281.65,
    },
    seller: {
      name: 'Myyjä Oy',
      businessId: '2617416-4',
      vatId: 'FI26174164',
      street: 'Aleksanterinkatu 5',
      city: 'Helsinki',
      postalCode: '00170',
      country: 'FI',
      iban: 'FI79 4405 2020 0360 82',
      bic: 'HANDFIHH',
    },
    reference: '20260001230',
    ...overrides,
  };
}

describe('procountorCsv', () => {
  it('writes an invoice record and its rows in the documented columns', () => {
    const lines = procountorCsv([doc()]).split('\r\n');
    expect(lines).toHaveLength(4); // header, 2 rows, trailing empty
    const head = lines[0]!.split(';');
    expect(head).toHaveLength(44);
    expect(head[0]).toBe('M');
    expect(head[1]).toBe('EUR');
    expect(head[2]).toBe('20260001230');
    expect(head[3]).toBe('FI7944052020036082');
    expect(head[4]).toBe('FI01120389');
    expect(head[6]).toBe('Asiakas Oy');
    expect(head[9]).toBe('f');
    expect(head[10]).toBe('t');
    expect(head[12]).toBe('02.03.2026');
    expect(head[13]).toBe('27.02.2026');
    expect(head[14]).toBe('16.03.2026');
    expect(head[15]).toBe('Mannerheimintie 1\\00100\\Helsinki\\FI');
    expect(head[16]).toBe('Asiakas Oy\\Mannerheimintie 1\\00100\\Helsinki\\FI');
    // The semicolon inside the note would split the record.
    expect(head[18]).toBe('Kiitos tilauksesta maksa ajallaan');
    expect(head[23]).toBe('281,65');
    expect(head[25]).toBe('6');
    expect(head[38]).toBe('2026000123');
    expect(lines[1]!.split(';').slice(0, 8)).toEqual(['', 'Konsultointi', '', '2', 'h', '100', '', '25,5']);
    expect(lines[2]!.split(';').slice(0, 8)).toEqual(['', 'Kirja', '', '3', 'kpl', '10', '10', '13,5']);
  });

  it('marks credit notes with K = f and negative sums', () => {
    const credit = doc({ totals: { byRate: [{ vatRatePercent: 25.5, totalWithoutVat: 100, vatAmount: 25.5 }], totalWithVat: 125.5 } }, { documentType: 'credit_note' });
    credit.lineItems = [credit.lineItems[0]!];
    const [head, row] = procountorCsv([credit]).split('\r\n').map((l) => l.split(';'));
    expect(head![10]).toBe('f');
    expect(head![23]).toBe('-125,50');
    expect(row![3]).toBe('-2');
  });

  it('leaves out an RF reference, a due date not after the issue date, and proformas', () => {
    const [head] = procountorCsv([doc({ reference: 'RF3620260001230' }, { dueDate: '2026-03-02' })]).split('\r\n').map((l) => l.split(';'));
    expect(head![2]).toBe('');
    expect(head![14]).toBe('');
    expect(procountorCsv([doc({}, { documentType: 'proforma' })])).toBe('');
  });
});

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', parseTagValue: false });

describe('finvoiceXml', () => {
  it('builds a Finvoice 3.0 invoice Netvisor can map', () => {
    const xml = finvoiceXml(doc())!;
    expect(XMLValidator.validate(xml)).toBe(true);
    const f = parser.parse(xml).Finvoice;
    expect(f['@Version']).toBe('3.0');
    expect(f.SellerPartyDetails.SellerPartyIdentifier).toBe('2617416-4');
    expect(f.SellerPartyDetails.SellerOrganisationTaxCode).toBe('FI26174164');
    expect(f.BuyerPartyDetails.BuyerOrganisationName).toBe('Asiakas Oy');
    expect(f.BuyerPartyDetails.BuyerOrganisationTaxCode).toBe('0112038-9');
    expect(f.DeliveryDetails.DeliveryDate['#text']).toBe('20260227');
    const d = f.InvoiceDetails;
    expect(d.InvoiceTypeCode).toBe('INV01');
    expect(d.InvoiceNumber).toBe('2026000123');
    expect(d.InvoiceDate).toEqual({ '#text': '20260302', '@Format': 'CCYYMMDD' });
    expect(d.InvoiceTotalVatExcludedAmount['#text']).toBe('227,00');
    expect(d.InvoiceTotalVatAmount['#text']).toBe('54,65');
    expect(d.InvoiceTotalVatIncludedAmount).toEqual({ '#text': '281,65', '@AmountCurrencyIdentifier': 'EUR' });
    expect(d.VatSpecificationDetails[1].VatRatePercent).toBe('13,5');
    expect(d.PaymentTermsDetails.InvoiceDueDate['#text']).toBe('20260316');
    const [r1, r2] = f.InvoiceRow;
    expect(r1.ArticleName).toBe('Konsultointi');
    expect(r1.DeliveredQuantity).toEqual({ '#text': '2', '@QuantityUnitCode': 'h' });
    expect(r1.RowVatRatePercent).toBe('25,5');
    expect(r1.RowAmount['#text']).toBe('251,00');
    expect(r2.RowDiscountPercent).toBe('10');
    expect(r2.RowVatExcludedAmount['#text']).toBe('27,00');
    expect(r2.RowVatAmount['#text']).toBe('3,65');
    const epi = f.EpiDetails;
    expect(epi.EpiPartyDetails.EpiBeneficiaryPartyDetails.EpiAccountID).toEqual({ '#text': 'FI7944052020036082', '@IdentificationSchemeName': 'IBAN' });
    expect(epi.EpiPartyDetails.EpiBfiPartyDetails.EpiBfiIdentifier['#text']).toBe('HANDFIHH');
    expect(epi.EpiPaymentInstructionDetails.EpiRemittanceInfoIdentifier).toEqual({ '#text': '20260001230', '@IdentificationSchemeName': 'SPY' });
    expect(epi.EpiPaymentInstructionDetails.EpiInstructedAmount['#text']).toBe('281,65');
    expect(epi.EpiPaymentInstructionDetails.EpiDateOptionDate['#text']).toBe('20260316');
    expect(f.VirtualBankBarcode).toBe('479440520200360820002816500000000000020260001230260316');
  });

  it('marks an RF reference as ISO and a credit note as INV02 with negative sums', () => {
    const f = parser.parse(finvoiceXml(doc({ reference: 'RF3620260001230' }, { documentType: 'credit_note' }))!).Finvoice;
    expect(f.EpiDetails.EpiPaymentInstructionDetails.EpiRemittanceInfoIdentifier['@IdentificationSchemeName']).toBe('ISO');
    expect(f.InvoiceDetails.InvoiceTypeCode).toBe('INV02');
    expect(f.InvoiceDetails.InvoiceTotalVatIncludedAmount['#text']).toBe('-281,65');
    expect(f.InvoiceRow[0].DeliveredQuantity['#text']).toBe('-2');
    // No barcode for a refund.
    expect(f.VirtualBankBarcode).toBeUndefined();
  });

  it('gives a foreign buyer no tax code, since Netvisor checks it as a Finnish business ID', () => {
    const foreign = doc();
    foreign.contact = { ...foreign.contact!, ico: '12345678', dic: 'CZ12345678', addressCountry: 'CZ' };
    expect(parser.parse(finvoiceXml(foreign)!).Finvoice.BuyerPartyDetails.BuyerOrganisationTaxCode).toBeUndefined();
  });

  it('skips an invoice whose seller has no IBAN', () => {
    const noIban = doc();
    noIban.seller = { ...noIban.seller, iban: null };
    expect(finvoiceXml(noIban)).toBeNull();
    const out = netvisorFinvoiceFiles([doc(), noIban, doc({}, { invoiceNumber: 'FV/2026/7' }), doc()]);
    expect(out.skipped).toEqual(['2026000123']);
    expect(out.files.map((f) => f.name)).toEqual(['finvoice-2026000123.xml', 'finvoice-FV_2026_7.xml', 'finvoice-2026000123-2.xml']);
  });
});

describe('encodings', () => {
  it('writes ISO-8859-15 with entities for the rest', () => {
    expect(Array.from(encodeLatin9Xml('ä€Š'))).toEqual([0xe4, 0xa4, 0xa6]);
    // ¤ is replaced by € in Latin-9, so it needs an entity; č is not in the charset at all.
    expect(new TextDecoder().decode(encodeLatin9Xml('¤č'))).toBe('&#164;&#269;');
  });

  it('writes Windows-1252 and drops accents it cannot show', () => {
    expect(Array.from(encodeWindows1252('åÄ€’'))).toEqual([0xe5, 0xc4, 0x80, 0x92]);
    expect(new TextDecoder('latin1').decode(encodeWindows1252('Dvořák 漢'))).toBe('Dvorák ?');
  });
});
