/**
 * Swiss QR-bill (payment part and receipt) as defined in SIX "Swiss
 * Implementation Guidelines for the QR-bill", Version 2.4 of 24.02.2026,
 * valid from 14 November 2026 (v2.3 stays valid until November 2027)
 * (https://www.six-group.com/en/products-services/banking-services/payment-standardization/standards/qr-bill.html).
 * Every bill paid in Switzerland and Liechtenstein carries one; banking apps
 * scan its Swiss QR Code the way Czech apps scan SPAYD.
 *
 * Two account types (chapter 2.8 and 4.2, line 28/29):
 * - a QR-IBAN (IID 30000–31999) must carry a QR reference (QRR, 27 digits,
 *   mod 10 recursive) and, since v2.4, may only be used in CHF;
 * - a normal IBAN carries an ISO 11649 creditor reference (SCOR) or none (NON).
 * Only CH and LI IBANs, only CHF and EUR, only structured addresses ("S").
 */
import { isValidIban, normalizeIban } from './bank-account-validator.js';
import { isValidCreditorReference } from './epc-qr.js';

export type SwissQrCurrency = 'CHF' | 'EUR';
export type SwissQrReferenceType = 'QRR' | 'SCOR' | 'NON';

export interface SwissQrAddress {
  /** First name + last name, or the company name; max 70. */
  name: string;
  /** Street or P.O. box, max 70. */
  street?: string | null;
  /** Building number, max 16. */
  buildingNumber?: string | null;
  /** Without the country prefix, max 16. */
  postalCode: string;
  /** Max 35. */
  town: string;
  /** ISO 3166-1 alpha-2. */
  country: string;
}

export interface SwissQrBillInput {
  /** IBAN or QR-IBAN, CH or LI, spaces allowed. */
  account: string;
  creditor: SwissQrAddress;
  /** 0.01 to 999 999 999.99; omitted = the payer fills it in. */
  amount?: number | null;
  currency: SwissQrCurrency;
  /** Ultimate debtor; omitted = a blank box on the slip. */
  debtor?: SwissQrAddress | null;
  /** QRR for a QR-IBAN, an RF creditor reference or nothing for an IBAN. */
  reference?: string | null;
  /** Unstructured message, shares 140 characters with billingInformation. */
  message?: string | null;
  /** Structured billing information (SIX syntax "//S1/…"). */
  billingInformation?: string | null;
  /** Up to two alternative procedure parameters, max 100 each. */
  alternativeSchemes?: readonly string[];
}

export type SwissQrBillErrorCode =
  | 'account_invalid'
  | 'account_country'
  | 'currency'
  | 'amount_range'
  | 'address_incomplete'
  | 'country_invalid'
  | 'field_too_long'
  | 'invalid_characters'
  | 'qr_iban_needs_qrr'
  | 'qrr_needs_qr_iban'
  | 'qrr_needs_chf'
  | 'reference_invalid'
  | 'additional_information_too_long'
  | 'payload_too_long';

export interface SwissQrBillError {
  code: SwissQrBillErrorCode;
  /** Which input field, e.g. "creditor.name". */
  field: string;
}

/** Chapter 6.2: the whole Swiss QR Code text, separators included. */
export const SWISS_QR_MAX_PAYLOAD = 997;

// Chapter 4.1.1: Basic Latin, Latin-1 Supplement, Latin Extended A, Ș ș Ț ț and €.
const ALLOWED_CHARS = /^[ -~ -ÿĀ-ſȘ-ț€]*$/;

const compact = (v: string) => normalizeIban(v);

/** True for a CH/LI IBAN whose IID (positions 5–9) is a QR-IID, 30000–31999. */
export function isQrIban(account: string): boolean {
  const iban = compact(account);
  if (!/^(CH|LI)\d{7}[A-Z0-9]{12}$/.test(iban)) return false;
  const iid = Number(iban.slice(4, 9));
  return iid >= 30000 && iid <= 31999;
}

