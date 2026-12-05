/**
 * EPC QR code ("GiroCode", "SEPA QR") for a SEPA credit transfer, as defined
 * in EPC069-12 "Quick Response Code: Guidelines to Enable Data Capture for
 * the Initiation of a SEPA Credit Transfer", version 2.1
 * (https://www.europeanpaymentscouncil.eu/document-library/guidance-documents/quick-response-code-guidelines-enable-data-capture-initiation).
 * Banking apps across the euro area read it; it is what a non-CZ/SK company
 * invoicing in EUR gets instead of SPAYD.
 *
 * The payload is plain text, one element per line (LF):
 *   BCD / 002 / 1 (UTF-8) / SCT / BIC / name / IBAN / EUR<amount> / purpose /
 *   structured reference / unstructured remittance / information.
 * Version 002 makes the BIC optional inside the EEA. A structured creditor
 * reference (ISO 11649 "RF…") and free text are mutually exclusive.
 */
import { isValidIban } from './bank-account-validator.js';

export interface EpcQrInput {
  /** Beneficiary name, max 70 characters. */
  name: string;
  iban: string;
  bic?: string | null;
  /** Amount in EUR, 0.01 to 999 999 999.99; omitted = the payer types it. */
  amount?: number | null;
  /** ISO 11649 creditor reference (RF + 2 check digits + up to 21 characters). */
  reference?: string | null;
  /** Free remittance text, max 140 characters; used when there is no reference. */
  text?: string | null;
}

const compact = (v: string) => v.replace(/\s+/g, '').toUpperCase();

/** ISO 11649 creditor reference: RF, two check digits, 1–21 alphanumerics, mod-97 = 1. */
export function isValidCreditorReference(value: string): boolean {
  const ref = compact(value);
  return /^RF\d{2}[A-Z0-9]{1,21}$/.test(ref) && mod97(ref.slice(4) + ref.slice(0, 4)) === 1;
}

function mod97(alnum: string): number {
  let rest = 0;
  for (const ch of alnum) {
    const n = ch >= 'A' ? String(ch.charCodeAt(0) - 55) : ch;
    for (const d of n) rest = (rest * 10 + Number(d)) % 97;
  }
  return rest;
}

// The standard allows UTF-8 but some older apps choke on line breaks inside an element.
const clean = (v: string, max: number) => v.replace(/[\r\n]+/g, ' ').trim().slice(0, max);

/**
 * The EPC QR text, or null when it cannot be built (invalid IBAN, amount out
 * of range). Trailing empty elements are dropped, as the guidelines allow.
 */
export function epcQrPayload(input: EpcQrInput): string | null {
  const iban = compact(input.iban);
  if (!isValidIban(iban)) return null;
  const name = clean(input.name, 70);
  if (!name) return null;
  let amount = '';
  if (input.amount != null) {
    if (!Number.isFinite(input.amount) || input.amount < 0.01 || input.amount > 999_999_999.99) return null;
    amount = `EUR${(Math.round(input.amount * 100) / 100).toFixed(2)}`;
  }
  const bic = input.bic ? compact(input.bic) : '';
  if (bic && !/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(bic)) return null;
  const reference = input.reference && isValidCreditorReference(input.reference) ? compact(input.reference) : '';
  const text = reference ? '' : clean(input.text ?? '', 140);
  const lines = ['BCD', '002', '1', 'SCT', bic, name, iban, amount, '', reference, text];
  while (lines[lines.length - 1] === '') lines.pop();
  const payload = lines.join('\n');
  // EPC069-12 § 3.4: at most 331 bytes.
  return new TextEncoder().encode(payload).length <= 331 ? payload : null;
}
