import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { describe, expect, it } from 'vitest';
import {
  EN16931_GUIDELINE_ID,
  facturXXmp,
  generateCiiXml,
  generateXRechnungXml,
  hybridConformanceLevel,
  hybridPdfOptions,
  hybridXmlFileName,
  validateCii,
  XRECHNUNG_CUSTOMIZATION_ID,
  XRECHNUNG_SMALL_BUSINESS_REASON,
  xmpSafeText,
  type IsdocInvoiceInput
} from '../index.js';

/** Fictitious German parties, the same as in xrechnung.test.ts. */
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

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@',
  parseTagValue: false,
  isArray: (name) => ['ram:IncludedSupplyChainTradeLineItem', 'ram:ApplicableTradeTax', 'ram:SpecifiedTaxRegistration'].includes(name)
});
const parse = (xml: string) => parser.parse(xml)['rsm:CrossIndustryInvoice'];
const tx = (xml: string) => parse(xml)['rsm:SupplyChainTradeTransaction'];
const day = (node: { 'udt:DateTimeString': { '#text': string; '@format': string } }) => node['udt:DateTimeString'];

describe('generateCiiXml', () => {
  it('writes an EN 16931 CII invoice with header, parties, delivery and settlement', () => {
    const xml = generateCiiXml(invoice());
    expect(XMLValidator.validate(xml)).toBe(true);
    const doc = parse(xml);
    expect(doc['rsm:ExchangedDocumentContext']['ram:GuidelineSpecifiedDocumentContextParameter']['ram:ID']).toBe(EN16931_GUIDELINE_ID);
    expect(doc['rsm:ExchangedDocument']['ram:ID']).toBe('RE-2027-0042');
    expect(doc['rsm:ExchangedDocument']['ram:TypeCode']).toBe('380');
    expect(day(doc['rsm:ExchangedDocument']['ram:IssueDateTime'])).toEqual({ '#text': '20270310', '@format': '102' });

    const t = tx(xml);
    // Plain EN 16931 sends no made-up buyer reference.
    expect(t['ram:ApplicableHeaderTradeAgreement']['ram:BuyerReference']).toBeUndefined();
    const seller = t['ram:ApplicableHeaderTradeAgreement']['ram:SellerTradeParty'];
    expect(seller['ram:Name']).toBe('Muster Webdesign GmbH');
    expect(seller['ram:SpecifiedLegalOrganization']['ram:ID']).toBe('HRB 99999');
    expect(seller['ram:DefinedTradeContact']).toEqual({
      'ram:PersonName': 'Erika Beispiel',
      'ram:TelephoneUniversalCommunication': { 'ram:CompleteNumber': '+49 341 0000000' },
      'ram:EmailURIUniversalCommunication': { 'ram:URIID': 'rechnung@muster-webdesign.example' }
    });
    expect(seller['ram:PostalTradeAddress']).toEqual({ 'ram:PostcodeCode': '04109', 'ram:LineOne': 'Beispielweg 7', 'ram:CityName': 'Leipzig', 'ram:CountryID': 'DE' });
    expect(seller['ram:URIUniversalCommunication']['ram:URIID']).toEqual({ '#text': 'DE999999999', '@schemeID': '9930' });
    expect(seller['ram:SpecifiedTaxRegistration']).toEqual([{ 'ram:ID': { '#text': 'DE999999999', '@schemeID': 'VA' } }]);
    expect(day(t['ram:ApplicableHeaderTradeDelivery']['ram:ActualDeliverySupplyChainEvent']['ram:OccurrenceDateTime'])['#text']).toBe('20270305');

    const s = t['ram:ApplicableHeaderTradeSettlement'];
    expect(s['ram:PaymentReference']).toBe('RE-2027-0042');
    expect(s['ram:InvoiceCurrencyCode']).toBe('EUR');
    expect(s['ram:SpecifiedTradeSettlementPaymentMeans']).toEqual({
      'ram:TypeCode': '58',
      'ram:PayeePartyCreditorFinancialAccount': { 'ram:IBANID': 'DE02120300000000202051' },
      'ram:PayeeSpecifiedCreditorFinancialInstitution': { 'ram:BICID': 'BYLADEM1001' }
    });
    expect(day(s['ram:SpecifiedTradePaymentTerms']['ram:DueDateDateTime'])['#text']).toBe('20270324');
    expect(s['ram:ApplicableTradeTax']).toEqual([
      { 'ram:CalculatedAmount': '180.50', 'ram:TypeCode': 'VAT', 'ram:BasisAmount': '950.00', 'ram:CategoryCode': 'S', 'ram:RateApplicablePercent': '19' },
      { 'ram:CalculatedAmount': '2.80', 'ram:TypeCode': 'VAT', 'ram:BasisAmount': '40.00', 'ram:CategoryCode': 'S', 'ram:RateApplicablePercent': '7' }
    ]);
    expect(s['ram:SpecifiedTradeSettlementHeaderMonetarySummation']).toEqual({
      'ram:LineTotalAmount': '990.00',
      'ram:TaxBasisTotalAmount': '990.00',
      'ram:TaxTotalAmount': { '#text': '183.30', '@currencyID': 'EUR' },
      'ram:GrandTotalAmount': '1173.30',
      'ram:DuePayableAmount': '1173.30'
    });

    const [first, second] = t['ram:IncludedSupplyChainTradeLineItem'];
    expect(first['ram:AssociatedDocumentLineDocument']['ram:LineID']).toBe('1');
    expect(first['ram:SpecifiedTradeProduct']['ram:Name']).toBe('Website-Relaunch');
    expect(first['ram:SpecifiedLineTradeAgreement']['ram:NetPriceProductTradePrice']['ram:ChargeAmount']).toBe('95');
    expect(first['ram:SpecifiedLineTradeDelivery']['ram:BilledQuantity']).toEqual({ '#text': '10', '@unitCode': 'HUR' });
    expect(first['ram:SpecifiedLineTradeSettlement']['ram:SpecifiedTradeSettlementLineMonetarySummation']['ram:LineTotalAmount']).toBe('950.00');
    expect(second['ram:SpecifiedLineTradeSettlement']['ram:ApplicableTradeTax']).toEqual([{ 'ram:TypeCode': 'VAT', 'ram:CategoryCode': 'S', 'ram:RateApplicablePercent': '7' }]);
  });

  it('keeps the XSD element order of the settlement and the transaction', () => {
    const xml = generateCiiXml(invoice({ orderNumber: 'PO-7' }), { prepaidAmount: 100, precedingInvoice: { number: 'RE-1', issueDate: '2027-01-02' }, documentType: 'credit_note' });
    // Searched from the header agreement on, so the line items' own trade tax does not count.
    const header = xml.indexOf('<ram:ApplicableHeaderTradeAgreement>');
    const order = (tags: string[]) => tags.map((tag) => (tag === 'ram:IncludedSupplyChainTradeLineItem' ? xml.indexOf(`<${tag}>`) : xml.indexOf(`<${tag}>`, header)));
    const ascending = (xs: number[]) => xs.every((x, i) => x >= 0 && (i === 0 || x > xs[i - 1]!));
    expect(ascending(order(['ram:IncludedSupplyChainTradeLineItem', 'ram:ApplicableHeaderTradeAgreement', 'ram:ApplicableHeaderTradeDelivery', 'ram:ApplicableHeaderTradeSettlement']))).toBe(true);
    expect(ascending(order(['ram:BuyerReference', 'ram:SellerTradeParty', 'ram:BuyerTradeParty', 'ram:BuyerOrderReferencedDocument']))).toBe(true);
    expect(
      ascending(
        order([
          'ram:PaymentReference',
          'ram:InvoiceCurrencyCode',
          'ram:SpecifiedTradeSettlementPaymentMeans',
          'ram:ApplicableTradeTax',
          'ram:SpecifiedTradePaymentTerms',
          'ram:SpecifiedTradeSettlementHeaderMonetarySummation',
          'ram:InvoiceReferencedDocument'
        ])
      )
    ).toBe(true);
    expect(ascending(order(['ram:LineTotalAmount', 'ram:TaxBasisTotalAmount', 'ram:GrandTotalAmount', 'ram:TotalPrepaidAmount', 'ram:DuePayableAmount']))).toBe(true);
  });

  it('agrees with the XRechnung UBL file on every amount', () => {
    const input = invoice({
      lineItems: [
        { description: 'Beratung', quantity: 3, unit: 'hod', unitPriceWithoutVat: 33.33, vatRate: 'base', vatRatePercent: 19 },
        { description: 'Rabatt', quantity: 1, unit: 'ks', unitPriceWithoutVat: -10, vatRate: 'base', vatRatePercent: 19 }
      ],
      totals: { totalWithoutVat: 89.99, totalVat: 17.1, totalWithVat: 107, vatRecapitulation: [] }
    });
    const ubl = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', parseTagValue: false }).parse(generateXRechnungXml(input)).Invoice;
    const sum = tx(generateCiiXml(input))['ram:ApplicableHeaderTradeSettlement']['ram:SpecifiedTradeSettlementHeaderMonetarySummation'];
    const total = ubl['cac:LegalMonetaryTotal'];
    expect(sum['ram:LineTotalAmount']).toBe(total['cbc:LineExtensionAmount']['#text']);
    expect(sum['ram:GrandTotalAmount']).toBe(total['cbc:TaxInclusiveAmount']['#text']);
    expect(sum['ram:RoundingAmount']).toBe(total['cbc:PayableRoundingAmount']['#text']);
    expect(sum['ram:DuePayableAmount']).toBe(total['cbc:PayableAmount']['#text']);
    expect(sum['ram:DuePayableAmount']).toBe('107.00');
    // BR-27: the discount keeps a positive price and gets a negative quantity.
    const discount = tx(generateCiiXml(input))['ram:IncludedSupplyChainTradeLineItem'][1];
    expect(discount['ram:SpecifiedLineTradeAgreement']['ram:NetPriceProductTradePrice']['ram:ChargeAmount']).toBe('10');
    expect(discount['ram:SpecifiedLineTradeDelivery']['ram:BilledQuantity']['#text']).toBe('-1');
  });

  it('writes the XRECHNUNG profile with the KoSIT guideline and a Leitweg-ID', () => {
    const xml = generateCiiXml(invoice(), { profile: 'xrechnung', leitwegId: '991-33333test-33' });
    const doc = parse(xml);
    expect(doc['rsm:ExchangedDocumentContext']['ram:GuidelineSpecifiedDocumentContextParameter']['ram:ID']).toBe(XRECHNUNG_CUSTOMIZATION_ID);
    const agreement = tx(xml)['ram:ApplicableHeaderTradeAgreement'];
    expect(agreement['ram:BuyerReference']).toBe('991-33333TEST-33');
    expect(agreement['ram:BuyerTradeParty']['ram:URIUniversalCommunication']['ram:URIID']).toEqual({ '#text': '991-33333TEST-33', '@schemeID': '0204' });
    // BR-DE-15 without a Leitweg-ID or order: the invoice number.
    expect(tx(generateCiiXml(invoice(), { profile: 'xrechnung' }))['ram:ApplicableHeaderTradeAgreement']['ram:BuyerReference']).toBe('RE-2027-0042');
  });

  it('marks a Kleinunternehmer invoice as exempt with the § 19 note and no VAT IDs', () => {
    const input = invoice({
      supplier: { ...invoice().supplier, isVatPayer: false },
      lineItems: [{ description: 'Logo', quantity: 1, unit: 'ks', unitPriceWithoutVat: 300, vatRate: 'zero', vatRatePercent: 0 }],
      totals: { totalWithoutVat: 300, totalVat: 0, totalWithVat: 300, vatRecapitulation: [] }
    });
    const t = tx(generateCiiXml(input, { sellerTaxNumber: '231/123/45678' }));
    expect(t['ram:ApplicableHeaderTradeSettlement']['ram:ApplicableTradeTax']).toEqual([
      { 'ram:CalculatedAmount': '0.00', 'ram:TypeCode': 'VAT', 'ram:ExemptionReason': XRECHNUNG_SMALL_BUSINESS_REASON, 'ram:BasisAmount': '300.00', 'ram:CategoryCode': 'E', 'ram:RateApplicablePercent': '0' }
    ]);
    expect(t['ram:ApplicableHeaderTradeAgreement']['ram:SellerTradeParty']['ram:SpecifiedTaxRegistration']).toEqual([{ 'ram:ID': { '#text': '231/123/45678', '@schemeID': 'FC' } }]);
    expect(t['ram:ApplicableHeaderTradeAgreement']['ram:BuyerTradeParty']['ram:SpecifiedTaxRegistration']).toBeUndefined();
    // Another country's wording when the pack gives one.
    const fr = tx(generateCiiXml(input, { smallBusinessReason: 'TVA non applicable, art. 293 B du CGI' }));
    expect(fr['ram:ApplicableHeaderTradeSettlement']['ram:ApplicableTradeTax'][0]['ram:ExemptionReason']).toBe('TVA non applicable, art. 293 B du CGI');
  });

  it('writes reverse charge as AE with both VAT IDs', () => {
    const t = tx(generateCiiXml(invoice({ customer: { ...invoice().customer, dic: 'ATU99999999', address: { ...invoice().customer.address, countryCode: 'AT' } } }), { reverseCharge: true }));
    const taxes = t['ram:ApplicableHeaderTradeSettlement']['ram:ApplicableTradeTax'];
    expect(taxes).toHaveLength(1);
    expect(taxes[0]).toMatchObject({ 'ram:CategoryCode': 'AE', 'ram:RateApplicablePercent': '0', 'ram:ExemptionReason': 'Steuerschuldnerschaft des Leistungsempfängers', 'ram:BasisAmount': '990.00' });
    expect(t['ram:ApplicableHeaderTradeAgreement']['ram:BuyerTradeParty']['ram:SpecifiedTaxRegistration'][0]['ram:ID']['#text']).toBe('ATU99999999');
  });

  it('writes a credit note as type 381 with positive amounts and the corrected invoice', () => {
    const input = invoice({
      lineItems: [{ description: 'Gutschrift', quantity: -2, unit: 'ks', unitPriceWithoutVat: 50, vatRate: 'base', vatRatePercent: 19 }],
      totals: { totalWithoutVat: -100, totalVat: -19, totalWithVat: -119, vatRecapitulation: [] }
    });
    const xml = generateCiiXml(input, { documentType: 'credit_note', precedingInvoice: { number: 'RE-2027-0001', issueDate: '2027-02-01' } });
    expect(parse(xml)['rsm:ExchangedDocument']['ram:TypeCode']).toBe('381');
    const s = tx(xml)['ram:ApplicableHeaderTradeSettlement'];
    expect(s['ram:SpecifiedTradeSettlementHeaderMonetarySummation']['ram:DuePayableAmount']).toBe('119.00');
    expect(s['ram:InvoiceReferencedDocument']).toEqual({
      'ram:IssuerAssignedID': 'RE-2027-0001',
      'ram:FormattedIssueDateTime': { 'qdt:DateTimeString': { '#text': '20270201', '@format': '102' } }
    });
  });

  it('escapes text and refuses an invoice without lines', () => {
    const xml = generateCiiXml(invoice({ note: 'A & B <C>', customer: { ...invoice().customer, legalName: 'Müller & Söhne' } }));
    expect(XMLValidator.validate(xml)).toBe(true);
    expect(xml).toContain('Müller &amp; Söhne');
    expect(() => generateCiiXml(invoice({ lineItems: [] }))).toThrow();
  });
});

