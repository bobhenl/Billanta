import type { AccountingDoc, AccountingItem } from './accounting-xml.js';
import { isValidYTunnus, normalizeFiVat, normalizeYTunnus } from './countries/fi/ids.js';
import { fiVirtualBarcode } from './countries/fi/payments.js';

/*
 * Sales invoices for Finnish accounting software: a Procountor import CSV
 * and Finvoice 3.0 messages for Netvisor's "Invoice/payment XML" import.
 * Issued invoices and credit notes only; proformas and expenses are not part
 * of either import.
 *
 * Sources:
 * - Procountor, "Invoice data import file" (column list, record types, value
 *   formats): https://help.procountor.fi/en/articles/532417-invoice-data-import-file
 *   and its template (semicolons, CRLF, Windows-1252, 44 columns):
 *   https://blobonecsakbimagesprod.blob.core.windows.net/kbmaterials/en_csv_invoice.csv
 * - Netvisor, "Finvoice import" (ISO-8859-15, special characters as XML
 *   entities, Finvoice 1.2 or newer): https://support.netvisor.fi/en/articles/766916-finvoice-import
 *   and its field mapping sheet linked there (seller found by
 *   SellerOrganisationTaxCode or SellerPartyIdentifier, buyer tax code must
 *   be a Finnish business ID, rows need ArticleName and DeliveredQuantity).
 * - Finanssiala, Finvoice 3.0 schema (element order, value patterns):
 *   https://file.finanssiala.fi/finvoice/Finvoice3.0.xsd
 */

/** The seller as on the document (its snapshot), with the account the invoice is paid to. */
export interface FiAccountingSeller {
  name: string;
  /** Y-tunnus or another company ID. */
  businessId: string | null;
  vatId: string | null;
  street: string | null;
  city: string | null;
  postalCode: string | null;
  country: string | null;
  iban: string | null;
  bic: string | null;
}

export interface FiAccountingDoc extends AccountingDoc {
  seller: FiAccountingSeller;
  /** The viitenumero or RF reference printed on the invoice. */
  reference: string | null;
}

const round2 = (n: number) => Math.round((n + Math.sign(n) * Number.EPSILON) * 100) / 100;

function ymd(d: Date | string | null | undefined): [string, string, string] | null {
  if (!d) return null;
  const x = new Date(d);
  return [String(x.getFullYear()), String(x.getMonth() + 1).padStart(2, '0'), String(x.getDate()).padStart(2, '0')];
}

/** Credit notes carry negative amounts in both formats; a credit note stored with positive lines is flipped. */
function signOf(doc: AccountingDoc): 1 | -1 {
  return doc.invoice.documentType === 'credit_note' && doc.totals.totalWithVat > 0 ? -1 : 1;
}

const exported = (doc: AccountingDoc) => doc.invoice.documentType === 'invoice' || doc.invoice.documentType === 'credit_note';

function rowAmounts(li: AccountingItem, reverseCharge: boolean, sign: number) {
  const quantity = sign * Number(li.quantity);
  const unitPrice = Number(li.unitPrice);
  const discount = Number(li.discountPercent ?? 0);
  const rate = reverseCharge ? 0 : Number(li.vatRate ?? 0);
  const net = round2(quantity * unitPrice * (1 - discount / 100));
  const vat = round2((net * rate) / 100);
  return { quantity, unitPrice, discount, rate, net, vat, gross: round2(net + vat) };
}

/** 1234.5 → "1234,5"; Finnish decimals use a comma, which both imports accept. */
const fiNum = (n: number, decimals?: number) => (decimals === undefined ? String(Math.round(n * 10000) / 10000) : n.toFixed(decimals)).replace('.', ',');

// ---------------------------------------------------------------- Procountor

/** A CSV cell: Procountor has no quoting, so semicolons, line breaks and the address separator cannot appear. */
const cell = (v: string | null | undefined, max?: number) => {
  const s = (v ?? '').replace(/[;\s]+/g, ' ').replace(/\\/g, '/').trim();
  return max ? s.slice(0, max) : s;
};
const fiDate = (d: Date | string | null | undefined) => {
  const p = ymd(d);
  return p ? `${p[2]}.${p[1]}.${p[0]}` : '';
};

// The template's header record has 44 columns (A to AR); rows are padded to the same width.
const PROCOUNTOR_COLUMNS = 44;
const pad = (cells: string[]) => [...cells, ...Array(Math.max(0, PROCOUNTOR_COLUMNS - cells.length)).fill('')].join(';');

