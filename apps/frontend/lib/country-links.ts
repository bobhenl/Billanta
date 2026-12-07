import { countryPack } from '@faktur/cz-compliance';
import { countryToolGroups, type CountryToolLink } from '@/lib/country-tools';
import { cryptoCountryPath, isCryptoCountryLive } from '@/lib/crypto-tax';
import { landingCountries } from '@/lib/open-countries';

/**
 * Server-only. Every public page about one pack country, for the "More
 * about <country>" block on each of them: the /invoicing-in overview, the
 * VAT / invoice-requirements / tax-calendar pages, the central-bank rate
 * list, a simplified income-tax regime and the crypto tax guide.
 *
 * Each entry passes the same predicate its own route answers 404 with
 * (landingCountries, toolCountries via countryToolGroups,
 * isCryptoCountryLive), so the block never links to a page that is not
 * there. These pages were reachable almost only from the sitemap and from
 * pickers; linking them to each other is what gives a crawler a path in.
 */

export type CountryLink = CountryToolLink | { href: string; kind: 'landing' } | { href: string; kind: 'crypto' };

export const landingPath = (code: string) => `/invoicing-in/${code.toLowerCase()}`;

export function countryLinks(code: string): CountryLink[] {
  const upper = code.toUpperCase();
  const links: CountryLink[] = [];
  if (landingCountries().includes(upper)) links.push({ href: landingPath(upper), kind: 'landing' });
  const groups = countryToolGroups();
  links.push(...(groups.find((g) => g.country === upper)?.links ?? []));
  // The ECB list is filed under the euro area, not under a country; it is the one a euro business converts with.
  if (countryPack(upper)?.currency === 'EUR') links.push(...(groups.find((g) => g.country === 'EU')?.links ?? []));
  if (isCryptoCountryLive(upper)) links.push({ href: cryptoCountryPath(upper), kind: 'crypto' });
  return links;
}
