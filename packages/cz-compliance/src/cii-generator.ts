/**
 * EN 16931 invoice in the UN/CEFACT Cross Industry Invoice syntax (CII D16B).
 *
 * CII is the second syntax EN 16931 allows next to UBL. It is what a
 * ZUGFeRD 2.x / Factur-X 1.0 hybrid PDF carries inside (factur-x.ts), and
 * XRechnung accepts it as well. Two profiles:
 *
 * - `en16931`: plain EN 16931 (Factur-X / ZUGFeRD profile "EN 16931"),
 *   guideline `urn:cen.eu:en16931:2017`;
 * - `xrechnung`: the KoSIT CIUS on top (ZUGFeRD profile "XRECHNUNG"), the
 *   same BR-DE rules as the UBL file in xrechnung.ts.
 *
 * Totals, categories, rounding and signs follow xrechnung.ts on purpose, so
 * the UBL and CII files of one invoice always agree. A change to one belongs
 * in the other. Element order follows the D16B XSD (sequences), checked in
 * the backend tests against the vendored schema in schemas/cii-d16b.
 */
import { escapeXml, type IsdocAddress, type IsdocInvoiceInput, type IsdocParty } from './isdoc-generator.js';
import { PEPPOL_PROFILE_ID, taxCurrencyAmount, ublUnitCode } from './ubl-generator.js';
import {
  validateXRechnung,
  XRECHNUNG_CUSTOMIZATION_ID,
  XRECHNUNG_REVERSE_CHARGE_REASON,
  XRECHNUNG_SMALL_BUSINESS_REASON,
  xrechnungEndpoint,
  xrechnungPaymentMeansCode,
  xrechnungVatNumber,
  type XRechnungIssue,
  type XRechnungOptions
} from './xrechnung.js';

/** BT-24 of plain EN 16931; also the Factur-X / ZUGFeRD "EN 16931" profile. */
export const EN16931_GUIDELINE_ID = 'urn:cen.eu:en16931:2017';

export type CiiProfile = 'en16931' | 'xrechnung';

export interface CiiOptions extends XRechnungOptions {
  profile?: CiiProfile;
  /** BT-120 for a seller outside VAT. Defaults to the German § 19 UStG wording. */
  smallBusinessReason?: string | null;
  /** BT-120 for reverse charge. Defaults to the German § 14a Abs. 5 UStG wording. */
  reverseChargeReason?: string | null;
}

const RSM = 'urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100';
const RAM = 'urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100';
const QDT = 'urn:un:unece:uncefact:data:standard:QualifiedDataType:100';
const UDT = 'urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100';

function round2(amount: number): number {
  return Math.round((amount + Math.sign(amount) * Number.EPSILON) * 100) / 100;
}

const el = (tag: string, content: string) => `<${tag}>${content}</${tag}>`;
const opt = (tag: string, value: string | undefined | null) => (value?.trim() ? el(tag, escapeXml(value.trim())) : '');
const money = (amount: number) => round2(amount).toFixed(2);
const decimal = (value: number) => {
  const fixed = value.toFixed(10).replace(/\.?0+$/, '');
  return fixed === '-0' ? '0' : fixed;
};
const percent = (value: number) => String(Math.round(value * 100) / 100);
/** CII dates are `YYYYMMDD` under format 102. */
const dateTime = (tag: string, value: string, prefix: 'udt' | 'qdt' = 'udt') =>
  `<${tag}><${prefix}:DateTimeString format="102">${value.slice(0, 10).replace(/-/g, '')}</${prefix}:DateTimeString></${tag}>`;

interface Category {
  id: 'S' | 'Z' | 'AE' | 'E';
  percent: number;
  exemption?: string;
}

