/**
 * The company country a visitor picked on a public page (/pricing, the guest
 * invoice form), remembered in the browser so the next page starts there
 * instead of guessing from the language again. A convenience only: blocked
 * storage just means the guess.
 */
const KEY = 'billanta.publicCountry';

export function readPublicCountry(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function writePublicCountry(code: string) {
  try {
    localStorage.setItem(KEY, code.toUpperCase());
  } catch {
    // Private mode / blocked storage.
  }
}
