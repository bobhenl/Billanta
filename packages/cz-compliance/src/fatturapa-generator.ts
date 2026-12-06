/**
 * FatturaPA 1.2 (FPR12, the B2B/B2C format) for an Italian seller.
 *
 * Built from the same `IsdocInvoiceInput` as ISDOC and UBL. The structure
 * follows the official XSD (Schema_VFPR12 v1.2.3, in force since 1 April
 * 2025; v1.2.4 from 11 January 2027 keeps every element used here) and the
 * SdI checks of "Allegato A – Specifiche tecniche" v1.9.1. The error codes in
 * the comments (00417, 00423 …) are the SdI rejection codes of that annex.
 *
 * The company sends the file itself: the "Fatture e Corrispettivi" portal
 * of the Agenzia delle Entrate takes a prepared XML file (function
 * "Trasmissione"). Billanta only produces it; there is no SdI channel and no
 * stored credentials. The seller transmits as itself, so IdTrasmittente is
 * the seller's own codice fiscale (or Partita IVA).
 *
 * What the data can't say is refused instead of guessed (EInvoiceRefusal):
 * domestic reverse charge needs one of nine N6.x codes we don't record, a
 * domestic 0 % line could be exempt (N4), excluded (N1) or non-taxable (N3.x),
 * and a supply abroad without VAT is N2.1 for services but N3.1 / N3.2 for
 * goods, which the caller has to say.
 */
import { italyStampDutyDue, IT_STAMP_DUTY } from './countries/it/index.js';
import { isValidItCodiceFiscale, normalizeItCodiceFiscale, normalizeItVat } from './countries/it/tax-ids.js';
import { EInvoiceRefusal } from './einvoice-refusal.js';
import { escapeXml, type IsdocInvoiceInput, type IsdocParty } from './isdoc-generator.js';
import { isEuCountry } from './vat-status.js';

export const FATTURAPA_NAMESPACE = 'http://ivaservizi.agenziaentrate.gov.it/docs/xsd/fatture/v1.2';

/** CodiceDestinatario when the buyer gave no SDI code: the invoice lands in its reserved area (or the PEC). */
export const SDI_CODE_UNKNOWN = '0000000';
/** CodiceDestinatario of a buyer outside Italy (Allegato A, check 00313). */
export const SDI_CODE_FOREIGN = 'XXXXXXX';

export interface FatturaPaOptions {
  documentType?: 'invoice' | 'credit_note';
  /** The invoice a credit note corrects (DatiFattureCollegate). */
  precedingInvoice?: { number: string; issueDate?: string };
  /** Cross-border reverse charge: the lines carry 0 % and a Natura code. */
  reverseCharge?: boolean;
  /** Needed for a supply abroad without Italian VAT: services are N2.1, goods N3.1 / N3.2. */
  supplyKind?: 'services' | 'goods';
  prepaidAmount?: number;
  paymentMethod?: string;
  /** Up to 5 letters or digits: the file's sequence number, unique for the sender. */
  progressive: string;
  /** Seller's codice fiscale, when it differs from its Partita IVA. */
  supplierCodiceFiscale?: string;
  /** Buyer's codice fiscale: required for a private person in Italy (00417). */
  customerCodiceFiscale?: string;
  /** Buyer's SDI code (6 or 7 characters). */
  customerSdiCode?: string;
  /** Buyer's PEC address, used when it has no SDI code. */
  customerPec?: string;
  customerIsPerson?: boolean;
}

const REGIME_ORDINARY = 'RF01';
const REGIME_FORFETTARIO = 'RF19';

/** RiferimentoNormativo per Natura: the law the zero-VAT line relies on (required with Natura, 00400 family). */
const NATURA_REFERENCE: Record<string, string> = {
  // L. 190/2014 art. 1 c. 54–89 (regime forfettario).
  'N2.2': 'Operazione senza IVA ai sensi art. 1 c. 54-89 L. 190/2014',
  // DPR 633/1972 art. 7-ter: B2B services are taxed where the buyer is.
  'N2.1': 'Operazione non soggetta art. 7-ter DPR 633/1972',
  // DPR 633/1972 art. 8: exports.
  'N3.1': 'Non imponibile art. 8 DPR 633/1972',
  // DL 331/1993 art. 41: intra-EU supplies of goods.
  'N3.2': 'Non imponibile art. 41 DL 331/1993',
};

