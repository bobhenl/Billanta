/**
 * XRechnung 3.0 (UBL syntax): the German CIUS of EN 16931.
 *
 * Since 1 January 2025 every German business must be able to receive
 * EN 16931 e-invoices; issuing them becomes mandatory in 2027 (prior-year
 * turnover over EUR 800,000) and 2028 (everyone else), § 27 Abs. 38 UStG.
 * Public buyers have required XRechnung since 2020 (E-Rechnungsverordnung).
 * XRechnung is the format German receivers and the federal portals
 * (ZRE / OZG-RE) all accept.
 *
 * It is the Peppol UBL invoice (ubl-generator.ts) with the German rules on
 * top (KoSIT, "Spezifikation XRechnung 3.0", BR-DE-*):
 *
 * - BR-DE-2, 5, 6, 7: the seller's contact point with a name, a phone
 *   number and an e-mail address;
 * - BR-DE-3, 4, 8, 9: city and post code of seller and buyer;
 * - BR-DE-15: a buyer reference (BT-10). Public buyers give a Leitweg-ID,
 *   businesses anything they like, so the order number or the invoice
 *   number stands in;
 * - BR-DE-16: the seller's USt-IdNr. or Steuernummer (BT-31 / BT-32);
 * - BR-DE-23, 24: a credit transfer carries the account, a card payment
 *   would need card data, so a card is sent as "mutually defined" (ZZZ);
 * - BT-34 / BT-49 electronic addresses are mandatory since 3.0: the VAT
 *   number under its Peppol scheme, a Leitweg-ID under 0204, or an e-mail
 *   address (scheme EM).
 *
 * A Kleinunternehmer (§ 19 UStG) charges no VAT; the invoice uses category
 * E at 0 % with the § 19 note as exemption reason, the way German
 * receivers expect, and the date of supply goes into BT-72 (Leistungsdatum,
 * § 14 Abs. 4 Nr. 6 UStG) instead of BT-7, which Germany does not use.
 *
 * Kept apart from ubl-generator.ts on purpose: the totals logic is the same
 * (same rounding, same sign rules), so a change to one belongs in the other.
 */
import { escapeXml, type IsdocAddress, type IsdocInvoiceInput, type IsdocParty } from './isdoc-generator.js';
import { PEPPOL_PROFILE_ID, peppolEndpoint, taxCurrencyAmount, ublPaymentMeansCode, ublUnitCode, type UblOptions } from './ubl-generator.js';

export const XRECHNUNG_CUSTOMIZATION_ID = 'urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0';

/** § 19 UStG wording as German invoices print it. */
export const XRECHNUNG_SMALL_BUSINESS_REASON = 'Kein Ausweis von Umsatzsteuer, da Kleinunternehmer gemäß § 19 UStG';
export const XRECHNUNG_REVERSE_CHARGE_REASON = 'Steuerschuldnerschaft des Leistungsempfängers';

export interface XRechnungOptions extends UblOptions {
  /** The public buyer's Leitweg-ID (BT-10 and the buyer's address under scheme 0204). Optional for B2B. */
  leitwegId?: string | null;
  /** The seller's Steuernummer (BT-32), needed when it has no USt-IdNr. (BR-DE-16). */
  sellerTaxNumber?: string | null;
}

/**
 * KoSIT "Formatspezifikation Leitweg-ID" 2.0: coarse address (2–12
 * digits), optional fine address (up to 30 letters or digits), two check
 * digits; ISO/IEC 7064 MOD 97-10 over the whole ID, as an IBAN.
 */
export function isValidLeitwegId(value: string | null | undefined): boolean {
  const id = value?.trim().toUpperCase() ?? '';
  if (!/^\d{2,12}(-[A-Z0-9]{1,30})?-\d{2}$/.test(id)) return false;
  const digits = id.replace(/-/g, '').replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let rest = 0;
  for (const d of digits) rest = (rest * 10 + Number(d)) % 97;
  return rest === 1;
}

/** A Leitweg-ID as stored and sent: upper case, no spaces. Not checked; see `isValidLeitwegId`. */
export function normalizeLeitwegId(value: string | null | undefined): string {
  return (value ?? '').replace(/\s+/g, '').toUpperCase();
}

function round2(amount: number): number {
  return Math.round((amount + Math.sign(amount) * Number.EPSILON) * 100) / 100;
}