describe('validateCii', () => {
  it('asks the XRechnung profile for the German contact rules and plain EN 16931 only for the norm', () => {
    const input = invoice({ supplier: { ...invoice().supplier, phone: undefined, email: undefined } });
    const rules = (profile: 'en16931' | 'xrechnung') => validateCii(input, { profile }).map((i) => i.rule);
    expect(rules('xrechnung')).toEqual(expect.arrayContaining(['BR-DE-6', 'BR-DE-7']));
    expect(rules('en16931')).toEqual([]);
    expect(validateCii(invoice({ lineItems: [] })).map((i) => i.rule)).toContain('BR-16');
    expect(validateCii(invoice(), { leitwegId: '991-01234-44' }).map((i) => i.code)).toContain('leitwegIdInvalid');
  });
});

describe('Factur-X / ZUGFeRD metadata', () => {
  it('names the file and conformance level by profile', () => {
    expect(hybridXmlFileName('en16931')).toBe('factur-x.xml');
    expect(hybridXmlFileName('xrechnung')).toBe('xrechnung.xml');
    expect(hybridConformanceLevel('en16931')).toBe('EN 16931');
    expect(hybridConformanceLevel('xrechnung')).toBe('XRECHNUNG');
  });

  it('writes the fx properties and their PDF/A extension schema', () => {
    const xmp = facturXXmp('xrechnung');
    expect(XMLValidator.validate(`<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">${xmp}</rdf:RDF>`)).toBe(true);
    expect(xmp).toContain('<fx:DocumentFileName>xrechnung.xml</fx:DocumentFileName>');
    expect(xmp).toContain('<fx:ConformanceLevel>XRECHNUNG</fx:ConformanceLevel>');
    expect(xmp).toContain('<fx:DocumentType>INVOICE</fx:DocumentType>');
    expect(xmp).toContain('<pdfaSchema:prefix>fx</pdfaSchema:prefix>');
    for (const name of ['DocumentFileName', 'DocumentType', 'Version', 'ConformanceLevel']) expect(xmp).toContain(`<pdfaProperty:name>${name}</pdfaProperty:name>`);
  });

  it('keeps Info and XMP in step: same producer and an XML-safe title', () => {
    expect(xmpSafeText('Rechnung <RE-1> & Co')).toBe('Rechnung RE-1 Co');
    expect(hybridPdfOptions({ title: 'Faktura & spol.', creator: 'Billanta' })).toEqual({
      subset: 'PDF/A-3b',
      pdfVersion: '1.7',
      info: { Title: 'Faktura spol.', Creator: 'Billanta', Producer: 'Billanta' }
    });
    expect(hybridPdfOptions({ title: 'X', creator: null }).info).toMatchObject({ Creator: 'PDFKit', Producer: 'PDFKit' });
  });
});
