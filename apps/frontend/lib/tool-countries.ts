import {
  COUNTRY_TOOLS,
  countryToolAvailable,
  countryToolIndexable,
  countryToolLocales,
  enabledCountries,
  isLegacyCountry,
  parseCountryList,
  type CountryTool
} from '@faktur/cz-compliance';
import { INDEXED_LOCALES, LOCALE_INFO, type AppLocale } from '@/i18n/locales';

/**
 * Which countries the public calculators offer, and where their pages live.
 *
 * The list is never written out here: it is the country packs switched on by
 * EXTRA_COUNTRIES (the same runtime value the app and the backend read), so a
 * new pack shows up in every tool, the hub and the sitemap once it is enabled.
 * Czechia and Slovakia keep the original pages (`/calculators/vat`); every
 * other live country gets its own URL per tool, `/calculators/vat/gb`, with
 * server-rendered content of that country, so it can be indexed and linked
 * on its own instead of hiding behind a client-side switch.
 *
 * Because the value is read at run time, pages that list countries are
 * revalidated (see `revalidate` in the pages) rather than frozen at build.
 */

export type { CountryTool };
export { COUNTRY_TOOLS };

/** CZ, SK and the enabled pack countries, upper case. */
export function liveCountries(): string[] {
  return enabledCountries(parseCountryList(process.env.EXTRA_COUNTRIES));
}

/** The live countries that come from a pack (everything but CZ and SK). */
export function livePackCountries(): string[] {
  return liveCountries().filter((c) => !isLegacyCountry(c));
}

export function isLivePackCountry(code: string): boolean {
  return livePackCountries().includes(code.toUpperCase());
}

/** Today in Prague as an ISO day: the date the rates and deadlines are read for. */
export function toolToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Prague' }).format(new Date());
}

/** Locale-less path of a tool for a country: the original page for CZ / SK, `/calculators/<tool>/<cc>` for a pack. */
export function countryToolPath(tool: CountryTool, code: string): string {
  return isLegacyCountry(code) ? `/calculators/${tool}` : `/calculators/${tool}/${code.toLowerCase()}`;
}

/** Live pack countries that have a page for the tool (a calendar needs deadlines). */
export function toolCountries(tool: CountryTool, date: string = toolToday()): string[] {
  const year = Number(date.slice(0, 4));
  return livePackCountries().filter((c) => countryToolAvailable(tool, c, year));
}

/** The country's name in the UI language ("Spojené království"), from the browser-independent ICU data. */
export function countryName(code: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: 'region' }).of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}

/** English country names that take "the" inside a sentence ("Invoicing in the United States"). */
const EN_WITH_ARTICLE = new Set(['AE', 'BS', 'CF', 'CK', 'DO', 'FK', 'FO', 'GB', 'GM', 'KM', 'KY', 'MH', 'MV', 'NL', 'PH', 'SB', 'TC', 'US', 'VG', 'VI']);

/**
 * The name as it reads after a preposition: "the United States" in English,
 * the plain name otherwise (cs/sk/de/fr strings carry their own wording
 * around it). Not for a name standing alone, such as a breadcrumb rung, nor
 * at the start of a sentence.
 */
export function countryInText(code: string, locale: string, name: string = countryName(code, locale)): string {
  return locale === 'en' && EN_WITH_ARTICLE.has(code.toUpperCase()) ? `the ${name}` : name;
}

/**
 * Codes in the order a picker shows them: CZ and SK first, the rest by their
 * name in `locale`. With `homeFirst` false all by name, for the pages about
 * another country, which should not lead with Czechia and Slovakia.
 */
export function sortCountries(codes: readonly string[], locale: string, homeFirst = true): string[] {
  if (!homeFirst) return [...codes].sort((a, b) => countryName(a, locale).localeCompare(countryName(b, locale), locale));
  const legacy = codes.filter((c) => isLegacyCountry(c));
  const rest = codes
    .filter((c) => !isLegacyCountry(c))
    .sort((a, b) => countryName(a, locale).localeCompare(countryName(b, locale), locale));
  return [...legacy, ...rest];
}