/**
 * Sales invoices (type M) with their rows, ready for Procountor's invoice
 * import. The invoices were already sent from Billanta, so the channel is
 * 6 (no sending). The text is returned as a string; `encodeWindows1252` turns
 * it into the bytes Procountor's template uses.
 */
export function procountorCsv(docs: FiAccountingDoc[]): string {
  const lines: string[] = [];
  for (const doc of docs) {
    if (!exported(doc)) continue;
    const { invoice, contact, lineItems, totals, seller } = doc;
    const sign = signOf(doc);
    const credit = invoice.documentType === 'credit_note';
    const name = cell(contact?.legalName, 80);
    const country = (contact?.addressCountry ?? '').toUpperCase();
    const addressParts = [contact?.addressStreet, contact?.addressPostalCode, contact?.addressCity].map((v) => cell(v));
    // "Address\Postal code\Town\Country code"; left out unless the street, postcode and town are all known.
    const address = addressParts.every(Boolean) ? [...addressParts, country].join('\\') : '';
    const issue = ymd(invoice.issueDate)?.join('') ?? '';
    const due = ymd(invoice.dueDate)?.join('') ?? '';
    // Column C takes a national reference only (2–20 digits); an RF reference is left to the payment matching.
    const reference = doc.reference && /^\d{2,20}$/.test(doc.reference.replace(/\s+/g, '')) ? doc.reference.replace(/\s+/g, '') : '';
    const header = [
      'M', // A: sales invoice
      cell(invoice.currency, 3), // B
      reference, // C
      cell(seller.iban?.replace(/\s+/g, '')), // D
      cell(contact?.dic || contact?.ico, 40), // E
      '', // F: payment method; empty = bank transfer, and the names are language-dependent
      name, // G
      '', // H
      '', // I
      'f', // J: row prices without VAT
      credit ? 'f' : 't', // K: t = debit, f = credit
      '', // L
      fiDate(invoice.issueDate), // M
      fiDate(invoice.taxableSupplyDate ?? invoice.issueDate), // N
      due > issue ? fiDate(invoice.dueDate) : '', // O: must be after the invoice date
      address, // P
      name && address ? `${name}\\${address}` : '', // Q
      '', // R
      cell(invoice.noteBelow, 500), // S
      cell(invoice.internalNote, 500), // T
      '', // U
      '', // V
      '', // W: rate from Procountor's own table by invoice date
      fiNum(sign * totals.totalWithVat, 2), // X
      '', // Y: only for invoices without rows
      '6', // Z: no sending
      '', '', '', '', '', '', '', '', '', '', '', '', // AA–AL
      cell(invoice.invoiceNumber), // AM: the sender's invoice number
    ];
    lines.push(pad(header));
    for (const li of lineItems) {
      const r = rowAmounts(li, invoice.reverseCharge, sign);
      let description = cell(li.description, 80);
      if (description.toUpperCase() === 'DIMENSION') description = `${description}.`;
      lines.push(
        pad([
          '',
          description,
          '',
          fiNum(r.quantity),
          cell(li.unit, 20),
          fiNum(r.unitPrice),
          r.discount > 0 ? fiNum(r.discount) : '',
          fiNum(r.rate),
          '',
        ]),
      );
    }
  }
  return lines.length ? `${lines.join('\r\n')}\r\n` : '';
}

// ------------------------------------------------------------------ Finvoice

