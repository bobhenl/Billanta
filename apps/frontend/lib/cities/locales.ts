/**
 * The one language each country's city pages are served in. A page exists in
 * that locale only; every other locale redirects to it. While the locale is
 * not enabled on the deployment (LOCALES), the country's cities are 404 and
 * stay out of the sitemap; they turn on by themselves once it is.
 *
 * - CY: English. Business with foreigners in Cyprus runs largely in English
 *   and the Tax Department publishes in English; there is no Greek locale.
 * - LU: French, the language of Luxembourg's legislation and of most of the
 *   tax administration's guidance. (No LU city passes 100,000 today.)
 * - CH: German here; a country module may pick another language per city
 *   (French for Geneva and Lausanne, see regions/ch.ts).
 */
export const COUNTRY_LOCALE: Readonly<Record<string, string>> = {
  AT: 'de',
  DE: 'de',
  CH: 'de',
  LI: 'de',
  LU: 'fr',
  NL: 'nl',
  GB: 'en',
  IE: 'en',
  MT: 'en',
  CY: 'en',
  US: 'en',
  CA: 'en',
  AU: 'en',
  NZ: 'en',
  SG: 'en',
  HK: 'en',
  SE: 'sv',
  DK: 'da',
  FI: 'fi',
  EE: 'et',
  LV: 'lv',
  LT: 'lt',
  JP: 'ja'
};
