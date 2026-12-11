import { isValidIban, normalizeIban } from '../../bank-account-validator.js';
import { isValidCreditorReference } from '../../epc-qr.js';
import { creditorReferenceFrom } from '../../swiss-qr-bill.js';
import { isValidFiReference, makeFiReference } from './ids.js';

/**
 * Finnish payment helpers: the reference printed on an invoice and the
 * virtual bank barcode (virtuaaliviivakoodi). Offline computation only.
 *
 * Sources:
 * - Finanssiala, "Bank Bar Code Guide" v5.3 (barcode versions 4 and 5, the
 *   RF reference in version 5, Code 128 test vectors):
 *   https://www.finanssiala.fi/wp-content/uploads/2021/03/Bank_bar_code_guide.pdf
 *   (Finnish: https://www.finanssiala.fi/wp-content/uploads/2021/03/Pankkiviivakoodi-opas.pdf)
 * - ISO 11649 creditor reference (RF), the same algorithm as the Swiss QR-bill.
 */

/** Which reference the invoice carries: the national viitenumero or the international RF. */
export type FiReferenceKind = 'national' | 'rf';

const digitsOnly = (v: string) => v.replace(/\D+/g, '');

/**
 * A viitenumero built from the invoice number: its digits without leading
 * zeros, the last 19 kept so the running number survives a long series
 * prefix, plus the 7-3-1 check digit. Null when fewer than 3 significant
 * digits are left, because the reference rules need a base of 3–19 digits.
 */
export function fiReferenceFromInvoiceNumber(invoiceNumber: string): string | null {
  const base = digitsOnly(invoiceNumber).slice(-19).replace(/^0+/, '');
  if (base.length < 3) return null;
  return makeFiReference(base);
}

/**
 * RF reference with the national reference as its body. This is the form
 * the guide uses (national 9991 gives RF04 9991), so a payer's bank can show
 * the same digits either way.
 */
export function fiRfReference(national: string): string | null {
  const ref = digitsOnly(national);
  if (!isValidFiReference(ref)) return null;
  return creditorReferenceFrom(ref);
}

/**
 * The reference an FI invoice carries. Unless the seller picked one, a
 * domestic EUR invoice gets the national reference Finnish banks are used to;
 * anything else gets RF, which SEPA banks abroad understand.
 */
export function fiInvoiceReference(input: {
  invoiceNumber: string;
  currency: string;
  buyerCountry?: string | null;
  preference?: FiReferenceKind | null;
}): { kind: FiReferenceKind; reference: string } | null {
  const national = fiReferenceFromInvoiceNumber(input.invoiceNumber);
  if (!national) return null;
  const domestic = input.currency.toUpperCase() === 'EUR' && (!input.buyerCountry || input.buyerCountry.toUpperCase() === 'FI');
  const kind = input.preference ?? (domestic ? 'national' : 'rf');
  if (kind === 'national') return { kind, reference: national };
  const rf = fiRfReference(national);
  return rf ? { kind, reference: rf } : null;
}

/**
 * Printed form: the national reference in groups of five from the right
 * ("69 87567 20834 35364"), RF in groups of four from the left
 * ("RF09 8685 1625 9619 897"), as in the guide's examples.
 */
export function formatFiReference(reference: string): string {
  const v = reference.replace(/\s+/g, '').toUpperCase();
  if (v.startsWith('RF')) return v.replace(/(.{4})(?=.)/g, '$1 ');
  return v.replace(/\B(?=(\d{5})+(?!\d))/g, ' ');
}

/**
 * Euros (6) and cents (2). The guide fills the field with zeros when the
 * amount does not fit (over 999 999.99), so the payer types it in.
 */
function amountField(amount: number): string | null {
  if (!Number.isFinite(amount) || amount < 0) return null;
  const cents = Math.round(amount * 100);
  if (cents > 99_999_999) return '00000000';
  return String(cents).padStart(8, '0');
}

/** YYMMDD, or 000000 when there is no due date. The barcode only knows the years 2000–2099. */
function dueDateField(dueDate: string | null | undefined): string | null {
  if (!dueDate) return '000000';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dueDate);
  if (!m || m[1]!.slice(0, 2) !== '20') return null;
  return `${m[1]!.slice(2)}${m[2]}${m[3]}`;
}

/**
 * The 54-digit virtual bank barcode (virtuaaliviivakoodi) a payer types or
 * pastes into their online bank. Version 4 carries a national reference,
 * version 5 an RF reference with a numeric body. Null when the account is not
 * a Finnish IBAN or the reference cannot be carried.
 *
 * v4: 4 + IBAN digits (16) + euros (6) + cents (2) + 000 + reference (20) + YYMMDD
 * v5: 5 + IBAN digits (16) + euros (6) + cents (2) + RF check (2) + RF body (21) + YYMMDD
 */
export function fiVirtualBarcode(input: {
  iban: string;
  amount: number;
  reference: string;
  dueDate?: string | null;
}): string | null {
  const iban = normalizeIban(input.iban);
  if (!iban.startsWith('FI') || !isValidIban(iban)) return null;
  const account = iban.slice(2);
  const amount = amountField(input.amount);
  const due = dueDateField(input.dueDate);
  if (amount === null || due === null) return null;
  const ref = input.reference.replace(/\s+/g, '').toUpperCase();
  if (ref.startsWith('RF')) {
    // Version 5 has room for digits only; a body with letters has no barcode.
    if (!isValidCreditorReference(ref) || !/^RF\d{2}\d{1,21}$/.test(ref)) return null;
    return `5${account}${amount}${ref.slice(2, 4)}${ref.slice(4).padStart(21, '0')}${due}`;
  }
  if (!isValidFiReference(ref)) return null;
  return `4${account}${amount}000${ref.padStart(20, '0')}${due}`;
}

/**
 * Code 128 check value of a barcode printed in character set C: start code C
 * (105) and each digit pair weighted by its position, mod 103. The guide lists
 * this value with every test vector, so it pins the digits down.
 */
export function code128cCheckValue(digits: string): number {
  if (!/^(\d\d)+$/.test(digits)) throw new Error('Code 128 C needs an even number of digits');
  let sum = 105;
  for (let i = 0; i < digits.length / 2; i++) sum += Number(digits.slice(i * 2, i * 2 + 2)) * (i + 1);
  return sum % 103;
}
