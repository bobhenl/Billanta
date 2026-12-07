/**
 * Languages a document (invoice, proforma, credit note, quote) can be
 * printed in. Separate from the app's UI locales: a German company may use
 * the Czech UI and still issue German invoices, and every document language
 * has its own PDF labels and e-mail wording in the backend.
 *
 * Some countries require the local language on the invoice (FR: CGI
 * art. 289 and the Toubon law, BG, SI, HR, PT, RO: see each pack's
 * `invoice.language`). Japanese and Thai print in their own embedded fonts
 * (apps/backend/assets/fonts). Arabic is not here: it needs right-to-left
 * layout the PDF renderer does not have.
 */
import { countryPack } from './countries/index.js';
import { isActiveCountry } from './tenant-country.js';

export const DOCUMENT_LANGUAGES = ['cs', 'sk', 'en', 'de', 'pl', 'fr', 'es', 'it', 'nl', 'pt', 'hu', 'ro', 'uk', 'bg', 'sl', 'hr', 'ja', 'th'] as const;
export type DocumentLanguage = (typeof DOCUMENT_LANGUAGES)[number];

export function isDocumentLanguage(value: unknown): value is DocumentLanguage {
  return typeof value === 'string' && (DOCUMENT_LANGUAGES as readonly string[]).includes(value);
}

/** A stored language as a document language; anything unknown (old rows, typos) is Czech, as before. */
export function documentLanguageOf(value: string | null | undefined): DocumentLanguage {
  const code = value?.trim().toLowerCase();
  return isDocumentLanguage(code) ? code : 'cs';
}

/** Each language in its own name, for pickers: a German reads "Deutsch" whatever the UI language is. */
export const DOCUMENT_LANGUAGE_NAMES: Record<DocumentLanguage, string> = {
  cs: 'Čeština',
  sk: 'Slovenčina',
  en: 'English',
  de: 'Deutsch',
  pl: 'Polski',
  fr: 'Français',
  es: 'Español',
  it: 'Italiano',
  nl: 'Nederlands',
  pt: 'Português',
  hu: 'Magyar',
  ro: 'Română',
  uk: 'Українська',
  bg: 'Български',
  sl: 'Slovenščina',
  hr: 'Hrvatski',
  ja: '日本語',
  th: 'ไทย',
};

/**
 * Intl tag for numbers and dates on the document. English is en-GB (day
 * before month), Portuguese is pt-PT and Dutch nl-NL: the countries whose
 * invoices these are, not the bigger markets of the same language.
 */
export const DOCUMENT_INTL_LOCALE: Record<DocumentLanguage, string> = {
  cs: 'cs-CZ',
  sk: 'sk-SK',
  en: 'en-GB',
  de: 'de-DE',
  pl: 'pl-PL',
  fr: 'fr-FR',
  es: 'es-ES',
  it: 'it-IT',
  nl: 'nl-NL',
  pt: 'pt-PT',
  hu: 'hu-HU',
  ro: 'ro-RO',
  uk: 'uk-UA',
  bg: 'bg-BG',
  sl: 'sl-SI',
  hr: 'hr-HR',
  ja: 'ja-JP',
  // Thai dates print in the Buddhist era (2569 for 2026), as Thai invoices do.
  th: 'th-TH',
};

/**
 * The site locale for links printed on or sent with a document (the
 * invoice web page, the footer credit). Only cs, sk and en are routed in
 * every deployment (the other UI locales are behind a flag), so any other
 * document language links to the English page.
 */
export function documentSiteLocale(lang: string | null | undefined): 'cs' | 'sk' | 'en' {
  const code = documentLanguageOf(lang);
  return code === 'cs' || code === 'sk' ? code : 'en';
}

/** Countries without a pack whose language a document speaks. */
const NON_PACK_COUNTRY_LANGUAGE: Record<string, DocumentLanguage> = { UA: 'uk' };

/**
 * The language a company of `country` issues in when it has not picked one:
 * the pack's `invoice.language.default` (CH German, LU French…), English
 * where it has none. Belgium has none on purpose: the required language
 * (nl, fr or de) depends on the region of the seller's seat, which we do
 * not know.
 */
export function countryDocumentLanguage(country: string | null | undefined): DocumentLanguage {
  const code = (country ?? '').trim().toUpperCase();
  if (isActiveCountry(code)) return code === 'SK' ? 'sk' : 'cs';
  const fromPack = countryPack(code)?.invoice.language?.default;
  if (isDocumentLanguage(fromPack)) return fromPack;
  return NON_PACK_COUNTRY_LANGUAGE[code] ?? 'en';
}
