import { isIndexedLocale, LOCALES } from '@/i18n/locales';
import { landingCountries } from '@/lib/open-countries';
import { SITE_URL } from '@/lib/site';
import { FOREIGN_CITIES } from './foreign-cities.data';
import { COUNTRY_LOCALE } from './locales';
import { CITY_MODULES } from './regions';
import type { CityFact, ForeignCity } from './types';

/**
 * City pages for the open foreign countries: /<locale>/invoicing-in/<cc>/<city>.
 *
 * Three gates, in this order, all read per request (EXTRA_COUNTRIES is a
 * runtime setting, so none of this may be baked in at build time):
 *
 * 1. served: the country is open (landingCountries(), the same list the
 *    /invoicing-in/<cc> page uses), it has a module in regions/, and the
 *    city's one language is enabled here. Anything else is a 404 and is not
 *    in the sitemap.
 * 2. home locale: a served page exists in that one language. The route
 *    308s every other locale to it and gives those requests no metadata,
 *    so a crawler cannot turn 978 cities × 13 locales into ISR renders.
 * 3. indexed: served, the language is indexable, and the page carries at
 *    least MIN_LOCAL_FACTS verified local facts. A page below that is still
 *    served and linked, but noindex and out of the sitemap: without local
 *    facts it would be the country page again with another name on it.
 *
 * The route's metadata and the sitemap both call isIndexedForeignCity(), and
 * foreign-cities.test.ts checks them against each other.
 */
export const MIN_LOCAL_FACTS = 2;

const today = () => new Date().toISOString().slice(0, 10);

export function cityLocale(city: ForeignCity): string | null {
  return CITY_MODULES[city.cc]?.locale?.(city) ?? COUNTRY_LOCALE[city.cc] ?? null;
}

export const cityPath = (city: ForeignCity) => `/invoicing-in/${city.cc.toLowerCase()}/${city.slug}`;

export function getForeignCity(cc: string, slug: string): ForeignCity | undefined {
  const code = cc.toUpperCase();
  return FOREIGN_CITIES.find((c) => c.cc === code && c.slug === slug);
}

/** Every city on file for a country, largest first (the data file's order). */
export const citiesOf = (cc: string): ForeignCity[] => FOREIGN_CITIES.filter((c) => c.cc === cc.toUpperCase());

export function isServedForeignCity(city: ForeignCity, open: readonly string[] = landingCountries()): boolean {
  const locale = cityLocale(city);
  return open.includes(city.cc) && city.cc in CITY_MODULES && locale !== null && (LOCALES as readonly string[]).includes(locale);
}

export function cityFacts(city: ForeignCity, date = today()): CityFact[] {
  const locale = cityLocale(city);
  const mod = CITY_MODULES[city.cc];
  return mod && locale ? mod.facts(city, { locale, today: date }) : [];
}

export function isIndexedForeignCity(city: ForeignCity, open: readonly string[] = landingCountries(), date = today()): boolean {
  if (!isServedForeignCity(city, open)) return false;
  return isIndexedLocale(cityLocale(city)!) && cityFacts(city, date).length >= MIN_LOCAL_FACTS;
}

/** The served cities of one country: the list on the country page and the "nearby" pool. */
export function servedCitiesOf(cc: string, open: readonly string[] = landingCountries()): ForeignCity[] {
  return citiesOf(cc).filter((c) => isServedForeignCity(c, open));
}

function distanceKm(a: ForeignCity, b: ForeignCity): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** The closest served cities in the same country and language. */
export function nearbyCities(city: ForeignCity, limit = 6, open: readonly string[] = landingCountries()): ForeignCity[] {
  const locale = cityLocale(city);
  return servedCitiesOf(city.cc, open)
    .filter((c) => c.id !== city.id && cityLocale(c) === locale)
    .map((c) => ({ c, d: distanceKm(city, c) }))
    .sort((x, y) => x.d - y.d)
    .slice(0, limit)
    .map(({ c }) => c);
}

/**
 * Sitemap entries: indexed cities only, each in its one language, with no
 * hreflang beyond itself and x-default (there is no other language version).
 */
export function foreignCitySitemapEntries(open: readonly string[] = landingCountries(), date = today()) {
  return FOREIGN_CITIES.filter((c) => isIndexedForeignCity(c, open, date)).map((c) => {
    const url = `${SITE_URL}/${cityLocale(c)}${cityPath(c)}`;
    return {
      url,
      changeFrequency: 'monthly' as const,
      priority: 0.4,
      alternates: { languages: { [cityLocale(c)!]: url, 'x-default': url } }
    };
  });
}