/** A CH or LI IBAN of 21 characters with valid check digits; QR-IBANs included. */
export function isSwissQrAccount(account: string): boolean {
  const iban = compact(account);
  return /^(CH|LI)\d{2}[A-Z0-9]{17}$/.test(iban) && isValidIban(iban);
}

// Annex B, modulo 10 recursive.
const MOD10_TABLE = [0, 9, 4, 6, 8, 2, 7, 1, 3, 5];

/** The check digit modulo 10 recursive appends to a string of digits. */
export function qrReferenceCheckDigit(digits: string): number {
  let carry = 0;
  for (const d of digits) carry = MOD10_TABLE[(carry + Number(d)) % 10]!;
  return (10 - carry) % 10;
}

/** 27 digits, not all zeros, the last one the mod-10-recursive check digit. Spaces ignored. */
export function isValidQrReference(value: string): boolean {
  const ref = value.replace(/\s+/g, '');
  if (!/^\d{27}$/.test(ref) || /^0+$/.test(ref)) return false;
  return qrReferenceCheckDigit(ref.slice(0, 26)) === Number(ref[26]);
}

/**
 * A QR reference built from the digits of `source` (an invoice number or a
 * variable symbol): the last 26 digits, zero-padded, plus the check digit.
 * Null when there are no digits other than zeros.
 */
export function qrReferenceFrom(source: string): string | null {
  const digits = source.replace(/\D+/g, '').slice(-26).padStart(26, '0');
  if (/^0+$/.test(digits)) return null;
  return digits + String(qrReferenceCheckDigit(digits));
}

function mod97(alnum: string): number {
  let rest = 0;
  for (const ch of alnum) {
    const n = ch >= 'A' ? String(ch.charCodeAt(0) - 55) : ch;
    for (const d of n) rest = (rest * 10 + Number(d)) % 97;
  }
  return rest;
}

/**
 * An ISO 11649 creditor reference ("RF" + 2 check digits + up to 21
 * characters) built from the letters and digits of `source`. Keeps the last
 * 21 so the running number of a long invoice number survives. Null when
 * nothing usable is left.
 */
export function creditorReferenceFrom(source: string): string | null {
  const body = source.toUpperCase().replace(/[^A-Z0-9]+/g, '').slice(-21);
  if (!body) return null;
  const check = 98 - mod97(`${body}RF00`);
  return `RF${String(check).padStart(2, '0')}${body}`;
}

const SLIP_MAP: Record<string, string> = {
  '‐': '-', '‑': '-', '‒': '-', '–': '-', '—': '-', '−': '-',
  '‘': "'", '’': "'", '‚': "'", '“': '"', '”': '"', '„': '"',
  '…': '...', '•': '-',
};

/**
 * Text that both the Swiss QR Code and the printed slip can carry: Latin-1
 * and €. The slip has to be printed in Helvetica/Arial (chapter 3.4), whose
 * PDF encoding stops at Latin-1, and the printed text must match the QR
 * code, so letters outside it lose their accent (ř → r) and anything that
 * has no Latin-1 base letter becomes a space.
 */
export function swissQrText(value: string | null | undefined): string {
  if (!value) return '';
  let out = '';
  for (const ch of value.replace(/[\r\n\t]+/g, ' ')) {
    if (/[ -~ -ÿ€]/.test(ch)) out += ch;
    else if (SLIP_MAP[ch]) out += SLIP_MAP[ch];
    else {
      const base = ch.normalize('NFD').replace(/[̀-ͯ]/g, '');
      out += /^[ -~ -ÿ]+$/.test(base) ? base : ' ';
    }
  }
  return out.replace(/ {2,}/g, ' ').trim();
}

/** "QRR" for a QR-IBAN, "SCOR" for an RF reference, else "NON". */
export function swissQrReferenceType(input: Pick<SwissQrBillInput, 'account' | 'reference'>): SwissQrReferenceType {
  if (isQrIban(input.account)) return 'QRR';
  return input.reference?.trim() ? 'SCOR' : 'NON';
}

const LIMITS = { name: 70, street: 70, buildingNumber: 16, postalCode: 16, town: 35 } as const;

