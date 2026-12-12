/**
 * Whose rules each public resource describes, for the hubs that fold the
 * Czech and Slovak material away for a visitor from another country
 * (components/country-resources.tsx). Pure data, safe for the browser bundle.
 *
 * - The glossary explains Czech and Slovak law only (lib/glossary.ts).
 * - Blog posts carry their own country (lib/blog-country.ts); the
 *   generated kinds are built from CZ / SK data and tagged CZ or SK.
 * - Calculators and guides are listed below. `intl` works for a business
 *   anywhere; the rest follow Czech or Slovak rules. The VAT, invoice
 *   requirements and tax calendar pages are CZ / SK here: a pack country has
 *   its own page of each, which the visitor's country box links instead.
 */

export type ResourceScope = 'intl' | 'CZ' | 'SK' | 'CZSK';

/** The two countries the site was written for. */
export const isHomeMarket = (code: string): boolean => code === 'CZ' || code === 'SK';

export const CALCULATOR_SCOPE: Readonly<Record<string, ResourceScope>> = {
  'self-employed-tax': 'CZ',
  'slovak-self-employed-tax': 'SK',
  'flat-tax': 'CZ',
  vat: 'CZSK',
  'minimum-advances': 'CZSK',
  'cnb-exchange-rates': 'CZ',
  'qr-payment': 'CZ',
  // ARES and RPO, and VIES for a VAT ID anywhere in the EU.
  'company-lookup': 'intl',
  iban: 'CZ',
  // Plain date arithmetic; the holidays are an extra.
  'due-date': 'intl',
  'tax-calendar': 'CZSK',
  'unreliable-vat-payer': 'CZ',
  'invoice-requirements': 'CZSK',
  'isdoc-viewer': 'CZSK'
};

export const GUIDE_SCOPE: Readonly<Record<string, ResourceScope>> = {
  'vat-return-control-statement': 'CZ',
  'identified-person': 'CZ',
  'e-invoicing-slovakia-2027': 'SK',
  // General principles, then one page per country.
  'crypto-tax': 'intl',
  // The VAT notes switch to the visitor's country, generic outside CZ and SK.
  'invoicing-by-profession': 'intl',
  'eet-2027': 'CZ'
};

/** Whether a calculator or guide slug is about Czech or Slovak rules. A slug missing here counts as one. */
export function isHomeMarketResource(scopes: Readonly<Record<string, ResourceScope>>, slug: string): boolean {
  return (scopes[slug] ?? 'CZSK') !== 'intl';
}