const el = (tag: string, content: string) => `<${tag}>${content}</${tag}>`;
const opt = (tag: string, value: string | undefined | null) => (value ? el(tag, escapeXml(value)) : '');
const amountEl = (tag: string, amount: number, currency: string) =>
  `<${tag} currencyID="${escapeXml(currency)}">${round2(amount).toFixed(2)}</${tag}>`;
const date = (value: string) => value.slice(0, 10);
const decimal = (value: number) => {
  const fixed = value.toFixed(10).replace(/\.?0+$/, '');
  return fixed === '-0' ? '0' : fixed;
};
const percent = (value: number) => String(Math.round(value * 100) / 100);

export function xrechnungVatNumber(party: IsdocParty): string | undefined {
  const raw = party.dic?.replace(/\s+/g, '').toUpperCase();
  if (!raw) return undefined;
  return /^[A-Z]{2}/.test(raw) ? raw : `${party.address.countryCode.toUpperCase()}${raw}`;
}

/** BT-34 / BT-49: the Peppol VAT scheme when there is one, else the e-mail address. */
export function xrechnungEndpoint(party: IsdocParty, leitwegId?: string | null): { scheme: string; id: string } | undefined {
  if (leitwegId?.trim()) return { scheme: '0204', id: leitwegId.trim().toUpperCase() };
  return peppolEndpoint(party) ?? (party.email?.trim() ? { scheme: 'EM', id: party.email.trim() } : undefined);
}

function addressXml(address: IsdocAddress): string {
  const street = [address.street, address.houseNumber].filter(Boolean).join(' ');
  return (
    '<cac:PostalAddress>' +
    opt('cbc:StreetName', street) +
    opt('cbc:CityName', address.city) +
    opt('cbc:PostalZone', address.postalCode) +
    `<cac:Country>${el('cbc:IdentificationCode', escapeXml(address.countryCode.toUpperCase()))}</cac:Country>` +
    '</cac:PostalAddress>'
  );
}

function partyXml(party: IsdocParty, opts: { seller: boolean; withVat: boolean; taxNumber?: string | null; leitwegId?: string | null }): string {
  const endpoint = xrechnungEndpoint(party, opts.seller ? null : opts.leitwegId);
  const vat = opts.withVat ? xrechnungVatNumber(party) : undefined;
  const taxScheme = (id: string, scheme: string) =>
    `<cac:PartyTaxScheme>${el('cbc:CompanyID', escapeXml(id))}<cac:TaxScheme>${el('cbc:ID', scheme)}</cac:TaxScheme></cac:PartyTaxScheme>`;
  // Seller contact (BG-6) is mandatory in XRechnung; the company name stands in for a missing person.
  const contactName = opts.seller ? party.contactName || party.legalName : party.contactName;
  const contact =
    contactName || party.phone || party.email
      ? `<cac:Contact>${opt('cbc:Name', contactName)}${opt('cbc:Telephone', party.phone)}${opt('cbc:ElectronicMail', party.email)}</cac:Contact>`
      : '';
  return (
    '<cac:Party>' +
    (endpoint ? `<cbc:EndpointID schemeID="${endpoint.scheme}">${escapeXml(endpoint.id)}</cbc:EndpointID>` : '') +
    (party.ico ? `<cac:PartyIdentification>${el('cbc:ID', escapeXml(party.ico))}</cac:PartyIdentification>` : '') +
    `<cac:PartyName>${el('cbc:Name', escapeXml(party.legalName))}</cac:PartyName>` +
    addressXml(party.address) +
    (vat ? taxScheme(vat, 'VAT') : '') +
    // BT-32, the Steuernummer: any scheme but VAT ("FC", as in the KoSIT test suite).
    (opts.taxNumber?.trim() ? taxScheme(opts.taxNumber.trim(), 'FC') : '') +
    '<cac:PartyLegalEntity>' +
    el('cbc:RegistrationName', escapeXml(party.legalName)) +
    opt('cbc:CompanyID', party.ico) +
    '</cac:PartyLegalEntity>' +
    contact +
    '</cac:Party>'
  );
}

interface Category {
  id: 'S' | 'Z' | 'AE' | 'E';
  percent: number;
  exemption?: string;
}