/** One entry of the "Where is your business based?" picker; `href` null = switch in place (CZ / SK on the original page). */
export interface CountryOption {
  code: string;
  label: string;
  href: string | null;
}

/**
 * Picker options for a tool: CZ and SK switch the widget in place on the
 * original page (or lead back to it from a country page), the packs open
 * their own page. Empty when no pack country is live, so the widgets keep
 * their plain CZ / SK toggle.
 */
export function countryOptions(tool: CountryTool, locale: string, onOriginalPage: boolean): CountryOption[] {
  const packs = toolCountries(tool);
  if (packs.length === 0) return [];
  return sortCountries(['CZ', 'SK', ...packs], locale, onOriginalPage).map((code) => ({
    code,
    label: countryName(code, locale),
    href: isLegacyCountry(code) ? (onOriginalPage ? null : `/calculators/${tool}?country=${code.toLowerCase()}`) : countryToolPath(tool, code)
  }));
}

/**
 * The pack country a visitor's UI language points at (de → DE, pl → PL),
 * from the region of the locale's Intl tag, when that country is live and
 * has the tool. cs, sk and en point at nothing: Czech and Slovak are the
 * original pages, and English is the site's common language, not a sign of
 * a business in the UK.
 */
export function suggestedCountry(tool: CountryTool, locale: string): string | null {
  if (locale === 'cs' || locale === 'sk' || locale === 'en') return null;
  const region = LOCALE_INFO[locale as AppLocale]?.intl.split('-')[1];
  return region && toolCountries(tool).includes(region) ? region : null;
}

/**
 * Calculators that compute one country's rules and stay that way: a pack
 * has no data for Czech-style insurance advances, ČNB rates or QR Platba,
 * and a "German" version would be a different tool, not a variant. The page
 * says which country it is for and points at the closest tool elsewhere.
 */
export const NATIONAL_TOOLS: Readonly<Record<string, { countries: readonly string[]; elsewhere: readonly { slug: string; country?: string }[] }>> = {
  'self-employed-tax': { countries: ['CZ'], elsewhere: [{ slug: 'slovak-self-employed-tax', country: 'SK' }] },
  'slovak-self-employed-tax': { countries: ['SK'], elsewhere: [{ slug: 'self-employed-tax', country: 'CZ' }] },
  'flat-tax': { countries: ['CZ'], elsewhere: [] },
  'minimum-advances': { countries: ['CZ', 'SK'], elsewhere: [] },
  // ČNB rates are the ones Czech tax law converts with.
  'cnb-exchange-rates': { countries: ['CZ'], elsewhere: [] },
  // QR Platba (SPAYD) and the domestic account format are Czech banking standards.
  'qr-payment': { countries: ['CZ'], elsewhere: [] },
  iban: { countries: ['CZ'], elsewhere: [] },
  // The register of unreliable VAT payers is Czech; a foreign VAT ID is checked in VIES by the company lookup.
  'unreliable-vat-payer': { countries: ['CZ'], elsewhere: [{ slug: 'company-lookup' }] },
  // ISDOC is the Czech e-invoice format; what invoices elsewhere must contain is in the requirements tool.
  'isdoc-viewer': { countries: ['CZ', 'SK'], elsewhere: [{ slug: 'invoice-requirements' }] }
};

/** The languages a country page is indexed in (English and the country's own the site has). */
export function countryPageLocales(code: string): string[] {
  return countryToolLocales(code, INDEXED_LOCALES);
}

/**
 * Sitemap entries of the country pages: only live countries, only pages
 * with content of their own (countryToolIndexable: a "no VAT here" notice or
 * a two-date calendar stays reachable but is not nominated), each in the
 * languages it is indexed in. The pages use the same two predicates, so the
 * sitemap never lists a URL that answers 404 or noindex.
 */
export function countryToolSitemapEntries(date: string = toolToday()): { path: string; locales: string[] }[] {
  const out: { path: string; locales: string[] }[] = [];
  for (const tool of COUNTRY_TOOLS) {
    for (const code of toolCountries(tool, date)) {
      if (!countryToolIndexable(tool, code, date)) continue;
      const locales = countryPageLocales(code);
      if (locales.length) out.push({ path: countryToolPath(tool, code), locales });
    }
  }
  return out;
}
