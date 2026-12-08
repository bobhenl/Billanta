/** A city from GeoNames, as stored in foreign-cities.data.ts. */
export interface ForeignCity {
  /** GeoNames id. */
  id: number;
  /** The name in the language of the city's page. */
  name: string;
  /** URL segment, unique within the country. */
  slug: string;
  /** ISO 3166-1 alpha-2. */
  cc: string;
  /** ISO 3166-2 code when the generator maps the country's GeoNames admin1 codes (DE-BY, US-TX, GB-SCT…), else null. */
  region: string | null;
  /** GeoNames admin1 code, for countries without an ISO mapping yet. */
  a1: string;
  /** GeoNames population figure. */
  pop: number;
  lat: number;
  lon: number;
}

/**
 * One local, checkable fact shown on a city page: a rate, a holiday list,
 * the competent authority. Text is in the page's language (a country module
 * only ever renders the languages its cities are served in).
 */
export interface CityFact {
  /** Stable key, for React and tests. */
  id: string;
  /** Whether the fact is about this city alone or the whole region. */
  scope: 'city' | 'region';
  label: string;
  value: string;
  note?: string;
  source?: { title: string; url: string };
}

export interface FactContext {
  locale: string;
  /** ISO date the page is rendered for. */
  today: string;
}

/**
 * Everything one country adds to its city pages. One file per country in
 * lib/cities/regions/<cc>.ts, registered in regions/index.ts. Facts must come
 * from committed data with the official source cited in a comment next to it;
 * a fact that cannot be verified is left out, never guessed.
 */
export interface CityCountryModule {
  country: string;
  /** The page language when it is not the country's default (lib/cities/locales.ts), e.g. French for Geneva. */
  locale?(city: ForeignCity): string;
  /** What a region is called on the page ("Bundesland", "State"…). */
  regionLabel(locale: string): string;
  /** The region's name in the page language, or null when unknown. */
  regionName(city: ForeignCity, locale: string): string | null;
  /** Local facts, empty when nothing verified is on file for the city or its region. */
  facts(city: ForeignCity, ctx: FactContext): CityFact[];
}