/**
 * Text fields in FatturaPA are Latin-1 (String…LatinType) or plain ASCII
 * (String…Type). Letters outside that range lose their accent (č → c),
 * typographic dashes and quotes become ASCII, anything else a "?".
 */
export function fatturaPaText(value: string, maxLength: number, asciiOnly = false): string {
  const limit = asciiOnly ? 0x7e : 0xff;
  const out = [...value.replace(/[\r\n\t]+/g, ' ')]
    .map((ch) => {
      const code = ch.codePointAt(0)!;
      if (code >= 0x20 && code <= limit && !(code >= 0x7f && code < 0xa0)) return ch;
      if (/[‐-―]/.test(ch)) return '-';
      if (/[‘’]/.test(ch)) return "'";
      if (/[“”]/.test(ch)) return '"';
      const bare = ch.normalize('NFD').replace(/[̀-ͯ]/g, '');
      return bare.length > 0 && [...bare].every((c) => c.codePointAt(0)! <= limit && c.codePointAt(0)! >= 0x20) ? bare : '?';
    })
    .join('')
    .replace(/ {2,}/g, ' ')
    .trim();
  return out.slice(0, maxLength);
}

function round2(amount: number): number {
  return Math.round((amount + Math.sign(amount) * Number.EPSILON) * 100) / 100;
}

const amount2 = (n: number) => round2(n).toFixed(2);

/** Amount8DecimalType / QuantitaType: 2 to 8 decimals, no exponent. */
function decimal8(n: number): string {
  const fixed = n.toFixed(8).replace(/0+$/, '');
  const [int, frac = ''] = fixed.split('.');
  const out = `${int}.${frac.padEnd(2, '0')}`;
  return out === '-0.00' ? '0.00' : out;
}

const el = (tag: string, content: string) => `<${tag}>${content}</${tag}>`;
const txt = (tag: string, value: string, max: number, ascii = false) => el(tag, escapeXml(fatturaPaText(value, max, ascii)));
const date = (value: string) => value.slice(0, 10);

const country = (party: IsdocParty) => {
  const code = party.address?.countryCode?.trim().toUpperCase() ?? '';
  return code === 'EL' ? 'GR' : code;
};

/** VAT number split into IdPaese / IdCodice; a bare number takes the address country. */
function idFiscaleIva(party: IsdocParty): { paese: string; codice: string } | undefined {
  const raw = party.dic?.replace(/[\s.-]/g, '').toUpperCase();
  if (!raw) return undefined;
  const prefixed = /^[A-Z]{2}/.test(raw);
  const paese = prefixed ? raw.slice(0, 2) : country(party);
  const codice = prefixed ? raw.slice(2) : raw;
  // IdPaese is ISO 3166-1; Greece's VAT prefix EL is GR there.
  return { paese: paese === 'EL' ? 'GR' : paese, codice: paese === 'IT' ? normalizeItVat(codice) : codice };
}

function idFiscaleXml(tag: string, id: { paese: string; codice: string }): string {
  return `<${tag}>${el('IdPaese', id.paese)}${txt('IdCodice', id.codice, 28, true)}</${tag}>`;
}

function sedeXml(party: IsdocParty, role: 'supplier' | 'customer'): string {
  const a = party.address;
  const nation = country(party);
  const street = [a.street, a.houseNumber].filter(Boolean).join(' ').trim();
  if (!street) throw new EInvoiceRefusal(`fatturapa_${role}_street_missing`, 'Indirizzo');
  if (!a.city?.trim()) throw new EInvoiceRefusal(`fatturapa_${role}_city_missing`, 'Comune');
  if (!/^[A-Z]{2}$/.test(nation)) throw new EInvoiceRefusal(`fatturapa_${role}_country_missing`, 'Nazione');
  const cap = a.postalCode?.replace(/\s+/g, '') ?? '';
  // CAP is five digits. A foreign address has none of that form, so it gets
  // 00000 as the Agenzia's instructions for foreign parties say.
  if (nation === 'IT' && !/^\d{5}$/.test(cap)) throw new EInvoiceRefusal(`fatturapa_${role}_cap_invalid`, 'CAP');
  return (
    '<Sede>' +
    txt('Indirizzo', street, 60) +
    el('CAP', nation === 'IT' ? cap : '00000') +
    txt('Comune', a.city, 60) +
    el('Nazione', nation) +
    '</Sede>'
  );
}