function categoryXml(tag: 'cac:TaxCategory' | 'cac:ClassifiedTaxCategory', c: Category): string {
  return (
    `<${tag}>` +
    el('cbc:ID', c.id) +
    // BR-DE-14: the rate goes out for every category, 0 included.
    el('cbc:Percent', percent(c.percent)) +
    (tag === 'cac:TaxCategory' && c.exemption ? el('cbc:TaxExemptionReason', escapeXml(c.exemption)) : '') +
    `<cac:TaxScheme>${el('cbc:ID', 'VAT')}</cac:TaxScheme>` +
    `</${tag}>`
  );
}

/** The PaymentMeansCode (BT-81) XRechnung accepts for the method and account at hand. */
export function xrechnungPaymentMeansCode(input: IsdocInvoiceInput, options: XRechnungOptions): string {
  const other = ublPaymentMeansCode(options.paymentMethod, options.paymentMethodLabel);
  // BR-DE-24: 48 / 54 / 55 need the card's number (BG-18), which we never have.
  if (other === '48') return 'ZZZ';
  if (other) return other;
  return input.bankAccount?.iban ? '58' : '30';
}

/**
 * Builds an XRechnung 3.0 UBL invoice, or a credit note (381) when
 * `options.documentType` asks for one. Throws when there are no line items
 * (BR-16). Check the data first with `validateXRechnung`.
 */
