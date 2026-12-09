/**
 * The body of the guest form's AI fill (POST /api/public/guest-invoice/ai).
 * The supplier's country and the page language go with the text, so the
 * backend reads it the way the dashboard AI would for a company there
 * (pack prompt, VIES or the country's register) instead of always as Czech.
 */
export function guestAiBody(text: string, vatPayer: boolean, country: string, locale: string): string {
  return JSON.stringify({ text, vatPayer, country: country.trim().toUpperCase(), locale });
}