interface Line {
  number: number;
  description: string;
  quantity: number;
  unit?: string;
  price: number;
  total: number;
  rate: number;
  natura?: string;
}

/** ModalitaPagamento: MP05 bank transfer, MP01 cash, MP08 card; null for anything we can't name. */
function modalitaPagamento(method: string | undefined): string | null {
  switch (method) {
    case 'cash':
    case 'cash_on_delivery':
      return 'MP01';
    case 'card':
      return 'MP08';
    case 'other':
      return null;
    default:
      return 'MP05';
  }
}

/** "IT01234567890_0A1B2.xml": country, transmitter id, "_", the progressive (Specifiche tecniche, nomenclatura). */
export function fatturaPaFileName(input: Pick<IsdocInvoiceInput, 'supplier'>, options: Pick<FatturaPaOptions, 'progressive' | 'supplierCodiceFiscale'>): string {
  const { paese, codice } = transmitter(input.supplier, options.supplierCodiceFiscale);
  return `${paese}${codice}_${options.progressive}.xml`;
}

/** A codice fiscale with a valid check character, or a refusal naming whose it is. */
function codiceFiscale(value: string | undefined, role: 'supplier' | 'customer'): string | undefined {
  if (!value?.trim()) return undefined;
  const cf = normalizeItCodiceFiscale(value);
  if (!isValidItCodiceFiscale(cf)) throw new EInvoiceRefusal(`fatturapa_${role}_codice_fiscale_invalid`, 'CodiceFiscale');
  return cf;
}

function transmitter(supplier: IsdocParty, supplierCf?: string): { paese: string; codice: string } {
  const cf = codiceFiscale(supplierCf, 'supplier');
  const vat = idFiscaleIva(supplier);
  if (!vat || vat.paese !== 'IT' || !/^\d{11}$/.test(vat.codice)) throw new EInvoiceRefusal('fatturapa_supplier_vat_missing', 'IdFiscaleIVA');
  return { paese: 'IT', codice: cf || vat.codice };
}

/**
 * The FatturaPA XML of an invoice (TD01) or credit note (TD04). Throws an
 * EInvoiceRefusal when the invoice lacks something SdI would reject it for,
 * or something we would have to guess.
 */
