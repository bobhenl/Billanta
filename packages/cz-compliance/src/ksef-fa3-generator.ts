/**
 * Polish structured invoice FA(3) for KSeF (Krajowy System e-Faktur).
 *
 * Since 1 February 2026 (large taxpayers) and 1 April 2026 (everyone else)
 * a Polish VAT invoice exists only once it is in KSeF (art. 106ga ustawy o
 * VAT). Billanta does not send it: the company downloads this file and
 * uploads it itself in the MF's free Aplikacja Podatnika KSeF ("Wczytaj
 * fakturę", user manual 2.0, section 5.2.3). KSeF then assigns the KSeF
 * number. No token or certificate passes through us.
 *
 * Schema: FA (3), wersjaSchemy 1-0E,
 * https://crd.gov.pl/wzor/2025/06/25/13775/schemat.xsd (vendored in
 * schemas/ksef-fa3/). Field meanings follow the MF's "Broszura informacyjna
 * dotycząca struktury logicznej FA(3)":
 * https://ksef.podatki.gov.pl/informacje-ogolne-ksef-20/struktura-logiczna-fa-3/
 *
 * Built from the same `IsdocInvoiceInput` as ISDOC and UBL. Amounts are in
 * the invoice currency; only the VAT per rate is repeated in PLN (P_14_xW,
 * art. 106e ust. 11) when the invoice is in another currency.
 *
 * A credit note becomes a correction invoice (KOR). Billanta stores its lines
 * with negative quantities, which is the difference method the MF accepts
 * for corrections (art. 106j ust. 2 pkt 5), so the signs are kept.
 *
 * Not modelled, so never claimed: cash accounting (P_16), self-billing
 * (P_17), split payment (P_18A, Annex 15), new means of transport, margin
 * schemes, advance invoices (ZAL/ROZ), GTU codes, JST and GV subunits.
 */
import { escapeXml, type IsdocInvoiceInput, type IsdocLineItem, type IsdocParty } from './isdoc-generator.js';
import { isValidNip, normalizeNip } from './countries/pl/tax-ids.js';

export const KSEF_FA3_NAMESPACE = 'http://crd.gov.pl/wzor/2025/06/25/13775/';
const ETD_NAMESPACE = 'http://crd.gov.pl/xml/schematy/dziedzinowe/mf/2022/01/05/eD/DefinicjeTypy/';

/** P_12 values this generator writes (TStawkaPodatku). 22/7/4/3 are pre-2011 or taxi rates and not used. */
export type KsefRateCode = '23' | '8' | '5' | '0 KR' | '0 WDT' | '0 EX' | 'zw' | 'oo' | 'np I' | 'np II';

export type KsefFa3ErrorCode =
  | 'ksef_no_lines'
  | 'ksef_seller_nip_invalid'
  | 'ksef_vat_rate_unsupported'
  | 'ksef_exchange_rate_missing'
  | 'ksef_corrected_invoice_missing'
  | 'ksef_number_invalid';

export class KsefFa3Error extends Error {
  constructor(public readonly code: KsefFa3ErrorCode, message: string) {
    super(message);
    this.name = 'KsefFa3Error';
  }
}

export interface KsefFa3Options {
  /** `credit_note` writes a correction invoice (RodzajFaktury KOR). */
  documentType?: 'invoice' | 'credit_note';
  /**
   * The invoice a credit note corrects (DaneFaKorygowanej). `ksefNumber` is
   * the number KSeF gave it; without it the file says the original was
   * issued outside KSeF (NrKSeFN), which is only right for invoices from
   * before the mandate or issued offline and never uploaded.
   */
  correctedInvoice?: { number: string; issueDate: string; ksefNumber?: string };
  /** PrzyczynaKorekty, optional free text. */
  correctionReason?: string;
  /** Reverse charge: `oo` for a Polish buyer (art. 17 ust. 1 pkt 7–8), `np II` / `np I` for a foreign one. */
  reverseCharge?: boolean;
  /** Seller exempt under art. 113 ust. 1 (not a VAT payer): every line `zw`, legal basis in P_19A. */
  smallBusinessExempt?: boolean;
  /** Invoice `payment_method` (bank_transfer, cash, card, …) and the label for "other". */
  paymentMethod?: string;
  paymentMethodLabel?: string | null;
  /** Date the invoice was paid in full, if it was. */
  paidAt?: string | null;
  /** DataWytworzeniaFa. Injected so tests are stable. */
  createdAt: Date;
  /** SystemInfo, the name of the software. */
  systemInfo?: string;
}