function checkAddress(address: SwissQrAddress, prefix: string, errors: SwissQrBillError[]): void {
  if (!address.name?.trim() || !address.postalCode?.trim() || !address.town?.trim()) {
    errors.push({ code: 'address_incomplete', field: prefix });
  }
  if (!/^[A-Z]{2}$/.test(address.country ?? '')) errors.push({ code: 'country_invalid', field: `${prefix}.country` });
  for (const key of Object.keys(LIMITS) as (keyof typeof LIMITS)[]) {
    const value = address[key] ?? '';
    if (value.length > LIMITS[key]) errors.push({ code: 'field_too_long', field: `${prefix}.${key}` });
    if (!ALLOWED_CHARS.test(value) || /[\r\n]/.test(value)) {
      errors.push({ code: 'invalid_characters', field: `${prefix}.${key}` });
    }
  }
}

/** Every rule of the guidelines the input breaks; empty when it can be printed. */
export function validateSwissQrBill(input: SwissQrBillInput): SwissQrBillError[] {
  const errors: SwissQrBillError[] = [];
  const account = compact(input.account ?? '');
  if (!/^(CH|LI)/.test(account)) errors.push({ code: 'account_country', field: 'account' });
  else if (!isSwissQrAccount(account)) errors.push({ code: 'account_invalid', field: 'account' });

  if (input.currency !== 'CHF' && input.currency !== 'EUR') errors.push({ code: 'currency', field: 'currency' });
  if (input.amount != null) {
    const cents = Math.round(input.amount * 100);
    if (!Number.isFinite(input.amount) || cents < 1 || cents > 99_999_999_999) {
      errors.push({ code: 'amount_range', field: 'amount' });
    }
  }

  checkAddress(input.creditor, 'creditor', errors);
  if (input.debtor) checkAddress(input.debtor, 'debtor', errors);

  const reference = (input.reference ?? '').replace(/\s+/g, '').toUpperCase();
  if (isQrIban(account)) {
    if (!reference) errors.push({ code: 'qr_iban_needs_qrr', field: 'reference' });
    else if (!isValidQrReference(reference)) errors.push({ code: 'reference_invalid', field: 'reference' });
    if (input.currency !== 'CHF') errors.push({ code: 'qrr_needs_chf', field: 'currency' });
  } else if (reference) {
    if (isValidQrReference(reference)) errors.push({ code: 'qrr_needs_qr_iban', field: 'reference' });
    else if (reference.length < 5 || reference.length > 25 || !isValidCreditorReference(reference)) {
      errors.push({ code: 'reference_invalid', field: 'reference' });
    }
  }

  const message = input.message ?? '';
  const billing = input.billingInformation ?? '';
  if (message.length + billing.length > 140) {
    errors.push({ code: 'additional_information_too_long', field: 'message' });
  }
  for (const [field, value] of [['message', message], ['billingInformation', billing]] as const) {
    if (!ALLOWED_CHARS.test(value) || /[\r\n]/.test(value)) errors.push({ code: 'invalid_characters', field });
  }
  const schemes = input.alternativeSchemes ?? [];
  if (schemes.length > 2) errors.push({ code: 'field_too_long', field: 'alternativeSchemes' });
  schemes.forEach((s, i) => {
    if (s.length > 100) errors.push({ code: 'field_too_long', field: `alternativeSchemes.${i}` });
    if (!ALLOWED_CHARS.test(s) || /[\r\n]/.test(s)) errors.push({ code: 'invalid_characters', field: `alternativeSchemes.${i}` });
  });

  if (errors.length === 0 && buildPayload(input).length > SWISS_QR_MAX_PAYLOAD) {
    errors.push({ code: 'payload_too_long', field: 'payload' });
  }
  return errors;
}

const addressLines = (a: SwissQrAddress | null | undefined): string[] =>
  a
    ? ['S', a.name.trim(), a.street?.trim() ?? '', a.buildingNumber?.trim() ?? '', a.postalCode.trim(), a.town.trim(), a.country]
    : ['', '', '', '', '', '', ''];