function addressXml(address: IsdocAddress): string {
  const street = [address.street, address.houseNumber].filter(Boolean).join(' ');
  return (
    '<ram:PostalTradeAddress>' +
    opt('ram:PostcodeCode', address.postalCode) +
    opt('ram:LineOne', street) +
    opt('ram:CityName', address.city) +
    el('ram:CountryID', escapeXml(address.countryCode.toUpperCase())) +
    '</ram:PostalTradeAddress>'
  );
}

function partyXml(
  tag: string,
  party: IsdocParty,
  opts: { seller: boolean; withVat: boolean; taxNumber?: string | null; leitwegId?: string | null }
): string {
  const endpoint = xrechnungEndpoint(party, opts.seller ? null : opts.leitwegId);
  const vat = opts.withVat ? xrechnungVatNumber(party) : undefined;
  // BG-6 is mandatory in XRechnung; the company name stands in for a missing person, as in the UBL file.
  const contactName = opts.seller ? party.contactName || party.legalName : party.contactName;
  const contact =
    contactName || party.phone || party.email
      ? '<ram:DefinedTradeContact>' +
        opt('ram:PersonName', contactName) +
        (party.phone?.trim() ? `<ram:TelephoneUniversalCommunication>${opt('ram:CompleteNumber', party.phone)}</ram:TelephoneUniversalCommunication>` : '') +
        (party.email?.trim() ? `<ram:EmailURIUniversalCommunication>${opt('ram:URIID', party.email)}</ram:EmailURIUniversalCommunication>` : '') +
        '</ram:DefinedTradeContact>'
      : '';
  return (
    `<${tag}>` +
    opt('ram:ID', party.ico) +
    el('ram:Name', escapeXml(party.legalName)) +
    (party.ico?.trim() ? `<ram:SpecifiedLegalOrganization>${opt('ram:ID', party.ico)}</ram:SpecifiedLegalOrganization>` : '') +
    contact +
    addressXml(party.address) +
    (endpoint
      ? `<ram:URIUniversalCommunication><ram:URIID schemeID="${endpoint.scheme}">${escapeXml(endpoint.id)}</ram:URIID></ram:URIUniversalCommunication>`
      : '') +
    (vat ? `<ram:SpecifiedTaxRegistration><ram:ID schemeID="VA">${escapeXml(vat)}</ram:ID></ram:SpecifiedTaxRegistration>` : '') +
    // BT-32, the Steuernummer, goes under scheme FC.
    (opts.taxNumber?.trim()
      ? `<ram:SpecifiedTaxRegistration><ram:ID schemeID="FC">${escapeXml(opts.taxNumber.trim())}</ram:ID></ram:SpecifiedTaxRegistration>`
      : '') +
    `</${tag}>`
  );
}

/**
 * Builds the CII XML of an invoice, or of a credit note (TypeCode 381) when
 * `options.documentType` asks for one. Throws without line items (BR-16).
 * Check the data first with `validateCii`.
 */
