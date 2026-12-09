import { getTranslations } from 'next-intl/server';
import { countryPack } from '@faktur/cz-compliance';
import { countryToolGroups, getRateSource, type CountryToolLink } from '@/lib/country-tools';
import { cryptoCountryPath, isCryptoCountryLive } from '@/lib/crypto-tax';
import { intlLocale } from '@/i18n/locales';
import { isOpenPackCountry, landingCountries } from '@/lib/open-countries';
import { countryInText, countryName } from '@/lib/tool-countries';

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

export interface LabelledCountryLink {
  href: string;
  label: string;
}

/**
 * countryLinks with their labels in `locale`, minus the CZ / SK national
 * calculators (they have their own hub and language rules, some are
 * Czech-only). Shared by the "More about <country>" block and by
 * /api/public/country-resources, which gives the resource hubs and the
 * Resources menu the visitor's own country, so both name a page the same way.
 */
export async function labelledCountryLinks(code: string, locale: string): Promise<LabelledCountryLink[]> {
  const links = countryLinks(code).filter((l): l is Exclude<CountryLink, { kind: 'calculator' }> => l.kind !== 'calculator');
  if (links.length === 0) return [];
  const t = await getTranslations({ locale });
  // Every label below puts the name after a preposition ("Invoicing in the United States").
  const country = countryInText(code, locale);
  const label = (l: (typeof links)[number]) => {
    switch (l.kind) {
      case 'landing':
        return t('countryLanding.title', { country });
      case 'crypto':
        return t('tools.guides.items.cryptoTax.country.title', { country });
      case 'pack':
        return t(`countryLanding.more.${l.id}`, { country });
      case 'rates':
        return t('countryTools.rates.name', { bank: getRateSource(l.id)!.short });
      case 'regime':
        return t(`countryTools.regimes.${l.id}.name`);
    }
  };
  return links.map((l) => ({ href: l.href, label: label(l) ?? '' }));
}

/** The visitor's own country for the resource hubs; see `countryResourcesFor`. */
export interface CountryResourcesData {
  country: string | null;
  name: string | null;
  inText: string | null;
  links: LabelledCountryLink[];
}

/**
 * The visitor's own country for the resource hubs, the Resources menu and the
 * section tabs (components/country-resources.tsx): its name, the name as it
 * reads after a preposition, and its pages. Empty for CZ, SK and any country
 * this deployment does not serve. The marketing layout renders it into the
 * first HTML; /api/public/country-resources serves it after a pick in the
 * browser.
 */
export async function countryResourcesFor(code: string | null, locale: string): Promise<CountryResourcesData> {
  if (code == null || !isOpenPackCountry(code)) return { country: null, name: null, inText: null, links: [] };
  const name = countryName(code, intlLocale(locale));
  return { country: code, name, inText: countryInText(code, locale, name), links: await labelledCountryLinks(code, locale) };
}
