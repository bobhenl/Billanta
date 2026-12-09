/**
 * The country the public site describes: which QR code, bank sync, tax forms,
 * currency and prices the examples show. Separate from the language, because a
 * German speaker may invoice from Austria and an English one from anywhere.
 *
 * Pure helpers only (no React, no packs), so the browser bundle stays small and
 * the node test runner can load them. Display only: the checkout price tier
 * always follows the company's registered country, never this.
 */

/** Set only when the visitor picks a country in the header, so a header guess never sticks. */
export const COUNTRY_COOKIE = 'billanta_country';

/** Fired on `window` after a pick, so every open picker and price list follows it. */
export const COUNTRY_EVENT = 'billanta:country';

import { intlLocale } from '../i18n/locales';

const ONE_YEAR = 60 * 60 * 24 * 365;

/** An ISO 3166-1 alpha-2 code in upper case, or null for anything else. */
export function cleanCountry(value: string | null | undefined): string | null {
  const code = value?.trim().toUpperCase() ?? '';
  return /^[A-Z]{2}$/.test(code) ? code : null;
}

export type CountrySource = 'cookie' | 'header' | 'locale';

/**
 * The country to show: the visitor's own pick first, then the country the
 * request came from (Cloudflare's `cf-ipcountry`), then the locale's default.
 * A value this deployment does not serve is skipped, never shown: a pick of a
 * country that has since closed, or a visitor from a country with no pack.
 */
export function resolveMarketingCountry(input: {
  cookie?: string | null;
  header?: string | null;
  localeDefault: string;
  supported: readonly string[];
}): { country: string; source: CountrySource } {
  const supported = new Set(input.supported.map((c) => c.toUpperCase()));
  const cookie = cleanCountry(input.cookie);
  if (cookie && supported.has(cookie)) return { country: cookie, source: 'cookie' };
  const header = cleanCountry(input.header);
  if (header && supported.has(header)) return { country: header, source: 'header' };
  return { country: input.localeDefault.toUpperCase(), source: 'locale' };
}

/** The cookie's value out of a `document.cookie` string. */
export function readCountryCookie(cookieHeader: string | null | undefined): string | null {
  for (const part of (cookieHeader ?? '').split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === COUNTRY_COOKIE) return cleanCountry(decodeURIComponent(rest.join('=')));
  }
  return null;
}

/** A `document.cookie` assignment for a pick, for a year, sent on every path. */
export function countryCookieString(code: string, secure: boolean): string {
  const value = cleanCountry(code);
  if (!value) throw new Error(`Not a country code: ${code}`);
  return `${COUNTRY_COOKIE}=${value}; Path=/; Max-Age=${ONE_YEAR}; SameSite=Lax${secure ? '; Secure' : ''}`;
}

/** Countries in the order of their names in `locale`; the server and the browser sort the picker alike. */
export function sortByName(countries: readonly string[], names: Readonly<Record<string, string>>, locale: string): string[] {
  return [...countries].sort((a, b) => (names[a] ?? a).localeCompare(names[b] ?? b, intlLocale(locale)));
}