export function generateFatturaPaXml(input: IsdocInvoiceInput, options: FatturaPaOptions): string {
  if (!/^[A-Z0-9]{1,5}$/i.test(options.progressive)) throw new EInvoiceRefusal('fatturapa_progressive_invalid', options.progressive);
  if (!input.lineItems?.length) throw new EInvoiceRefusal('fatturapa_no_lines');
  // 00425: the number must contain at least one digit.
  if (!/\d/.test(input.invoiceNumber ?? '')) throw new EInvoiceRefusal('fatturapa_number_without_digit', 'Numero');
  if (!/^[A-Z]{3}$/.test(input.currency ?? '')) throw new EInvoiceRefusal('fatturapa_currency_invalid', 'Divisa');

  const supplier = input.supplier;
  const customer = input.customer;
  const sender = transmitter(supplier, options.supplierCodiceFiscale);
  const supplierVat = idFiscaleIva(supplier)!;
  const buyerCountry = country(customer);
  const domestic = buyerCountry === 'IT';
  const vatPayer = supplier.isVatPayer ?? input.lineItems.some((l) => l.vatRatePercent > 0);

  // Buyer identity: 00417 wants an IdFiscaleIVA or a CodiceFiscale for an
  // Italian buyer; 00313 wants an IdFiscaleIVA for a foreign one.
  const buyerCf = domestic ? codiceFiscale(options.customerCodiceFiscale, 'customer') : undefined;
  let buyerVat = idFiscaleIva(customer);
  if (domestic && buyerVat && buyerVat.paese !== 'IT') buyerVat = undefined;
  if (domestic && options.customerIsPerson) buyerVat = undefined;
  if (domestic && !buyerVat && !buyerCf) throw new EInvoiceRefusal('fatturapa_customer_id_missing', 'IdFiscaleIVA / CodiceFiscale');
  if (!domestic) {
    if (!/^[A-Z]{2}$/.test(buyerCountry)) throw new EInvoiceRefusal('fatturapa_customer_country_missing', 'Nazione');
    // A foreign buyer without a VAT number is identified by its own ID
    // number, or by the generic code the Agenzia's FAQ allows for private
    // persons abroad.
    const other = customer.ico?.replace(/[\s.-]/g, '').toUpperCase();
    buyerVat = buyerVat ?? { paese: buyerCountry, codice: other && /^[A-Z0-9]{1,28}$/.test(other) ? other : '99999999999' };
  }
  // 00471: seller and buyer can't be the same.
  if (buyerVat && buyerVat.paese === supplierVat.paese && buyerVat.codice === supplierVat.codice) {
    throw new EInvoiceRefusal('fatturapa_customer_is_supplier', 'IdFiscaleIVA');
  }

  let sdiCode = SDI_CODE_FOREIGN;
  let pec: string | undefined;
  if (domestic) {
    const given = options.customerSdiCode?.trim().toUpperCase();
    if (given && !/^[A-Z0-9]{6,7}$/.test(given)) throw new EInvoiceRefusal('fatturapa_sdi_code_invalid', 'CodiceDestinatario');
    // A six-character code belongs to a public body, which takes FPA12, not FPR12.
    if (given && given.length === 6) throw new EInvoiceRefusal('fatturapa_public_administration', 'CodiceDestinatario');
    sdiCode = given || SDI_CODE_UNKNOWN;
    // PECDestinatario only goes with 0000000.
    pec = sdiCode === SDI_CODE_UNKNOWN ? options.customerPec?.trim() || undefined : undefined;
  }

  const creditNote = options.documentType === 'credit_note';
  const rawNet = input.lineItems.reduce((sum, l) => sum + l.quantity * l.unitPriceWithoutVat, 0);
  // A credit note is TD04 with positive amounts; the dashboard keeps its quantities negative.
  const sign = creditNote && rawNet < 0 ? -1 : 1;

  const naturaAbroad = (): string => {
    if (!options.supplyKind) throw new EInvoiceRefusal('fatturapa_supply_kind_required', 'Natura');
    if (options.supplyKind === 'services') return 'N2.1';
    return isEuCountry(buyerCountry) ? 'N3.2' : 'N3.1';
  };
  const naturaOf = (rate: number): string | undefined => {
    if (!vatPayer) return 'N2.2';
    if (options.reverseCharge) {
      // Domestic reverse charge is one of N6.1–N6.9 by the kind of supply.
      if (domestic) throw new EInvoiceRefusal('fatturapa_domestic_reverse_charge', 'Natura N6.x');
      return naturaAbroad();
    }
    if (rate > 0) return undefined;
    if (domestic) throw new EInvoiceRefusal('fatturapa_zero_rate_natura', 'Natura');
    return naturaAbroad();
  };

  const lines: Line[] = input.lineItems.map((item, index) => {
    const natura = naturaOf(item.vatRatePercent);
    const rate = natura ? 0 : item.vatRatePercent;
    // Quantita can't be negative, PrezzoUnitario can: a discount line keeps
    // its positive quantity and a negative price.
    const signed = sign * item.quantity;
    const quantity = Math.abs(signed);
    const price = Math.round((signed < 0 ? -1 : 1) * item.unitPriceWithoutVat * 1e8) / 1e8;
    // 00423: PrezzoTotale = PrezzoUnitario × Quantita within 0.01.
    const total = round2(quantity * price);
    return { number: index + 1, description: item.description, quantity, unit: item.unit, price, total, rate, natura };
  });

  // DatiRiepilogo: one per rate and Natura (00419, 00443, 00444).
  const groups = new Map<string, { rate: number; natura?: string; base: number }>();
  for (const line of lines) {
    const key = `${line.rate}:${line.natura ?? ''}`;
    const group = groups.get(key) ?? { rate: line.rate, natura: line.natura, base: 0 };
    group.base = round2(group.base + line.total);
    groups.set(key, group);
  }
  // 00421: Imposta = ImponibileImporto × AliquotaIVA within 0.01.
  const summaries = [...groups.values()].map((g) => ({ ...g, tax: round2((g.base * g.rate) / 100) }));
  const total = round2(summaries.reduce((sum, s) => sum + s.base + s.tax, 0));

  // Stamp duty: EUR 2 when the amounts outside VAT exceed EUR 77.47; exports
  // and intra-EU supplies (N3.x) are exempt from it. The threshold is in
  // euro, so another currency needs the rate.
  const outsideVat = summaries.filter((s) => s.natura && !s.natura.startsWith('N3')).reduce((sum, s) => sum + s.base, 0);
  let outsideVatEur = outsideVat;
  if (outsideVat > 0 && input.currency !== 'EUR') {
    if (input.localCurrency !== 'EUR' || !((input.exchangeRate ?? 0) > 0)) throw new EInvoiceRefusal('fatturapa_exchange_rate_missing', 'DatiBollo');
    outsideVatEur = outsideVat * input.exchangeRate!;
  }
  const bollo = italyStampDutyDue(round2(outsideVatEur));

  const anagrafica = (party: IsdocParty) => `<Anagrafica>${txt('Denominazione', party.legalName || '-', 80)}</Anagrafica>`;

  const header =
    '<FatturaElettronicaHeader>' +
    '<DatiTrasmissione>' +
    idFiscaleXml('IdTrasmittente', sender) +
    el('ProgressivoInvio', options.progressive.toUpperCase()) +
    el('FormatoTrasmissione', 'FPR12') +
    el('CodiceDestinatario', sdiCode) +
    (pec ? el('PECDestinatario', escapeXml(pec)) : '') +
    '</DatiTrasmissione>' +
    '<CedentePrestatore><DatiAnagrafici>' +
    idFiscaleXml('IdFiscaleIVA', supplierVat) +
    (options.supplierCodiceFiscale?.trim() ? el('CodiceFiscale', codiceFiscale(options.supplierCodiceFiscale, 'supplier')!) : '') +
    anagrafica(supplier) +
    el('RegimeFiscale', vatPayer ? REGIME_ORDINARY : REGIME_FORFETTARIO) +
    '</DatiAnagrafici>' +
    sedeXml(supplier, 'supplier') +
    '</CedentePrestatore>' +
    '<CessionarioCommittente><DatiAnagrafici>' +
    (buyerVat ? idFiscaleXml('IdFiscaleIVA', buyerVat) : '') +
    (domestic && buyerCf ? el('CodiceFiscale', escapeXml(buyerCf)) : '') +
    anagrafica(customer) +
    '</DatiAnagrafici>' +
    sedeXml(customer, 'customer') +
    '</CessionarioCommittente>' +
    '</FatturaElettronicaHeader>';

  const note = [input.note, input.orderNumber ? `Ordine: ${input.orderNumber}` : undefined].filter(Boolean).join(' ');
  const causali: string[] = [];
  for (let rest = fatturaPaText(note, 1000); rest.length > 0; rest = rest.slice(200)) causali.push(rest.slice(0, 200));

  const preceding = options.precedingInvoice;
  if (creditNote && !preceding?.number) throw new EInvoiceRefusal('fatturapa_preceding_missing', 'DatiFattureCollegate');

  const datiGenerali =
    '<DatiGenerali><DatiGeneraliDocumento>' +
    el('TipoDocumento', creditNote ? 'TD04' : 'TD01') +
    el('Divisa', input.currency) +
    el('Data', date(input.issueDate)) +
    txt('Numero', input.invoiceNumber, 20, true) +
    (bollo ? `<DatiBollo>${el('BolloVirtuale', 'SI')}${el('ImportoBollo', amount2(IT_STAMP_DUTY.amount))}</DatiBollo>` : '') +
    el('ImportoTotaleDocumento', amount2(total)) +
    causali.map((c) => el('Causale', escapeXml(c))).join('') +
    '</DatiGeneraliDocumento>' +
    (creditNote && preceding
      ? '<DatiFattureCollegate>' +
        txt('IdDocumento', preceding.number, 20, true) +
        (preceding.issueDate ? el('Data', date(preceding.issueDate)) : '') +
        '</DatiFattureCollegate>'
      : '') +
    '</DatiGenerali>';

  const lineXml = lines
    .map(
      (l) =>
        '<DettaglioLinee>' +
        el('NumeroLinea', String(l.number)) +
        txt('Descrizione', l.description || '-', 1000) +
        el('Quantita', decimal8(l.quantity)) +
        (l.unit && fatturaPaText(l.unit, 10, true) ? txt('UnitaMisura', l.unit, 10, true) : '') +
        el('PrezzoUnitario', decimal8(l.price)) +
        el('PrezzoTotale', amount2(l.total)) +
        el('AliquotaIVA', l.rate.toFixed(2)) +
        (l.natura ? el('Natura', l.natura) : '') +
        '</DettaglioLinee>'
    )
    .join('');

  const summaryXml = summaries
    .map(
      (s) =>
        '<DatiRiepilogo>' +
        el('AliquotaIVA', s.rate.toFixed(2)) +
        (s.natura ? el('Natura', s.natura) : '') +
        el('ImponibileImporto', amount2(s.base)) +
        el('Imposta', amount2(s.tax)) +
        // Immediate VAT; deferred (D) and split payment (S) aren't recorded.
        (s.natura ? '' : el('EsigibilitaIVA', 'I')) +
        (s.natura ? txt('RiferimentoNormativo', NATURA_REFERENCE[s.natura]!, 100) : '') +
        '</DatiRiepilogo>'
    )
    .join('');

  const modalita = modalitaPagamento(options.paymentMethod);
  const payable = round2(total - Math.max(0, options.prepaidAmount ?? 0));
  const iban = input.bankAccount?.iban?.replace(/\s+/g, '').toUpperCase();
  const payment =
    modalita && payable > 0
      ? '<DatiPagamento>' +
        // TP02: the whole amount at once.
        el('CondizioniPagamento', 'TP02') +
        '<DettaglioPagamento>' +
        el('ModalitaPagamento', modalita) +
        el('DataScadenzaPagamento', date(input.dueDate)) +
        el('ImportoPagamento', amount2(payable)) +
        (modalita === 'MP05' && iban && /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban) ? el('IBAN', iban) : '') +
        '</DettaglioPagamento>' +
        '</DatiPagamento>'
      : '';

  return (
    '<?xml version="1.0" encoding="UTF-8"?>' +
    `<p:FatturaElettronica versione="FPR12" xmlns:p="${FATTURAPA_NAMESPACE}" ` +
    'xmlns:ds="http://www.w3.org/2000/09/xmldsig#" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
    header +
    '<FatturaElettronicaBody>' +
    datiGenerali +
    `<DatiBeniServizi>${lineXml}${summaryXml}</DatiBeniServizi>` +
    payment +
    '</FatturaElettronicaBody>' +
    '</p:FatturaElettronica>'
  );
}