function xmlText(v: string | number | null | undefined): string {
  if (v == null) return '';
  return String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!);
}
const el = (tag: string, v: string | null | undefined, attrs = '') => (v == null || v === '' ? '' : `<${tag}${attrs}>${xmlText(v)}</${tag}>`);
const clip = (v: string | null | undefined, max: number) => (v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const fvDate = (tag: string, d: Date | string | null | undefined) => {
  const p = ymd(d);
  return p ? `<${tag} Format="CCYYMMDD">${p.join('')}</${tag}>` : '';
};
const amount = (tag: string, n: number, currency: string) => `<${tag} AmountCurrencyIdentifier="${xmlText(currency)}">${fiNum(round2(n), 2)}</${tag}>`;
// Finvoice percentages: up to three integer digits and a comma ("25,5").
const percent = (n: number) => fiNum(Math.round(n * 1000) / 1000);

/** The buyer's Finnish business ID, from the company ID or a FI VAT number; null for anyone else. */
function finnishBusinessId(contact: AccountingDoc['contact']): string | null {
  const id = contact?.ico ? normalizeYTunnus(contact.ico) : '';
  if (id && isValidYTunnus(id)) return id;
  const vat = contact?.dic ? normalizeFiVat(contact.dic) : '';
  if (/^FI\d{8}$/.test(vat)) {
    const fromVat = `${vat.slice(2, 9)}-${vat.slice(9)}`;
    if (isValidYTunnus(fromVat)) return fromVat;
  }
  return null;
}

/** Street, town and postcode are all required (2–35 characters each) once the address block is present. */
function postalAddress(prefix: 'Seller' | 'Buyer', street: string | null | undefined, city: string | null | undefined, zip: string | null | undefined, country: string | null | undefined): string {
  const [s, c, z] = [clip(street, 35), clip(city, 35), clip(zip, 35)];
  if (s.length < 2 || c.length < 2 || z.length < 2) return '';
  return (
    `<${prefix}PostalAddressDetails>` +
    el(`${prefix}StreetName`, s) +
    el(`${prefix}TownName`, c) +
    el(`${prefix}PostCodeIdentifier`, z) +
    (country && /^[A-Za-z]{2}$/.test(country) ? el('CountryCode', country.toUpperCase()) : '') +
    `</${prefix}PostalAddressDetails>`
  );
}

/**
 * One invoice as a Finvoice 3.0 message (UTF-16 text; `encodeLatin9Xml`
 * makes the ISO-8859-15 bytes Netvisor reads). Null when the seller has no
 * IBAN, since the payment part (EpiAccountID) is mandatory in Finvoice.
 */
export function finvoiceXml(doc: FiAccountingDoc): string | null {
  if (!exported(doc)) return null;
  const { invoice, contact, lineItems, totals, seller } = doc;
  const iban = seller.iban?.replace(/\s+/g, '').toUpperCase() ?? '';
  if (!iban) return null;
  const currency = invoice.currency.toUpperCase();
  const sign = signOf(doc);
  const credit = invoice.documentType === 'credit_note';
  const rows = lineItems.map((li) => ({ li, ...rowAmounts(li, invoice.reverseCharge, sign) }));
  const byRate = totals.byRate.map((r) => ({ ...r, totalWithoutVat: sign * r.totalWithoutVat, vatAmount: sign * r.vatAmount }));
  const net = round2(byRate.reduce((a, r) => a + r.totalWithoutVat, 0));
  const vat = round2(byRate.reduce((a, r) => a + r.vatAmount, 0));
  const gross = round2(sign * totals.totalWithVat);
  const sellerId = seller.businessId ? normalizeYTunnus(seller.businessId) : '';
  const sellerVat = seller.vatId ? normalizeFiVat(seller.vatId) : '';
  const buyerId = finnishBusinessId(contact);
  const buyerName = clip(contact?.legalName, 70);
  const reference = doc.reference?.replace(/\s+/g, '').toUpperCase() ?? '';
  const refOk = /^(\d{2,20}|RF\d\d[0-9A-Z]{1,21})$/.test(reference);
  const barcode =
    refOk && currency === 'EUR' && gross > 0
      ? fiVirtualBarcode({ iban, amount: gross, reference, dueDate: ymd(invoice.dueDate)?.join('-') ?? null })
      : null;

  const rowXml = rows
    .map(({ li, quantity, unitPrice, discount, rate, net: rowNet, vat: rowVat, gross: rowGross }) => {
      const unit = clip(li.unit, 14);
      return (
        '<InvoiceRow>' +
        el('ArticleName', clip(li.description, 100) || '-') +
        `<DeliveredQuantity${unit ? ` QuantityUnitCode="${xmlText(unit)}"` : ''}>${fiNum(quantity)}</DeliveredQuantity>` +
        `<UnitPriceAmount AmountCurrencyIdentifier="${xmlText(currency)}">${unitPriceText(unitPrice)}</UnitPriceAmount>` +
        (li.description.length > 100 ? el('RowFreeText', clip(li.description, 512)) : '') +
        (discount > 0 ? `<RowDiscountPercent>${percent(discount)}</RowDiscountPercent>` : '') +
        `<RowVatRatePercent>${percent(rate)}</RowVatRatePercent>` +
        (invoice.reverseCharge ? '<RowVatCode>AE</RowVatCode>' : '') +
        amount('RowVatAmount', rowVat, currency) +
        amount('RowVatExcludedAmount', rowNet, currency) +
        amount('RowAmount', rowGross, currency) +
        '</InvoiceRow>'
      );
    })
    .join('');

  return (
    '<?xml version="1.0" encoding="ISO-8859-15"?>\n' +
    '<Finvoice Version="3.0" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="Finvoice3.0.xsd">' +
    '<SellerPartyDetails>' +
    el('SellerPartyIdentifier', sellerId) +
    el('SellerOrganisationName', clip(seller.name, 70).padEnd(2, '.')) +
    el('SellerOrganisationTaxCode', sellerVat) +
    postalAddress('Seller', seller.street, seller.city, seller.postalCode, seller.country) +
    '</SellerPartyDetails>' +
    '<BuyerPartyDetails>' +
    el('BuyerOrganisationName', buyerName.padEnd(2, '.')) +
    el('BuyerOrganisationTaxCode', buyerId) +
    postalAddress('Buyer', contact?.addressStreet, contact?.addressCity, contact?.addressPostalCode, contact?.addressCountry) +
    '</BuyerPartyDetails>' +
    `<DeliveryDetails>${fvDate('DeliveryDate', invoice.taxableSupplyDate ?? invoice.issueDate)}</DeliveryDetails>` +
    '<InvoiceDetails>' +
    // INV01 invoice, INV02 credit note (Finvoice message type codes).
    `<InvoiceTypeCode>${credit ? 'INV02' : 'INV01'}</InvoiceTypeCode>` +
    `<InvoiceTypeText>${credit ? 'HYVITYSLASKU' : 'LASKU'}</InvoiceTypeText>` +
    '<OriginCode>Original</OriginCode>' +
    el('InvoiceNumber', clip(invoice.invoiceNumber, 20)) +
    fvDate('InvoiceDate', invoice.issueDate) +
    amount('InvoiceTotalVatExcludedAmount', net, currency) +
    amount('InvoiceTotalVatAmount', vat, currency) +
    amount('InvoiceTotalVatIncludedAmount', gross, currency) +
    byRate
      .map(
        (r) =>
          '<VatSpecificationDetails>' +
          amount('VatBaseAmount', r.totalWithoutVat, currency) +
          `<VatRatePercent>${percent(invoice.reverseCharge ? 0 : r.vatRatePercent)}</VatRatePercent>` +
          (invoice.reverseCharge ? '<VatCode>AE</VatCode>' : '') +
          amount('VatRateAmount', r.vatAmount, currency) +
          '</VatSpecificationDetails>',
      )
      .join('') +
    el('InvoiceFreeText', clip(invoice.noteBelow, 512)) +
    (invoice.dueDate ? `<PaymentTermsDetails>${fvDate('InvoiceDueDate', invoice.dueDate)}</PaymentTermsDetails>` : '') +
    '</InvoiceDetails>' +
    el('VirtualBankBarcode', barcode) +
    rowXml +
    '<EpiDetails>' +
    '<EpiIdentificationDetails>' +
    fvDate('EpiDate', invoice.issueDate) +
    '<EpiReference/>' +
    '</EpiIdentificationDetails>' +
    '<EpiPartyDetails>' +
    `<EpiBfiPartyDetails>${seller.bic ? `<EpiBfiIdentifier IdentificationSchemeName="BIC">${xmlText(seller.bic.replace(/\s+/g, '').toUpperCase())}</EpiBfiIdentifier>` : ''}</EpiBfiPartyDetails>` +
    '<EpiBeneficiaryPartyDetails>' +
    el('EpiNameAddressDetails', clip(seller.name, 35).padEnd(2, '.')) +
    `<EpiAccountID IdentificationSchemeName="IBAN">${xmlText(iban)}</EpiAccountID>` +
    '</EpiBeneficiaryPartyDetails>' +
    '</EpiPartyDetails>' +
    '<EpiPaymentInstructionDetails>' +
    (refOk ? `<EpiRemittanceInfoIdentifier IdentificationSchemeName="${reference.startsWith('RF') ? 'ISO' : 'SPY'}">${reference}</EpiRemittanceInfoIdentifier>` : '') +
    amount('EpiInstructedAmount', gross, currency) +
    '<EpiCharge ChargeOption="SHA">SHA</EpiCharge>' +
    fvDate('EpiDateOptionDate', invoice.dueDate ?? invoice.issueDate) +
    '</EpiPaymentInstructionDetails>' +
    '</EpiDetails>' +
    '</Finvoice>\n'
  );
}

/** Unit prices allow 2–5 decimals ("12,50", "0,12345"). */
function unitPriceText(n: number): string {
  const rounded = Math.round(n * 100000) / 100000;
  const decimals = Math.min(5, Math.max(2, (String(rounded).split('.')[1] ?? '').length));
  return rounded.toFixed(decimals).replace('.', ',');
}

/**
 * The Finvoice files for Netvisor: one message per file. Netvisor says a
 * file may hold several invoices but not how they are framed, so each
 * invoice gets its own file rather than a guessed wrapper. Invoices without
 * a seller IBAN are listed in `skipped`.
 */
export function netvisorFinvoiceFiles(docs: FiAccountingDoc[]): { files: Array<{ name: string; content: string }>; skipped: string[] } {
  const files: Array<{ name: string; content: string }> = [];
  const skipped: string[] = [];
  const used = new Set<string>();
  for (const doc of docs) {
    if (!exported(doc)) continue;
    const content = finvoiceXml(doc);
    const number = doc.invoice.invoiceNumber ?? '';
    if (!content) {
      skipped.push(number);
      continue;
    }
    const base = `finvoice-${number.replace(/[^A-Za-z0-9-]+/g, '_') || 'lasku'}`;
    let name = `${base}.xml`;
    for (let i = 2; used.has(name); i++) name = `${base}-${i}.xml`;
    used.add(name);
    files.push({ name, content });
  }
  return { files, skipped };
}

// ----------------------------------------------------------------- Encoding

// Where ISO-8859-15 and Windows-1252 differ from Latin-1 (0x80–0xFF).
const LATIN9: Record<number, number> = { 0x20ac: 0xa4, 0x160: 0xa6, 0x161: 0xa8, 0x17d: 0xb4, 0x17e: 0xb8, 0x152: 0xbc, 0x153: 0xbd, 0x178: 0xbe };
const LATIN9_REPLACED = new Set([0xa4, 0xa6, 0xa8, 0xb4, 0xb8, 0xbc, 0xbd, 0xbe]);
const CP1252: Record<number, number> = {
  0x20ac: 0x80, 0x201a: 0x82, 0x192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x2c6: 0x88, 0x2030: 0x89,
  0x160: 0x8a, 0x2039: 0x8b, 0x152: 0x8c, 0x17d: 0x8e, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95,
  0x2013: 0x96, 0x2014: 0x97, 0x2dc: 0x98, 0x2122: 0x99, 0x161: 0x9a, 0x203a: 0x9b, 0x153: 0x9c, 0x17e: 0x9e, 0x178: 0x9f,
};

/**
 * ISO-8859-15 bytes of an XML document; a character outside the charset
 * becomes a numeric character reference, as Netvisor asks for special
 * characters. Only valid inside text and attribute values, which is where
 * such characters occur in the generated XML.
 */
export function encodeLatin9Xml(text: string): Uint8Array {
  const out: number[] = [];
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    const mapped = LATIN9[cp] ?? (cp < 0x100 && !LATIN9_REPLACED.has(cp) ? cp : undefined);
    if (mapped !== undefined) out.push(mapped);
    else for (const b of `&#${cp};`) out.push(b.charCodeAt(0));
  }
  return Uint8Array.from(out);
}

/**
 * Windows-1252 bytes, the charset of Procountor's template. Letters it lacks
 * (č, ř, ő…) lose their accent; anything else becomes "?".
 */
export function encodeWindows1252(text: string): Uint8Array {
  const out: number[] = [];
  for (const ch of text) {
    let cp = ch.codePointAt(0)!;
    if (cp >= 0x100 && CP1252[cp] === undefined) {
      const base = ch.normalize('NFD').replace(/[̀-ͯ]/g, '');
      cp = base.length === 1 && base.charCodeAt(0) < 0x80 ? base.charCodeAt(0) : 0x3f;
    }
    out.push(CP1252[cp] ?? (cp >= 0x80 && cp < 0xa0 ? 0x3f : cp));
  }
  return Uint8Array.from(out);
}
