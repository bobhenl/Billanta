/**
 * The currencies a document can be issued in: every currency Billanta can
 * convert to a home currency. One list for the invoice editor, the backend
 * validation and the AI drafts.
 *
 * It is the union of
 *  - the ČNB daily list (CZK home, § 38 ZDPH), without the IMF's XDR;
 *  - the ECB euro reference rates (EUR home, and the cross rate for every
 *    other home currency, see apps/backend/src/exports/home-rates.ts);
 *  - the home currency of every country pack (AED, SAR, QAR… are on
 *    neither list: a CZ or SK company types the rate for them by hand).
 * Both lists checked 2026-12-07 (ČNB list of 2026-12-04, ECB of the same
 * week). BGN left both lists when Bulgaria adopted the euro (2026-01-01).
 * `invoice-currencies.test.ts` keeps the union and this literal equal.
 */
import { COUNTRY_PACKS } from './countries/index.js';

/** ČNB "kurzy devizového trhu", without XDR (a unit of account, not a currency). */
export const CNB_LIST_CURRENCIES = [
  'AUD', 'BRL', 'CAD', 'CHF', 'CNY', 'DKK', 'EUR', 'GBP', 'HKD', 'HUF', 'IDR', 'ILS', 'INR', 'ISK', 'JPY',
  'KRW', 'MXN', 'MYR', 'NOK', 'NZD', 'PHP', 'PLN', 'RON', 'SEK', 'SGD', 'THB', 'TRY', 'USD', 'ZAR',
] as const;

/** ECB euro foreign exchange reference rates. */
export const ECB_LIST_CURRENCIES = [
  'AUD', 'BRL', 'CAD', 'CHF', 'CNY', 'CZK', 'DKK', 'GBP', 'HKD', 'HUF', 'IDR', 'ILS', 'INR', 'ISK', 'JPY',
  'KRW', 'MXN', 'MYR', 'NOK', 'NZD', 'PHP', 'PLN', 'RON', 'SEK', 'SGD', 'THB', 'TRY', 'USD', 'ZAR',
] as const;

export const INVOICE_CURRENCIES = [
  'AED', 'AUD', 'BHD', 'BRL', 'CAD', 'CHF', 'CNY', 'CZK', 'DKK', 'EUR', 'GBP', 'HKD', 'HUF', 'IDR', 'ILS',
  'INR', 'ISK', 'JPY', 'KRW', 'MXN', 'MYR', 'NOK', 'NZD', 'OMR', 'PHP', 'PLN', 'QAR', 'RON', 'SAR', 'SEK',
  'SGD', 'THB', 'TRY', 'USD', 'ZAR',
] as const;
export type InvoiceCurrency = (typeof INVOICE_CURRENCIES)[number];

/** The union the list above must equal; computed for the test. */
export function convertibleCurrencies(): string[] {
  const packs = Object.values(COUNTRY_PACKS).map((p) => p.currency);
  return [...new Set<string>(['CZK', 'EUR', ...CNB_LIST_CURRENCIES, ...ECB_LIST_CURRENCIES, ...packs])].sort();
}

export function isInvoiceCurrency(value: unknown): value is InvoiceCurrency {
  return typeof value === 'string' && (INVOICE_CURRENCIES as readonly string[]).includes(value.trim().toUpperCase());
}

/**
 * ISO 4217 minor units of the currencies above that do not have two:
 * JPY, KRW and ISK none; BHD and OMR three. HUF has two in ISO 4217, but the
 * fillér was withdrawn in 1999 and forint amounts are written whole (the HU
 * pack uses 0 too), as CLDR's cash digits do.
 */
const MINOR_UNITS: Readonly<Record<string, number>> = { JPY: 0, KRW: 0, ISK: 0, HUF: 0, BHD: 3, OMR: 3 };

export function currencyMinorUnits(currency: string | null | undefined): number {
  return MINOR_UNITS[(currency ?? '').trim().toUpperCase()] ?? 2;
}

/**
 * The decimals to print an amount with: the currency's minor units, unless
 * the amount has cents a zero-decimal currency cannot show. Amounts are
 * stored with two decimals (VAT on 1 234 JPY at 21 % is 259.14), so such an
 * amount keeps them rather than printing a rounded figure that no longer
 * adds up.
 */
export function amountFractionDigits(amount: number, currency: string | null | undefined, minimum = currencyMinorUnits(currency)): number {
  if (minimum >= 2) return minimum;
  const factor = 10 ** minimum;
  return Math.abs(Math.round(amount * 100) - Math.round(amount * factor) * (100 / factor)) < 1e-6 ? minimum : 2;
}

/** "1815.00 CZK", "12345 JPY", "1.230 BHD": a plain amount for e-mails and messages. */
export function formatCurrencyAmount(amount: number, currency: string): string {
  return `${amount.toFixed(amountFractionDigits(amount, currency))} ${currency}`;
}

/** The currencies a picker lists first, in this order, after the home currency. */
export const COMMON_INVOICE_CURRENCIES = ['EUR', 'USD', 'GBP', 'CZK', 'PLN'] as const;

/**
 * The picker order: the home currency, the common ones, then the rest by
 * their name in `locale` (Intl.DisplayNames; the code where it has none).
 * A `current` value outside the list (an imported document in BGN) is kept
 * at the end so the form does not silently switch it.
 */
export function invoiceCurrencyOptions(home: string, locale: string, current?: string | null): string[] {
  const top = [...new Set([home.toUpperCase(), ...COMMON_INVOICE_CURRENCIES])];
  const name = currencyNamer(locale);
  const rest = INVOICE_CURRENCIES.filter((c) => !top.includes(c)).sort((a, b) => name(a).localeCompare(name(b), locale));
  const extra = current && !top.includes(current.toUpperCase()) && !isInvoiceCurrency(current) ? [current.toUpperCase()] : [];
  return [...top, ...rest, ...extra];
}

/** "EUR – euro", or the code alone when the runtime has no name for it. */
export function currencyOptionLabel(code: string, locale: string): string {
  const label = currencyNamer(locale)(code);
  return label === code ? code : `${code} – ${label}`;
}

function currencyNamer(locale: string): (code: string) => string {
  let names: Intl.DisplayNames | null = null;
  try {
    names = new Intl.DisplayNames([locale], { type: 'currency' });
  } catch {
    names = null;
  }
  return (code) => {
    try {
      return names?.of(code) ?? code;
    } catch {
      return code;
    }
  };
}
