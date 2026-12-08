import type { CityCountryModule } from '../types';

/**
 * Austria: pages in German. No local facts yet, so every Austrian city page
 * is served noindex and left out of the sitemap (see isIndexedForeignCity).
 *
 * Why none: VAT, Kommunalsteuer (3 %) and the public holidays are the same
 * in every Bundesland, and the competent tax office would be the city's
 * Dienststelle of the Finanzamt Österreich, but the BMF merges and splits
 * those Dienststellen on 1 January 2027 and publishes the new list only then
 * (https://www.bmf.gv.at/public/top-themen/neuausrichtung.html). Add the
 * Dienststelle per city from that list, or another verified local fact, to
 * get these pages indexed.
 */
const BUNDESLAENDER: Readonly<Record<string, string>> = {
  'AT-1': 'Burgenland',
  'AT-2': 'Kärnten',
  'AT-3': 'Niederösterreich',
  'AT-4': 'Oberösterreich',
  'AT-5': 'Salzburg',
  'AT-6': 'Steiermark',
  'AT-7': 'Tirol',
  'AT-8': 'Vorarlberg',
  'AT-9': 'Wien'
};

export const at: CityCountryModule = {
  country: 'AT',
  regionLabel: () => 'Bundesland',
  regionName: (city) => (city.region ? (BUNDESLAENDER[city.region] ?? null) : null),
  facts: () => []
};