/** How an Italian buyer receives e-invoices, kept on the contact (`contacts.tax_ids`). */
export interface FatturaPaRecipient {
  /** Codice fiscale. */
  tax?: string;
  /** Codice destinatario, 7 characters (6 for a public body). */
  sdi?: string;
  /** PEC address, used when there is no SDI code. */
  pec?: string;
}

/**
 * The buyer's details normalised (upper case, no spaces), with empty values
 * dropped, or the key of the first invalid one.
 */
export function normalizeFatturaPaRecipient(
  value: FatturaPaRecipient,
): { ok: true; value: FatturaPaRecipient } | { ok: false; invalid: keyof FatturaPaRecipient } {
  const out: FatturaPaRecipient = {};
  const tax = value.tax?.trim() ? normalizeItCodiceFiscale(value.tax) : '';
  if (tax) {
    if (!isValidItCodiceFiscale(tax)) return { ok: false, invalid: 'tax' };
    out.tax = tax;
  }
  const sdi = value.sdi?.replace(/\s+/g, '').toUpperCase() ?? '';
  if (sdi) {
    if (!/^[A-Z0-9]{6,7}$/.test(sdi)) return { ok: false, invalid: 'sdi' };
    out.sdi = sdi;
  }
  const pec = value.pec?.trim() ?? '';
  if (pec) {
    // PECDestinatario is 7–256 characters; the address itself is an ordinary e-mail.
    if (pec.length > 256 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(pec)) return { ok: false, invalid: 'pec' };
    out.pec = pec;
  }
  return { ok: true, value: out };
}