/** KSeF number of an invoice (TNumerKSeF): NIP-date-hex-hex-crc. */
export const KSEF_NUMBER_PATTERN =
  /^([1-9]((\d[1-9])|([1-9]\d))\d{7}|M\d{9}|[A-Z]{3}\d{7})-(20[2-9][0-9]|2[1-9][0-9]{2}|[3-9][0-9]{3})(0[1-9]|1[0-2])(0[1-9]|[1-2][0-9]|3[0-1])-([0-9A-F]{6})-?([0-9A-F]{6})-([0-9A-F]{2})$/;

/** TKodyKrajowUE. Greece is EL, as in VAT numbers. */
const EU_VAT_PREFIXES = new Set([
  'AT', 'BE', 'BG', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'EL', 'HR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU',
  'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'XI'
]);

/** Art. 106e ust. 1 pkt 19: the provision the exemption rests on. */
export const KSEF_SMALL_BUSINESS_BASIS = 'Art. 113 ust. 1 ustawy z dnia 11 marca 2004 r. o podatku od towarów i usług';

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

/** Plain decimal without exponent or trailing zeros, at most `digits` decimals. */
function decimal(value: number, digits: number): string {
  const fixed = value.toFixed(digits);
  const trimmed = fixed.includes('.') ? fixed.replace(/0+$/, '').replace(/\.$/, '') : fixed;
  return trimmed === '-0' ? '0' : trimmed;
}
const amount = (value: number) => round2(value).toFixed(2).replace(/^-0\.00$/, '0.00');
const el = (name: string, value: string) => `<${name}>${escapeXml(value)}</${name}>`;
/** TZnakowy and friends are tokens with a maximum length. */
const text = (value: string, max = 256) => value.replace(/\s+/g, ' ').trim().slice(0, max);

const vatPrefix = (country: string) => (country.toUpperCase() === 'GR' ? 'EL' : country.toUpperCase());

type BuyerZone = 'PL' | 'EU' | 'OTHER';

function buyerZone(customer: IsdocParty): BuyerZone {
  const country = (customer.address.countryCode || 'PL').toUpperCase();
  if (country === 'PL') return 'PL';
  return EU_VAT_PREFIXES.has(vatPrefix(country)) ? 'EU' : 'OTHER';
}

/**
 * P_12 for a line. The rate number alone does not say why it is 0 %, so
 * the buyer decides: domestic 0 % (art. 83, "0 KR"), intra-EU supply of
 * goods (art. 42, "0 WDT") or export (art. 41 ust. 4, "0 EX"). Reverse
 * charge to a foreign buyer is treated as services: art. 28b to an EU
 * business is `np II` (art. 100 ust. 1 pkt 4), anything else outside Poland
 * `np I`.
 */
export function ksefRateCode(line: IsdocLineItem, customer: IsdocParty, options: Pick<KsefFa3Options, 'reverseCharge' | 'smallBusinessExempt'>): KsefRateCode {
  if (options.smallBusinessExempt) return 'zw';
  const zone = buyerZone(customer);
  if (options.reverseCharge) return zone === 'PL' ? 'oo' : zone === 'EU' ? 'np II' : 'np I';
  switch (line.vatRatePercent) {
    case 23:
      return '23';
    case 8:
      return '8';
    case 5:
      return '5';
    case 0:
      return zone === 'PL' ? '0 KR' : zone === 'EU' ? '0 WDT' : '0 EX';
    default:
      throw new KsefFa3Error('ksef_vat_rate_unsupported', `VAT rate ${line.vatRatePercent} % is not a Polish rate`);
  }
}