function buildPayload(input: SwissQrBillInput): string {
  const account = compact(input.account);
  const type = swissQrReferenceType(input);
  const reference = type === 'NON' ? '' : (input.reference ?? '').replace(/\s+/g, '').toUpperCase();
  const lines = [
    'SPC',
    '0200',
    '1',
    account,
    ...addressLines(input.creditor),
    // Ultimate creditor (status X): "must not be filled", only the separators.
    ...addressLines(null),
    input.amount != null ? (Math.round(input.amount * 100) / 100).toFixed(2) : '',
    input.currency,
    ...addressLines(input.debtor),
    type,
    reference,
    input.message?.trim() ?? '',
    'EPD',
  ];
  // Status A lines (chapter 4.1.4) are left out when unused; billing
  // information has to stay as an empty line when an alternative procedure follows.
  const schemes = (input.alternativeSchemes ?? []).filter((s) => s.trim());
  const billing = input.billingInformation?.trim() ?? '';
  if (billing || schemes.length) lines.push(billing);
  lines.push(...schemes);
  return lines.join('\n');
}

/**
 * The Swiss QR Code text (LF separated, no separator after the last line),
 * or null when the input breaks a rule; `validateSwissQrBill` says which.
 */
export function swissQrBillPayload(input: SwissQrBillInput): string | null {
  return validateSwissQrBill(input).length === 0 ? buildPayload(input) : null;
}

/** "CH44 3199 9123 0008 8901 2", chapter 3.5.2. */
export function formatSwissQrAccount(account: string): string {
  return compact(account).replace(/(.{4})(?=.)/g, '$1 ');
}

/** QRR in 2 + 5×5 digits, an RF reference in blocks of 4 (chapter 3.5.2). */
export function formatSwissQrReference(reference: string): string {
  const ref = reference.replace(/\s+/g, '').toUpperCase();
  if (/^\d{27}$/.test(ref)) return `${ref.slice(0, 2)} ${ref.slice(2).replace(/(\d{5})(?=\d)/g, '$1 ')}`;
  return ref.replace(/(.{4})(?=.)/g, '$1 ');
}

/** "1 949.75": a space between thousands and two decimals (chapter 3.5.3). */
export function formatSwissQrAmount(amount: number): string {
  const [whole, cents] = (Math.round(amount * 100) / 100).toFixed(2).split('.');
  return `${whole!.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}.${cents}`;
}

export type SwissQrLanguage = 'de' | 'fr' | 'it' | 'rm' | 'en';

export interface SwissQrLabels {
  paymentPart: string;
  receipt: string;
  account: string;
  reference: string;
  additionalInformation: string;
  payableBy: string;
  payableByBlank: string;
  currency: string;
  amount: string;
  acceptancePoint: string;
  separate: string;
}