export function generateCiiXml(input: IsdocInvoiceInput, options: CiiOptions = {}): string {
  if (!input.lineItems || input.lineItems.length === 0) {
    throw new Error('generateCiiXml: at least one line item is required');
  }
  const profile = options.profile ?? 'en16931';
  const creditNote = options.documentType === 'credit_note';
  const currency = escapeXml(input.currency);
  const rawNet = input.lineItems.reduce((sum, l) => sum + l.quantity * l.unitPriceWithoutVat, 0);
  const sign = creditNote && rawNet < 0 ? -1 : 1;
  const vatPayer = input.supplier.isVatPayer ?? input.lineItems.some((l) => l.vatRatePercent > 0);
  const smallBusiness = options.smallBusinessReason?.trim() || XRECHNUNG_SMALL_BUSINESS_REASON;
  const reverseCharge = options.reverseChargeReason?.trim() || XRECHNUNG_REVERSE_CHARGE_REASON;

  const categoryOf = (ratePercent: number): Category => {
    if (!vatPayer) return { id: 'E', percent: 0, exemption: smallBusiness };
    if (options.reverseCharge) return { id: 'AE', percent: 0, exemption: reverseCharge };
    if (ratePercent === 0) return { id: 'Z', percent: 0 };
    return { id: 'S', percent: ratePercent };
  };

  const lines = input.lineItems.map((item, index) => {
    const category = categoryOf(item.vatRatePercent);
    // BR-27: no negative item price, so a discount line becomes a negative quantity.
    const priceSign = item.unitPriceWithoutVat < 0 ? -1 : 1;
    const price = priceSign * item.unitPriceWithoutVat;
    const quantity = sign * priceSign * item.quantity;
    const net = round2(quantity * price);
    return { item, index, category, quantity, price, net };
  });

  const groups = new Map<string, { category: Category; taxable: number }>();
  for (const line of lines) {
    const key = `${line.category.id}:${line.category.percent}`;
    const group = groups.get(key) ?? { category: line.category, taxable: 0 };
    group.taxable = round2(group.taxable + line.net);
    groups.set(key, group);
  }
  const subtotals = [...groups.values()].map((g) => ({ ...g, tax: round2((g.taxable * g.category.percent) / 100) }));

  const lineTotal = round2(lines.reduce((sum, l) => sum + l.net, 0));
  const taxTotal = round2(subtotals.reduce((sum, s) => sum + s.tax, 0));
  // BT-6 / BT-111: VAT also in the seller's accounting currency (VAT Directive art. 230).
  const taxCurrency =
    options.taxCurrency && options.taxCurrency.code.toUpperCase() !== input.currency.toUpperCase() ? options.taxCurrency : undefined;
  const grand = round2(lineTotal + taxTotal);
  const roundingDiff = round2(sign * input.totals.totalWithVat - grand);
  const rounding = roundingDiff !== 0 && Math.abs(roundingDiff) < 1 ? roundingDiff : 0;
  const prepaid = round2(Math.max(0, options.prepaidAmount ?? 0));
  const payable = round2(grand + rounding - prepaid);

  const lineItemsXml = lines
    .map(
      ({ item, index, category, quantity, price, net }) =>
        '<ram:IncludedSupplyChainTradeLineItem>' +
        `<ram:AssociatedDocumentLineDocument>${el('ram:LineID', String(index + 1))}</ram:AssociatedDocumentLineDocument>` +
        `<ram:SpecifiedTradeProduct>${el('ram:Name', escapeXml(item.description.slice(0, 200) || '-'))}</ram:SpecifiedTradeProduct>` +
        `<ram:SpecifiedLineTradeAgreement><ram:NetPriceProductTradePrice>${el('ram:ChargeAmount', decimal(price))}</ram:NetPriceProductTradePrice></ram:SpecifiedLineTradeAgreement>` +
        `<ram:SpecifiedLineTradeDelivery><ram:BilledQuantity unitCode="${ublUnitCode(item.unit)}">${decimal(quantity)}</ram:BilledQuantity></ram:SpecifiedLineTradeDelivery>` +
        '<ram:SpecifiedLineTradeSettlement>' +
        '<ram:ApplicableTradeTax>' +
        el('ram:TypeCode', 'VAT') +
        el('ram:CategoryCode', category.id) +
        // BR-DE-14: the rate goes out for every category, 0 included.
        el('ram:RateApplicablePercent', percent(category.percent)) +
        '</ram:ApplicableTradeTax>' +
        `<ram:SpecifiedTradeSettlementLineMonetarySummation>${el('ram:LineTotalAmount', money(net))}</ram:SpecifiedTradeSettlementLineMonetarySummation>` +
        '</ram:SpecifiedLineTradeSettlement>' +
        '</ram:IncludedSupplyChainTradeLineItem>'
    )
    .join('');

  const leitwegId = options.leitwegId?.trim().toUpperCase() || null;
  // BR-DE-15 needs a buyer reference; plain EN 16931 only sends a real one.
  const buyerReference = leitwegId || input.orderNumber || (profile === 'xrechnung' ? input.invoiceNumber : null);
  const sellerWithVat = vatPayer && input.supplier.isVatPayer !== false;
  const buyerWithVat = vatPayer && input.customer.isVatPayer !== false;

  const agreement =
    '<ram:ApplicableHeaderTradeAgreement>' +
    opt('ram:BuyerReference', buyerReference) +
    partyXml('ram:SellerTradeParty', input.supplier, { seller: true, withVat: sellerWithVat, taxNumber: options.sellerTaxNumber }) +
    partyXml('ram:BuyerTradeParty', input.customer, { seller: false, withVat: buyerWithVat, leitwegId }) +
    (input.orderNumber?.trim()
      ? `<ram:BuyerOrderReferencedDocument>${opt('ram:IssuerAssignedID', input.orderNumber)}</ram:BuyerOrderReferencedDocument>`
      : '') +
    '</ram:ApplicableHeaderTradeAgreement>';

  const delivery =
    '<ram:ApplicableHeaderTradeDelivery>' +
    `<ram:ActualDeliverySupplyChainEvent>${dateTime('ram:OccurrenceDateTime', input.taxableSupplyDate)}</ram:ActualDeliverySupplyChainEvent>` +
    '</ram:ApplicableHeaderTradeDelivery>';

  const code = xrechnungPaymentMeansCode(input, options);
  const account = input.bankAccount;
  const iban = code === '58' || code === '30' ? account?.iban?.replace(/\s+/g, '') : undefined;
  const proprietary = code === '58' || code === '30' ? (!iban ? account?.accountNumber?.trim() : undefined) : undefined;
  const paymentMeans =
    '<ram:SpecifiedTradeSettlementPaymentMeans>' +
    el('ram:TypeCode', code) +
    (iban || proprietary
      ? '<ram:PayeePartyCreditorFinancialAccount>' +
        opt('ram:IBANID', iban) +
        opt('ram:AccountName', account?.bankName) +
        opt('ram:ProprietaryID', proprietary) +
        '</ram:PayeePartyCreditorFinancialAccount>'
      : '') +
    (account?.bic?.trim() && (iban || proprietary)
      ? `<ram:PayeeSpecifiedCreditorFinancialInstitution>${opt('ram:BICID', account.bic)}</ram:PayeeSpecifiedCreditorFinancialInstitution>`
      : '') +
    '</ram:SpecifiedTradeSettlementPaymentMeans>';

  const taxes = subtotals
    .map(
      (s) =>
        '<ram:ApplicableTradeTax>' +
        el('ram:CalculatedAmount', money(s.tax)) +
        el('ram:TypeCode', 'VAT') +
        opt('ram:ExemptionReason', s.category.exemption) +
        el('ram:BasisAmount', money(s.taxable)) +
        el('ram:CategoryCode', s.category.id) +
        el('ram:RateApplicablePercent', percent(s.category.percent)) +
        '</ram:ApplicableTradeTax>'
    )
    .join('');

  const summation =
    '<ram:SpecifiedTradeSettlementHeaderMonetarySummation>' +
    el('ram:LineTotalAmount', money(lineTotal)) +
    el('ram:TaxBasisTotalAmount', money(lineTotal)) +
    `<ram:TaxTotalAmount currencyID="${currency}">${money(taxTotal)}</ram:TaxTotalAmount>` +
    (taxCurrency
      ? `<ram:TaxTotalAmount currencyID="${escapeXml(taxCurrency.code)}">${money(taxCurrencyAmount(subtotals, taxCurrency.rate))}</ram:TaxTotalAmount>`
      : '') +
    (rounding ? el('ram:RoundingAmount', money(rounding)) : '') +
    el('ram:GrandTotalAmount', money(grand)) +
    (prepaid ? el('ram:TotalPrepaidAmount', money(prepaid)) : '') +
    el('ram:DuePayableAmount', money(payable)) +
    '</ram:SpecifiedTradeSettlementHeaderMonetarySummation>';

  const preceding = options.precedingInvoice;
  const precedingXml = preceding?.number?.trim()
    ? '<ram:InvoiceReferencedDocument>' +
      opt('ram:IssuerAssignedID', preceding.number) +
      (preceding.issueDate ? dateTime('ram:FormattedIssueDateTime', preceding.issueDate, 'qdt') : '') +
      '</ram:InvoiceReferencedDocument>'
    : '';

  const settlement =
    '<ram:ApplicableHeaderTradeSettlement>' +
    // BT-83, the "Verwendungszweck" the payer quotes.
    el('ram:PaymentReference', escapeXml(input.variableSymbol || input.invoiceNumber)) +
    (taxCurrency ? el('ram:TaxCurrencyCode', escapeXml(taxCurrency.code)) : '') +
    el('ram:InvoiceCurrencyCode', currency) +
    paymentMeans +
    taxes +
    `<ram:SpecifiedTradePaymentTerms>${dateTime('ram:DueDateDateTime', input.dueDate)}</ram:SpecifiedTradePaymentTerms>` +
    summation +
    precedingXml +
    '</ram:ApplicableHeaderTradeSettlement>';

  return (
    '<?xml version="1.0" encoding="UTF-8"?>' +
    `<rsm:CrossIndustryInvoice xmlns:rsm="${RSM}" xmlns:ram="${RAM}" xmlns:qdt="${QDT}" xmlns:udt="${UDT}">` +
    '<rsm:ExchangedDocumentContext>' +
    `<ram:BusinessProcessSpecifiedDocumentContextParameter>${el('ram:ID', PEPPOL_PROFILE_ID)}</ram:BusinessProcessSpecifiedDocumentContextParameter>` +
    `<ram:GuidelineSpecifiedDocumentContextParameter>${el('ram:ID', profile === 'xrechnung' ? XRECHNUNG_CUSTOMIZATION_ID : EN16931_GUIDELINE_ID)}</ram:GuidelineSpecifiedDocumentContextParameter>` +
    '</rsm:ExchangedDocumentContext>' +
    '<rsm:ExchangedDocument>' +
    el('ram:ID', escapeXml(input.invoiceNumber)) +
    el('ram:TypeCode', creditNote ? '381' : '380') +
    dateTime('ram:IssueDateTime', input.issueDate) +
    (input.note?.trim() ? `<ram:IncludedNote>${opt('ram:Content', input.note)}</ram:IncludedNote>` : '') +
    '</rsm:ExchangedDocument>' +
    '<rsm:SupplyChainTradeTransaction>' +
    lineItemsXml +
    agreement +
    delivery +
    settlement +
    '</rsm:SupplyChainTradeTransaction>' +
    '</rsm:CrossIndustryInvoice>'
  );
}

/**
 * Rules only XRechnung (or Peppol) adds; plain EN 16931 leaves them optional.
 * BT-34 / BT-49 became mandatory with XRechnung 3.0, not with the norm.
 */
const XRECHNUNG_ONLY = new Set(['BR-DE-3', 'BR-DE-4', 'BR-DE-6', 'BR-DE-7', 'BR-DE-8', 'BR-DE-9', 'BR-DE-16', 'BR-DE-23', 'BR-DE-27', 'BR-DE-28', 'BT-34', 'BT-49']);

/**
 * Pre-flight check for `generateCiiXml`: the XRechnung check for the
 * `xrechnung` profile, the EN 16931 part of it otherwise.
 */
export function validateCii(input: IsdocInvoiceInput, options: CiiOptions = {}): XRechnungIssue[] {
  const issues = validateXRechnung(input, options);
  if ((options.profile ?? 'en16931') === 'xrechnung') return issues;
  return issues.filter((i) => !XRECHNUNG_ONLY.has(i.rule));
}