/** Net total field (P_13_x) per rate code, and the VAT field (P_14_x) where VAT is charged. */
const RATE_FIELDS: Record<KsefRateCode, { net: string; vat?: string; percent?: number }> = {
  '23': { net: 'P_13_1', vat: 'P_14_1', percent: 23 },
  '8': { net: 'P_13_2', vat: 'P_14_2', percent: 8 },
  '5': { net: 'P_13_3', vat: 'P_14_3', percent: 5 },
  '0 KR': { net: 'P_13_6_1' },
  '0 WDT': { net: 'P_13_6_2' },
  '0 EX': { net: 'P_13_6_3' },
  zw: { net: 'P_13_7' },
  'np I': { net: 'P_13_8' },
  'np II': { net: 'P_13_9' },
  oo: { net: 'P_13_10' }
};
/** Schema order of the P_13/P_14 fields. */
const RATE_ORDER: KsefRateCode[] = ['23', '8', '5', '0 KR', '0 WDT', '0 EX', 'zw', 'np I', 'np II', 'oo'];

const lineNet = (line: IsdocLineItem) => line.quantity * line.unitPriceWithoutVat;

function addressXml(tag: string, party: IsdocParty): string {
  const a = party.address;
  const line1 = text([a.street, a.houseNumber].filter(Boolean).join(' '), 512);
  const line2 = text([a.postalCode, a.city].filter(Boolean).join(' '), 512);
  if (!line1 && !line2) return '';
  return (
    `<${tag}>` +
    el('KodKraju', (a.countryCode || 'PL').toUpperCase()) +
    el('AdresL1', line1 || line2) +
    (line1 && line2 ? el('AdresL2', line2) : '') +
    `</${tag}>`
  );
}

function contactXml(party: IsdocParty): string {
  const email = party.email?.trim();
  const phone = party.phone?.replace(/[^\d+]/g, '').slice(0, 16);
  if (!email && !phone) return '';
  return '<DaneKontaktowe>' + (email ? el('Email', email) : '') + (phone ? el('Telefon', phone) : '') + '</DaneKontaktowe>';
}

/** Podmiot2/DaneIdentyfikacyjne: Polish NIP, EU VAT number, other tax ID, or none (BrakID). */
function buyerIdXml(customer: IsdocParty): string {
  const zone = buyerZone(customer);
  const name = el('Nazwa', text(customer.legalName, 512));
  const taxId = (customer.dic || '').replace(/[\s.-]/g, '').toUpperCase();
  if (zone === 'PL') {
    const nip = [customer.dic, customer.ico].map((v) => (v ? normalizeNip(v) : '')).find((v) => isValidNip(v));
    return nip ? el('NIP', nip) + name : '<BrakID>1</BrakID>' + name;
  }
  if (zone === 'EU' && taxId) {
    const prefix = vatPrefix(customer.address.countryCode);
    const number = taxId.startsWith(prefix) ? taxId.slice(prefix.length) : taxId.replace(/^[A-Z]{2}/, '');
    if (/^(\d|[A-Z]|\+|\*){1,12}$/.test(number)) return el('KodUE', prefix) + el('NrVatUE', number) + name;
  }
  const other = taxId || (customer.ico || '').trim();
  if (other) return el('KodKraju', customer.address.countryCode.toUpperCase()) + el('NrID', other.slice(0, 50)) + name;
  return '<BrakID>1</BrakID>' + name;
}

/** TFormaPlatnosci: 1 cash, 2 card, 6 transfer; anything else is PlatnoscInna with a description. */
function paymentFormXml(method: string | undefined, label: string | null | undefined): string {
  switch (method) {
    case 'cash':
    case 'cash_on_delivery':
      return el('FormaPlatnosci', '1');
    case 'card':
      return el('FormaPlatnosci', '2');
    case 'bank_transfer':
    case undefined:
      return el('FormaPlatnosci', '6');
    default:
      return '<PlatnoscInna>1</PlatnoscInna>' + el('OpisPlatnosci', text(label || method));
  }
}