export function generateXRechnungXml(input: IsdocInvoiceInput, options: XRechnungOptions = {}): string {
  if (!input.lineItems || input.lineItems.length === 0) {
    throw new Error('generateXRechnungXml: at least one line item is required');
  }
  const creditNote = options.documentType === 'credit_note';
  const currency = input.currency;
  const rawNet = input.lineItems.reduce((sum, l) => sum + l.quantity * l.unitPriceWithoutVat, 0);
  const sign = creditNote && rawNet < 0 ? -1 : 1;
  const vatPayer = input.supplier.isVatPayer ?? input.lineItems.some((l) => l.vatRatePercent > 0);

  const categoryOf = (ratePercent: number): Category => {
    if (!vatPayer) return { id: 'E', percent: 0, exemption: XRECHNUNG_SMALL_BUSINESS_REASON };
    if (options.reverseCharge) return { id: 'AE', percent: 0, exemption: XRECHNUNG_REVERSE_CHARGE_REASON };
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
  const inclusive = round2(lineTotal + taxTotal);
  const roundingDiff = round2(sign * input.totals.totalWithVat - inclusive);
  const rounding = roundingDiff !== 0 && Math.abs(roundingDiff) < 1 ? roundingDiff : 0;
  const prepaid = round2(Math.max(0, options.prepaidAmount ?? 0));
  const payable = round2(inclusive + rounding - prepaid);

  const code = xrechnungPaymentMeansCode(input, options);
  const account = input.bankAccount;
  const accountId = code === '58' || code === '30' ? account?.iban?.replace(/\s+/g, '') || account?.accountNumber : undefined;
  const paymentMeans =
    '<cac:PaymentMeans>' +
    el('cbc:PaymentMeansCode', code) +
    (creditNote ? el('cbc:PaymentDueDate', date(input.dueDate)) : '') +
    // BT-83, the "Verwendungszweck" the payer quotes; German payers quote the invoice number.
    el('cbc:PaymentID', escapeXml(input.variableSymbol || input.invoiceNumber)) +
    (accountId
      ? '<cac:PayeeFinancialAccount>' +
        el('cbc:ID', escapeXml(accountId)) +
        opt('cbc:Name', account?.bankName) +
        (account?.bic ? `<cac:FinancialInstitutionBranch>${el('cbc:ID', escapeXml(account.bic))}</cac:FinancialInstitutionBranch>` : '') +
        '</cac:PayeeFinancialAccount>'
      : '') +
    '</cac:PaymentMeans>';

  const lineTag = creditNote ? 'CreditNoteLine' : 'InvoiceLine';
  const quantityTag = creditNote ? 'CreditedQuantity' : 'InvoicedQuantity';
  const invoiceLines = lines
    .map(
      ({ item, index, category, quantity, price, net }) =>
        `<cac:${lineTag}>` +
        el('cbc:ID', String(index + 1)) +
        `<cbc:${quantityTag} unitCode="${ublUnitCode(item.unit)}">${decimal(quantity)}</cbc:${quantityTag}>` +
        amountEl('cbc:LineExtensionAmount', net, currency) +
        '<cac:Item>' +
        el('cbc:Name', escapeXml(item.description.slice(0, 200) || '-')) +
        categoryXml('cac:ClassifiedTaxCategory', category) +
        '</cac:Item>' +
        `<cac:Price><cbc:PriceAmount currencyID="${escapeXml(currency)}">${decimal(price)}</cbc:PriceAmount></cac:Price>` +
        `</cac:${lineTag}>`
    )
    .join('');

  const taxCurrency = options.taxCurrency && options.taxCurrency.code !== currency ? options.taxCurrency : undefined;
  const taxTotalXml =
    '<cac:TaxTotal>' +
    amountEl('cbc:TaxAmount', taxTotal, currency) +
    subtotals
      .map(
        (s) =>
          '<cac:TaxSubtotal>' +
          amountEl('cbc:TaxableAmount', s.taxable, currency) +
          amountEl('cbc:TaxAmount', s.tax, currency) +
          categoryXml('cac:TaxCategory', s.category) +
          '</cac:TaxSubtotal>'
      )
      .join('') +
    '</cac:TaxTotal>' +
    // BT-111 (BR-53): the VAT in the accounting currency, a TaxTotal without subtotals.
    (taxCurrency ? `<cac:TaxTotal>${amountEl('cbc:TaxAmount', taxCurrencyAmount(subtotals, taxCurrency.rate), taxCurrency.code)}</cac:TaxTotal>` : '');

  const monetary =
    '<cac:LegalMonetaryTotal>' +
    amountEl('cbc:LineExtensionAmount', lineTotal, currency) +
    amountEl('cbc:TaxExclusiveAmount', lineTotal, currency) +
    amountEl('cbc:TaxInclusiveAmount', inclusive, currency) +
    (prepaid ? amountEl('cbc:PrepaidAmount', prepaid, currency) : '') +
    (rounding ? amountEl('cbc:PayableRoundingAmount', rounding, currency) : '') +
    amountEl('cbc:PayableAmount', payable, currency) +
    '</cac:LegalMonetaryTotal>';

  const preceding = options.precedingInvoice;
  const billingReference = preceding?.number
    ? '<cac:BillingReference><cac:InvoiceDocumentReference>' +
      el('cbc:ID', escapeXml(preceding.number)) +
      (preceding.issueDate ? el('cbc:IssueDate', date(preceding.issueDate)) : '') +
      '</cac:InvoiceDocumentReference></cac:BillingReference>'
    : '';
  const root = creditNote ? 'CreditNote' : 'Invoice';
  const noteXml = opt('cbc:Note', input.note);
  const header = creditNote
    ? el('cbc:CreditNoteTypeCode', '381') + noteXml
    : el('cbc:DueDate', date(input.dueDate)) + el('cbc:InvoiceTypeCode', '380') + noteXml;
  const leitwegId = options.leitwegId?.trim() || null;
  const buyerReference = leitwegId?.toUpperCase() || input.orderNumber || input.invoiceNumber;

  return (
    '<?xml version="1.0" encoding="UTF-8"?>' +
    `<${root} xmlns="urn:oasis:names:specification:ubl:schema:xsd:${root}-2" ` +
    'xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" ' +
    'xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">' +
    el('cbc:CustomizationID', XRECHNUNG_CUSTOMIZATION_ID) +
    el('cbc:ProfileID', PEPPOL_PROFILE_ID) +
    el('cbc:ID', escapeXml(input.invoiceNumber)) +
    el('cbc:IssueDate', date(input.issueDate)) +
    header +
    el('cbc:DocumentCurrencyCode', escapeXml(currency)) +
    (taxCurrency ? el('cbc:TaxCurrencyCode', escapeXml(taxCurrency.code)) : '') +
    el('cbc:BuyerReference', escapeXml(buyerReference)) +
    (input.orderNumber ? `<cac:OrderReference>${el('cbc:ID', escapeXml(input.orderNumber))}</cac:OrderReference>` : '') +
    billingReference +
    `<cac:AccountingSupplierParty>${partyXml(input.supplier, { seller: true, withVat: vatPayer && input.supplier.isVatPayer !== false, taxNumber: options.sellerTaxNumber })}</cac:AccountingSupplierParty>` +
    `<cac:AccountingCustomerParty>${partyXml(input.customer, { seller: false, withVat: vatPayer && input.customer.isVatPayer !== false, leitwegId })}</cac:AccountingCustomerParty>` +
    `<cac:Delivery>${el('cbc:ActualDeliveryDate', date(input.taxableSupplyDate))}</cac:Delivery>` +
    paymentMeans +
    taxTotalXml +
    monetary +
    invoiceLines +
    `</${root}>`
  );
}

export interface XRechnungIssue {
  /** KoSIT / EN 16931 rule id, e.g. "BR-DE-6". */
  rule: string;
  field: 'supplier' | 'customer' | 'lines' | 'payment' | 'document';
  /** Machine key for the UI text. */
  code: string;
  severity: 'error' | 'warning';
}

/**
 * Pre-flight check of the XRechnung rules that depend on the data, not on
 * the generator: the seller's contact, addresses, tax IDs, the account and
 * the Leitweg-ID. Errors make a receiver (or the federal portal) reject
 * the file; warnings pass.
 */
export function validateXRechnung(input: IsdocInvoiceInput, options: XRechnungOptions = {}): XRechnungIssue[] {
  const issues: XRechnungIssue[] = [];
  const add = (rule: string, field: XRechnungIssue['field'], code: string, severity: XRechnungIssue['severity'] = 'error') =>
    issues.push({ rule, field, code, severity });
  const { supplier, customer } = input;
  const vatPayer = supplier.isVatPayer ?? input.lineItems.some((l) => l.vatRatePercent > 0);

  for (const [party, field] of [
    [supplier, 'supplier'],
    [customer, 'customer']
  ] as const) {
    if (!party.legalName?.trim()) add(field === 'supplier' ? 'BR-06' : 'BR-07', field, 'nameMissing');
    if (!party.address?.city?.trim()) add(field === 'supplier' ? 'BR-DE-3' : 'BR-DE-8', field, 'cityMissing');
    if (!party.address?.postalCode?.trim()) add(field === 'supplier' ? 'BR-DE-4' : 'BR-DE-9', field, 'postalCodeMissing');
    if (!/^[A-Z]{2}$/.test(party.address?.countryCode?.trim().toUpperCase() ?? '')) add(field === 'supplier' ? 'BR-09' : 'BR-11', field, 'countryMissing');
  }
  if (!supplier.phone?.trim()) add('BR-DE-6', 'supplier', 'phoneMissing');
  else if ((supplier.phone.match(/\d/g) ?? []).length < 3) add('BR-DE-27', 'supplier', 'phoneInvalid', 'warning');
  if (!supplier.email?.trim()) add('BR-DE-7', 'supplier', 'emailMissing');
  else if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(supplier.email.trim())) add('BR-DE-28', 'supplier', 'emailInvalid', 'warning');
  if (!xrechnungEndpoint(supplier)) add('BT-34', 'supplier', 'endpointMissing');
  if (!xrechnungEndpoint(customer, options.leitwegId)) add('BT-49', 'customer', 'endpointMissing');

  const sellerVat = vatPayer && supplier.isVatPayer !== false ? xrechnungVatNumber(supplier) : undefined;
  if (!sellerVat && !options.sellerTaxNumber?.trim()) add('BR-DE-16', 'supplier', 'taxIdMissing');
  // BR-CO-26: the buyer finds the seller by its register number or VAT ID; a Steuernummer does not count.
  if (!supplier.ico?.trim() && !sellerVat) add('BR-CO-26', 'supplier', 'sellerIdMissing');
  if (vatPayer && !options.reverseCharge && !sellerVat && input.lineItems.some((l) => l.vatRatePercent > 0)) add('BR-S-02', 'supplier', 'vatMissing');
  if (vatPayer && options.reverseCharge && !sellerVat) add('BR-AE-02', 'supplier', 'vatMissing');
  if (vatPayer && options.reverseCharge && !xrechnungVatNumber(customer)) add('BR-AE-02', 'customer', 'vatMissing');

  if (options.leitwegId?.trim() && !isValidLeitwegId(options.leitwegId)) add('BR-DE-15', 'document', 'leitwegIdInvalid');
  if (!input.lineItems?.length) add('BR-16', 'lines', 'noLines');
  else if (input.lineItems.some((l) => !l.description?.trim())) add('BR-25', 'lines', 'lineNameMissing', 'warning');
  if (options.documentType === 'credit_note' && !options.precedingInvoice?.number) add('BT-25', 'document', 'precedingMissing', 'warning');

  const code = xrechnungPaymentMeansCode(input, options);
  // BR-DE-23: a credit transfer (30 / 58) must name the account it goes to.
  if ((code === '30' || code === '58') && !input.bankAccount?.iban && !input.bankAccount?.accountNumber) add('BR-DE-23', 'payment', 'noAccount');
  return issues;
}
