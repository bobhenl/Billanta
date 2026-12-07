import { COUNTRY_EVENT, cleanCountry, countryCookieString, readCountryCookie } from './marketing-country';

/**
 * The company country a visitor picked on a public page (the header picker,
 * /pricing, the guest invoice form), so the next page starts there instead of
 * guessing from the language again. Kept in the `billanta_country` cookie,
 * which the header picker reads too. A convenience only: blocked cookies just
 * mean the guess.
 */

// Where the pick lived before the header picker; read once so an earlier pick is not lost.
const LEGACY_KEY = 'billanta.publicCountry';

export function readPublicCountry(): string | null {
  try {
    const cookie = readCountryCookie(document.cookie);
    if (cookie) return cookie;
    return cleanCountry(localStorage.getItem(LEGACY_KEY));
  } catch {
    return null;
  }
}

export function writePublicCountry(code: string) {
  const value = cleanCountry(code);
  if (!value) return;
  try {
    document.cookie = countryCookieString(value, window.location.protocol === 'https:');
    localStorage.removeItem(LEGACY_KEY);
  } catch {
    // Private mode / blocked storage.
  }
  window.dispatchEvent(new CustomEvent<string>(COUNTRY_EVENT, { detail: value }));
}