function paymentXml(input: IsdocInvoiceInput, options: KsefFa3Options): string {
  let body = '';
  if (options.paidAt) body += '<Zaplacono>1</Zaplacono>' + el('DataZaplaty', options.paidAt.slice(0, 10));
  if (input.dueDate) body += '<TerminPlatnosci>' + el('Termin', input.dueDate.slice(0, 10)) + '</TerminPlatnosci>';
  body += paymentFormXml(options.paymentMethod, options.paymentMethodLabel);
  const bank = input.bankAccount;
  const nrRb = (bank?.iban || bank?.accountNumber || '').replace(/[\s/-]/g, '').toUpperCase();
  const transfer = options.paymentMethod === undefined || options.paymentMethod === 'bank_transfer';
  if (transfer && nrRb.length >= 10 && nrRb.length <= 34) {
    const swift = bank?.bic?.replace(/\s/g, '').toUpperCase();
    body +=
      '<RachunekBankowy>' +
      el('NrRB', nrRb) +
      (swift && /^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(swift) ? el('SWIFT', swift) : '') +
      (bank?.bankName ? el('NazwaBanku', text(bank.bankName)) : '') +
      '</RachunekBankowy>';
  }
  return `<Platnosc>${body}</Platnosc>`;
}

/**
 * FA(3) XML for one invoice or credit note. Throws `KsefFa3Error` when the
 * invoice cannot be expressed truthfully (no Polish seller NIP, a rate that
 * is not Polish, a foreign currency without the PLN rate).
 */
