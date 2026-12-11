import { isValidIban } from './bank-account-validator.js';
import { countryFeatures, hasSwissQrBill, isLegacyCountry, paymentQrSchemeFor, smallBusinessNote } from './country-profile.js';
import { countryPack } from './countries/index.js';
import { fiInvoiceReference, fiRfReference, fiVirtualBarcode, formatFiReference, type FiReferenceKind } from './countries/fi/payments.js';
import type { PaymentQrScheme, PaymentQrSchemeInput } from './payment-qr-scheme.js';
import { isEuCountry } from './vat-status.js';

/**
 * Settings → Country and documents: the country-dependent features a company
 * may switch on or off itself. The country pack gives the default; a stored
 * value (`tenants.country_prefs`, null or missing = the default) overrides it.
 * The backend reads these where it renders (PDF, e-mail, public page) and the
 * dashboard where it offers things, so both go through the helpers below.
 */
export interface CountryPrefs {
  /** The payment code on invoices (SPAYD / PAY by square, EPC, Swiss QR-bill). */
  paymentQr?: boolean | null;
  /** The "not a VAT payer" line a company may leave out. A note the law asks for stays. */
  taxStatusNote?: boolean | null;
  /** The e-invoice attached to invoice e-mails; 'none' = no e-invoice. */
  einvoiceFormat?: EInvoiceFormat | 'none' | null;
  /** Fakturoid, iDoklad, Herohero… in the import and payout pages outside CZ / SK, or hidden at home. */
  czSkApps?: boolean | null;
  /** The register the customer search starts with (contacts COMPANY_REGISTRIES); null = automatic. */
  customerRegistry?: string | null;
  /** FI: the national viitenumero or the RF reference on every invoice; null = by currency and buyer. */
  fiReference?: FiReferenceKind | null;
}

/** E-invoice files the backend can attach to an e-mail. */
export const EINVOICE_FORMATS = ['isdoc', 'ubl', 'xrechnung'] as const;
export type EInvoiceFormat = (typeof EINVOICE_FORMATS)[number];

const isFormat = (v: unknown): v is EInvoiceFormat => typeof v === 'string' && (EINVOICE_FORMATS as readonly string[]).includes(v);
const flag = (v: unknown): boolean | null => (typeof v === 'boolean' ? v : null);

/** The stored jsonb with unknown keys and wrong types dropped (it is untrusted shape-wise). */
export function countryPrefsOf(stored: unknown): CountryPrefs {
  const s = stored && typeof stored === 'object' && !Array.isArray(stored) ? (stored as Record<string, unknown>) : {};
  const format = s.einvoiceFormat;
  const registry = typeof s.customerRegistry === 'string' && /^[A-Za-z]{2,8}$/.test(s.customerRegistry) ? s.customerRegistry : null;
  return {
    paymentQr: flag(s.paymentQr),
    taxStatusNote: flag(s.taxStatusNote),
    einvoiceFormat: format === 'none' || isFormat(format) ? format : null,
    czSkApps: flag(s.czSkApps),
    customerRegistry: registry,
    fiReference: s.fiReference === 'national' || s.fiReference === 'rf' ? s.fiReference : null,
  };
}

const upper = (code: string | null | undefined) => (code ?? '').trim().toUpperCase();

// SEPA credit transfers in euro reach these countries, so an EPC code works for them even where the pack lists none.
const SEPA_EXTRA = new Set(['IS', 'NO', 'LI', 'CH', 'GB', 'MC', 'SM', 'AD', 'VA']);
const inSepa = (code: string) => isEuCountry(code) || SEPA_EXTRA.has(code);

/** Whether a payment code is printed when the company has not chosen: the pack's own codes. */
export function paymentQrDefault(country: string | null | undefined): boolean {
  // No country known (an older backend's public page): CZ / SK rules, as in paymentQrSchemeFor.
  const code = upper(country);
  return !code || countryFeatures(code).paymentQr;
}

/**
 * Whether the company can have a payment code at all: the pack lists one, or
 * the country is in SEPA, where an EPC code works for a euro invoice. JP or
 * AU have none we can print, so the setting is not offered there.
 */
export function paymentQrAvailable(country: string | null | undefined): boolean {
  const code = upper(country);
  return paymentQrDefault(code) || inSepa(code);
}

/** Whether invoices carry a payment code: the company's choice, else the pack's default. */
export function paymentQrOn(country: string | null | undefined, prefs: CountryPrefs | null | undefined): boolean {
  if (!paymentQrAvailable(country)) return false;
  return prefs?.paymentQr ?? paymentQrDefault(country);
}

/**
 * The payment code an invoice gets with the company's choice applied:
 * `paymentQrSchemeFor` when it is on, plus an EPC code for a euro invoice to
 * an IBAN in a SEPA country whose pack lists no code (SE, PL, NO…), which the
 * company switched on itself. Null when it is off.
 */
export function paymentQrSchemeWith(
  country: string | null | undefined,
  prefs: CountryPrefs | null | undefined,
  input: PaymentQrSchemeInput
): PaymentQrScheme | 'epc' | null {
  if (!paymentQrOn(country, prefs)) return null;
  const scheme = paymentQrSchemeFor(country, input);
  if (scheme || hasSwissQrBill(country)) return scheme;
  if (prefs?.paymentQr !== true || !inSepa(upper(country))) return null;
  return input.currency.trim().toUpperCase() === 'EUR' && isValidIban(input.payeeIban) ? 'epc' : null;
}

