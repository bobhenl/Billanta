import type { CityCountryModule } from '../types';
import { at } from './at';
import { ca } from './ca';
import { ch } from './ch';
import { de } from './de';
import { gb } from './gb';
import { us } from './us';

/**
 * The countries whose city pages are built. A country without a module here
 * has no city pages at all (404, not in the sitemap), even when it is open:
 * a page with only the GeoNames line on it would be the thin content the
 * predicate in foreign-cities.ts exists to keep out. Add a country by adding
 * lib/cities/regions/<cc>.ts and one line below.
 */
export const CITY_MODULES: Readonly<Record<string, CityCountryModule>> = {
  AT: at,
  CA: ca,
  CH: ch,
  DE: de,
  GB: gb,
  US: us
};
