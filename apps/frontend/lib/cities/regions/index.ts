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
 *
 * A module only gets its cities indexed once it has a fact with scope
 * 'city': something the city itself sets or that is recorded for it alone
 * (DE Hebesatz; for others e.g. the combined local sales tax rate from the
 * state revenue department, UK business rates, the CH Gemeinde Steuerfuss).
 * State, province, canton and nation rules are 'region'. See
 * hasEnoughLocalFacts() in foreign-cities.ts. Today only DE qualifies; US,
 * CA, CH, GB and AT pages are served noindex,follow.
 */
export const CITY_MODULES: Readonly<Record<string, CityCountryModule>> = {
  AT: at,
  CA: ca,
  CH: ch,
  DE: de,
  GB: gb,
  US: us
};