/** Whether a CH / LI invoice carries the QR-bill: the pack's slip, unless the company switched payment codes off. */
export function swissQrBillOn(country: string | null | undefined, prefs: CountryPrefs | null | undefined): boolean {
  return hasSwissQrBill(country) && paymentQrOn(country, prefs);
}

/**
 * Whether the company may drop the "not a VAT payer" line. Only the plain
 * statement is optional (CZ / SK "Neplátce DPH", "Not registered for GST"); a
 * pack's small-business note (DE § 19 UStG, FR art. 293 B) is the reason the
 * invoice charges no VAT and stays. No line at all for US sales tax or HK.
 */
export function taxStatusNoteOptional(country: string | null | undefined): boolean {
  const code = upper(country);
  if (isLegacyCountry(code)) return true;
  const pack = countryPack(code);
  if (!pack || pack.indirectTax.kind === 'sales_tax' || pack.indirectTax.kind === 'none') return false;
  return !smallBusinessNote(code, 'en');
}

/** Whether the optional "not a VAT payer" line is printed; on unless the company switched it off. */
export function taxStatusNoteOn(country: string | null | undefined, prefs: CountryPrefs | null | undefined): boolean {
  return !taxStatusNoteOptional(country) || (prefs?.taxStatusNote ?? true);
}

/**
 * The e-invoice formats a company of this country can attach: ISDOC for CZ / SK
 * only (Czech tax fields), XRechnung for Germany only, UBL (Peppol BIS
 * Billing 3.0) everywhere.
 */
export function einvoiceFormatsFor(country: string | null | undefined): EInvoiceFormat[] {
  const code = upper(country);
  const features = countryFeatures(code);
  return [...(features.isdoc ? (['isdoc'] as const) : []), ...(features.xrechnung ? (['xrechnung'] as const) : []), 'ubl'];
}

// The pack's e-invoicing formats our UBL file meets (EN 16931 / Peppol BIS 3.0).
const UBL_LIKE = new Set(['peppol_bis', 'ubl', 'en16931']);

/**
 * The format used when the company has not chosen: ISDOC in CZ / SK (as
 * before), XRechnung in Germany, UBL where the pack's e-invoicing takes
 * Peppol BIS or plain UBL, else none (JP, AU and others use their own
 * Peppol variant or national formats).
 */
export function defaultEinvoiceFormat(country: string | null | undefined): EInvoiceFormat | null {
  const code = upper(country);
  const features = countryFeatures(code);
  if (features.isdoc) return 'isdoc';
  if (features.xrechnung) return 'xrechnung';
  const formats = countryPack(code)?.einvoicing.flatMap((m) => m.formats) ?? [];
  return formats.some((f) => UBL_LIKE.has(f)) ? 'ubl' : null;
}

/** The e-invoice format in use: the company's choice when the country allows it, else the default; null = none. */
export function einvoiceFormatOf(country: string | null | undefined, prefs: CountryPrefs | null | undefined): EInvoiceFormat | null {
  const chosen = prefs?.einvoiceFormat;
  if (chosen === 'none') return null;
  if (chosen && einvoiceFormatsFor(country).includes(chosen)) return chosen;
  return defaultEinvoiceFormat(country);
}

/** Whether the Czech and Slovak apps (Fakturoid, iDoklad… and Herohero, Forendors) are offered. */
export function czSkAppsOn(country: string | null | undefined, prefs: CountryPrefs | null | undefined): boolean {
  return prefs?.czSkApps ?? countryFeatures(upper(country)).czSkImportSources;
}

/**
 * The payment reference an invoice of a Finnish company carries (viitenumero
 * or RF, derived from the invoice number), null for every other country and
 * for a number with too few digits. Finnish banks expect one on every bank
 * transfer, so it is not a setting that can be switched off.
 */
export function finnishReferenceFor(
  country: string | null | undefined,
  prefs: CountryPrefs | null | undefined,
  input: { invoiceNumber: string | null | undefined; currency: string; buyerCountry?: string | null }
): { kind: FiReferenceKind; reference: string } | null {
  if (upper(country) !== 'FI' || !input.invoiceNumber) return null;
  return fiInvoiceReference({
    invoiceNumber: input.invoiceNumber,
    currency: input.currency,
    buyerCountry: input.buyerCountry,
    preference: prefs?.fiReference ?? null,
  });
}

/**
 * What a Finnish invoice prints for the payment: the reference, grouped for
 * reading, and the virtual barcode (pankkiviivakoodi) the payer types or
 * pastes into the bank. The barcode is only for a euro amount still to pay
 * to a Finnish IBAN, the only case the Finanssiala format covers.
 * `creditorReference` is the same reference in RF form, the only kind the
 * EPC QR code's structured field takes (a national one converts losslessly).
 */
export function finnishPaymentFor(
  country: string | null | undefined,
  prefs: CountryPrefs | null | undefined,
  input: {
    invoiceNumber: string | null | undefined;
    currency: string;
    buyerCountry?: string | null;
    iban?: string | null;
    amountDue: number;
    dueDate?: string | null;
  }
): { kind: FiReferenceKind; reference: string; display: string; creditorReference: string | null; virtualBarcode: string | null } | null {
  const ref = finnishReferenceFor(country, prefs, input);
  if (!ref) return null;
  const virtualBarcode =
    input.currency.toUpperCase() === 'EUR' && input.iban && input.amountDue > 0
      ? fiVirtualBarcode({ iban: input.iban, amount: input.amountDue, reference: ref.reference, dueDate: input.dueDate ?? null })
      : null;
  const creditorReference = ref.kind === 'rf' ? ref.reference : fiRfReference(ref.reference);
  return { ...ref, display: formatFiReference(ref.reference), creditorReference, virtualBarcode };
}