/** Annex C, word for word: the slip may only use these headings. */
export const SWISS_QR_LABELS: Record<SwissQrLanguage, SwissQrLabels> = {
  de: {
    paymentPart: 'Zahlteil',
    receipt: 'Empfangsschein',
    account: 'Konto / Zahlbar an',
    reference: 'Referenz',
    additionalInformation: 'Zusätzliche Informationen',
    payableBy: 'Zahlbar durch',
    payableByBlank: 'Zahlbar durch (Name/Adresse)',
    currency: 'Währung',
    amount: 'Betrag',
    acceptancePoint: 'Annahmestelle',
    separate: 'Vor der Einzahlung abzutrennen',
  },
  fr: {
    paymentPart: 'Section paiement',
    receipt: 'Récépissé',
    account: 'Compte / Payable à',
    reference: 'Référence',
    additionalInformation: 'Informations supplémentaires',
    payableBy: 'Payable par',
    payableByBlank: 'Payable par (nom/adresse)',
    currency: 'Monnaie',
    amount: 'Montant',
    acceptancePoint: 'Point de dépôt',
    separate: 'A détacher avant le versement',
  },
  it: {
    paymentPart: 'Sezione pagamento',
    receipt: 'Ricevuta',
    account: 'Conto / Pagabile a',
    reference: 'Riferimento',
    additionalInformation: 'Informazioni supplementari',
    payableBy: 'Pagabile da',
    payableByBlank: 'Pagabile da (nome/indirizzo)',
    currency: 'Valuta',
    amount: 'Importo',
    acceptancePoint: 'Punto di accettazione',
    separate: 'Da staccare prima del versamento',
  },
  rm: {
    paymentPart: 'Part da pajament',
    receipt: 'Quittanza',
    account: 'Conto / Da pajar a',
    reference: 'Referenza',
    additionalInformation: 'Infurmaziuns supplementaras',
    payableBy: 'Da pajar da',
    payableByBlank: 'Da pajar da (num/adressa)',
    currency: 'Valuta',
    amount: 'Import',
    acceptancePoint: 'Post da recepziun',
    separate: 'Da distatgar avant che pajar',
  },
  en: {
    paymentPart: 'Payment part',
    receipt: 'Receipt',
    account: 'Account / Payable to',
    reference: 'Reference',
    additionalInformation: 'Additional information',
    payableBy: 'Payable by',
    payableByBlank: 'Payable by (name/address)',
    currency: 'Currency',
    amount: 'Amount',
    acceptancePoint: 'Acceptance point',
    separate: 'Separate before paying in',
  },
};

/**
 * "Musterstrasse 12a" → street "Musterstrasse", building number "12a", for
 * the structured address v2.4 requires. Addresses are stored as one line;
 * one that does not end in a number stays whole in the street element.
 */
export function splitSwissStreet(line: string | null | undefined): { street: string; buildingNumber: string } {
  const value = (line ?? '').trim();
  const m = /^(.*\S)\s+(\d+\s?[a-zA-Z]?(?:[/-]\d+[a-zA-Z]?)?)$/.exec(value);
  return m && m[2]!.length <= 16 ? { street: m[1]!, buildingNumber: m[2]! } : { street: value, buildingNumber: '' };
}

/**
 * An address as the slip prints it: name, street and number, postal code and
 * town. The country code goes in front of the postal code for anyone outside
 * Switzerland, Liechtenstein included (chapter 3.5.4).
 */
export function swissQrAddressLines(address: SwissQrAddress): string[] {
  const street = [address.street?.trim(), address.buildingNumber?.trim()].filter(Boolean).join(' ');
  const prefix = address.country === 'CH' ? '' : `${address.country}-`;
  return [address.name.trim(), street, `${prefix}${address.postalCode.trim()} ${address.town.trim()}`].filter(Boolean);
}

/** The printed texts of the payment part and receipt, matching what the QR code holds. */
export interface SwissQrSlipTexts {
  labels: SwissQrLabels;
  account: string;
  creditor: string[];
  reference: string | null;
  message: string | null;
  currency: SwissQrCurrency;
  /** Null = the payer writes the amount in a blank box. */
  amount: string | null;
  /** Null = "Payable by (name/address)" with a blank box. */
  debtor: string[] | null;
}

export function swissQrSlipTexts(input: SwissQrBillInput, language: SwissQrLanguage): SwissQrSlipTexts {
  const reference = swissQrReferenceType(input) === 'NON' ? null : (input.reference ?? '').trim();
  return {
    labels: SWISS_QR_LABELS[language],
    account: formatSwissQrAccount(input.account),
    creditor: swissQrAddressLines(input.creditor),
    reference: reference ? formatSwissQrReference(reference) : null,
    message: input.message?.trim() || null,
    currency: input.currency,
    amount: input.amount != null ? formatSwissQrAmount(input.amount) : null,
    debtor: input.debtor ? swissQrAddressLines(input.debtor) : null,
  };
}

/** The slip's language for a document language; English for anything the guidelines don't cover. */
export function swissQrLanguage(language: string | null | undefined): SwissQrLanguage {
  const lang = (language ?? '').toLowerCase().slice(0, 2);
  return lang === 'de' || lang === 'fr' || lang === 'it' || lang === 'rm' ? lang : 'en';
}