export function generateKsefFa3Xml(input: IsdocInvoiceInput, options: KsefFa3Options): string {
  if (input.lineItems.length === 0) throw new KsefFa3Error('ksef_no_lines', 'An invoice needs at least one line');

  const sellerNip = [input.supplier.dic, input.supplier.ico].map((v) => (v ? normalizeNip(v) : '')).find((v) => isValidNip(v));
  if (!sellerNip) throw new KsefFa3Error('ksef_seller_nip_invalid', 'The seller has no valid Polish NIP');

  const isCorrection = options.documentType === 'credit_note';
  const corrected = options.correctedInvoice;
  if (isCorrection && !corrected) {
    throw new KsefFa3Error('ksef_corrected_invoice_missing', 'A correction must name the invoice it corrects');
  }
  if (corrected?.ksefNumber && !KSEF_NUMBER_PATTERN.test(corrected.ksefNumber)) {
    throw new KsefFa3Error('ksef_number_invalid', 'Not a KSeF number');
  }

  const currency = input.currency.toUpperCase();
  const foreign = currency !== 'PLN';
  const rate = input.exchangeRate;
  const rates = input.lineItems.map((line) => ksefRateCode(line, input.customer, options));
  const taxed = rates.some((code) => RATE_FIELDS[code].vat);
  if (foreign && taxed && !(rate && rate > 0)) {
    throw new KsefFa3Error('ksef_exchange_rate_missing', 'A foreign-currency invoice needs the PLN rate for its VAT');
  }

  // Bucket sums are rounded once, like computeVatBreakdown, so the file
  // agrees with the PDF and ISDOC to the grosz.
  const netByRate = new Map<KsefRateCode, number>();
  input.lineItems.forEach((line, i) => netByRate.set(rates[i]!, (netByRate.get(rates[i]!) ?? 0) + lineNet(line)));

  let totalsXml = '';
  let gross = 0;
  for (const code of RATE_ORDER) {
    const rawNet = netByRate.get(code);
    if (rawNet === undefined) continue;
    const fields = RATE_FIELDS[code];
    const net = round2(rawNet);
    totalsXml += el(fields.net, amount(net));
    gross += net;
    if (fields.vat && fields.percent !== undefined) {
      const vat = round2(rawNet * (fields.percent / 100));
      gross += vat;
      totalsXml += el(fields.vat, amount(vat));
      if (foreign) totalsXml += el(`${fields.vat}W`, amount(vat * rate!));
    }
  }

  const header =
    '<Naglowek>' +
    '<KodFormularza kodSystemowy="FA (3)" wersjaSchemy="1-0E">FA</KodFormularza>' +
    '<WariantFormularza>3</WariantFormularza>' +
    el('DataWytworzeniaFa', options.createdAt.toISOString().replace(/\.\d{3}Z$/, 'Z')) +
    el('SystemInfo', text(options.systemInfo ?? 'Billanta')) +
    '</Naglowek>';

  const seller =
    '<Podmiot1>' +
    '<DaneIdentyfikacyjne>' + el('NIP', sellerNip) + el('Nazwa', text(input.supplier.legalName, 512)) + '</DaneIdentyfikacyjne>' +
    (addressXml('Adres', input.supplier) ||
      `<Adres>${el('KodKraju', 'PL')}${el('AdresL1', text(input.supplier.legalName, 512))}</Adres>`) +
    contactXml(input.supplier) +
    '</Podmiot1>';

  // JST and GV are required yes/no flags for local-government and VAT-group
  // subunits. Billanta does not model either, so both are "no" (2).
  const buyer =
    '<Podmiot2>' +
    `<DaneIdentyfikacyjne>${buyerIdXml(input.customer)}</DaneIdentyfikacyjne>` +
    addressXml('Adres', input.customer) +
    contactXml(input.customer) +
    '<JST>2</JST><GV>2</GV>' +
    '</Podmiot2>';

  const issueDate = input.issueDate.slice(0, 10);
  const supplyDate = input.taxableSupplyDate?.slice(0, 10);

  const annotations =
    '<Adnotacje>' +
    '<P_16>2</P_16><P_17>2</P_17>' +
    el('P_18', options.reverseCharge ? '1' : '2') +
    '<P_18A>2</P_18A>' +
    (options.smallBusinessExempt
      ? '<Zwolnienie><P_19>1</P_19>' + el('P_19A', KSEF_SMALL_BUSINESS_BASIS) + '</Zwolnienie>'
      : '<Zwolnienie><P_19N>1</P_19N></Zwolnienie>') +
    '<NoweSrodkiTransportu><P_22N>1</P_22N></NoweSrodkiTransportu>' +
    '<P_23>2</P_23>' +
    '<PMarzy><P_PMarzyN>1</P_PMarzyN></PMarzy>' +
    '</Adnotacje>';

  const correction =
    isCorrection && corrected
      ? (options.correctionReason ? el('PrzyczynaKorekty', text(options.correctionReason)) : '') +
        '<DaneFaKorygowanej>' +
        el('DataWystFaKorygowanej', corrected.issueDate.slice(0, 10)) +
        el('NrFaKorygowanej', text(corrected.number)) +
        (corrected.ksefNumber
          ? '<NrKSeF>1</NrKSeF>' + el('NrKSeFFaKorygowanej', corrected.ksefNumber)
          : '<NrKSeFN>1</NrKSeFN>') +
        '</DaneFaKorygowanej>'
      : '';

  const lines = input.lineItems
    .map((line, i) => {
      const code = rates[i]!;
      return (
        '<FaWiersz>' +
        el('NrWierszaFa', String(i + 1)) +
        el('P_7', text(line.description, 512)) +
        (line.unit ? el('P_8A', text(line.unit)) : '') +
        el('P_8B', decimal(line.quantity, 6)) +
        el('P_9A', decimal(line.unitPriceWithoutVat, 8)) +
        el('P_11', amount(lineNet(line))) +
        el('P_12', code) +
        (foreign && RATE_FIELDS[code].vat ? el('KursWaluty', decimal(rate!, 6)) : '') +
        '</FaWiersz>'
      );
    })
    .join('');

  const order = input.orderNumber?.trim()
    ? `<WarunkiTransakcji><Zamowienia>${el('NrZamowienia', text(input.orderNumber))}</Zamowienia></WarunkiTransakcji>`
    : '';

  const invoice =
    '<Fa>' +
    el('KodWaluty', currency) +
    el('P_1', issueDate) +
    el('P_2', text(input.invoiceNumber)) +
    (supplyDate && supplyDate !== issueDate ? el('P_6', supplyDate) : '') +
    totalsXml +
    el('P_15', amount(gross)) +
    annotations +
    el('RodzajFaktury', isCorrection ? 'KOR' : 'VAT') +
    correction +
    lines +
    (isCorrection ? '' : paymentXml(input, options)) +
    order +
    '</Fa>';

  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    `<Faktura xmlns="${KSEF_FA3_NAMESPACE}" xmlns:etd="${ETD_NAMESPACE}">` +
    header +
    seller +
    buyer +
    invoice +
    '</Faktura>\n'
  );
}
