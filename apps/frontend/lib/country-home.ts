import { countryInvoiceSample, countryPack } from '@faktur/cz-compliance';
import { INDEXED_LOCALES, intlLocale, isIndexedLocale } from '@/i18n/locales';
import { routing } from '@/i18n/routing';
import { registryForCountry } from './company-lookup';
import { hasMarket } from './competitor-markets';
import { landingPath } from './country-links';
import { SITE_URL } from './site';
import { landingCountries } from './open-countries';
import { formatPlanPrice } from './plans';
import { pricingCaps } from './pricing-caps';
import { taxValues, type TaxPhrases } from './tax-names';
import { fromPrice } from './pricing-country';
import { countryInText, countryName } from './tool-countries';

/**
 * Server-only. The facts /invoicing-in/<cc> adds on top of the country pack
 * (the page itself reads the pack): what Billanta costs a company there,
 * which register the customer lookup asks, and whether a competitor
 * comparison exists. Kept out of the page so tests can check them without
 * rendering React.
 *
 * Everything here depends on the country and the locale only, never on the
 * visitor's marketing country (the [marketCountry] variant), because the
 * page's metadata is built from it and must be the same in every variant.
 */

const contentLang = (locale: string) => (locale === 'cs' || locale === 'sk' ? locale : 'en');

/**
 * The price a company in `code` sees first on /pricing: the cheapest paid
 * plan, billed yearly, per month, from the same tier and currency rules
 * (pricingCaps + fromPrice), so the page never quotes a price checkout
 * would not charge. `onSale` false (no business-buyer rule for the
 * country yet) means only the free plan can be used there.
 */
export function countryHomePrice(code: string, locale: string): { onSale: boolean; price: string; currency: string } {
  const caps = pricingCaps(code);
  const { value, currency } = fromPrice(caps);
  return { onSale: caps.paidOnSale, price: formatPlanPrice(value, currency, locale), currency };
}

/** The `registry.options.*` key the customer lookup uses for a company in `code` (same rule as the forms). */
export const countryLookupRegistry = (code: string): string => registryForCountry(code);

/** /compare/<cc> when the country has a competitor comparison (lib/competitor-markets), else null. */
export const countryComparePath = (code: string): string | null => (hasMarket(code) ? `/compare/${code.toLowerCase()}` : null);

/**
 * The parameters of `countryLanding.metaTitle` / `metaDescription`. The tax
 * comes in every case the sentences need (lib/tax-names.ts; `phrases` is
 * `taxNames` of the messages) and falls back to `taxFallback`
 * (countrySample.taxFallback) for a pack with no tax, like the page;
 * `descriptionKey` is the snippet to use. Null for a country without a page.
 */
export function countryHomeMetaVars(code: string, locale: string, phrases: TaxPhrases, taxFallback: string, today = new Date().toISOString().slice(0, 10)) {
  if (!landingCountries().includes(code)) return null;
  const sample = countryInvoiceSample(code, today, contentLang(locale));
  if (!sample || !countryPack(code)) return null;
  const name = countryName(code, intlLocale(locale));
  const { onSale, price } = countryHomePrice(code, locale);
  // The snippet quotes the price only where checkout sells paid plans, as the page's price section does.
  const descriptionKey = onSale ? ('metaDescription' as const) : ('metaDescriptionFree' as const);
  return { vars: { country: countryInText(code, locale, name), name, ...taxValues(code, locale, phrases, taxFallback), currency: sample.currency, price }, descriptionKey };
}

/**
 * The sitemap's lastmod for a country page: the day its pack was last
 * checked against the sources (pack.verifiedAt), the date the page itself
 * prints under "Sources".
 */
export const countryHomeLastModified = (code: string): string | undefined => countryPack(code)?.verifiedAt;

/**
 * Sitemap entries of the /invoicing-in hub and the country pages (see
 * app/sitemap.ts for when they are listed): every indexed locale, hreflang
 * across them, lastmod from countryHomeLastModified (the hub takes the
 * newest of its countries). A country page is the main page about its
 * country, so it is nominated above the hub.
 */
export function countryHomeSitemapEntries() {
  const locales = INDEXED_LOCALES.filter(isIndexedLocale);
  const codes = landingCountries();
  if (codes.length === 0) return [];
  const dates = codes.map(countryHomeLastModified).filter((d): d is string => !!d).sort();
  const pages = [
    { path: '/invoicing-in', lastModified: dates.at(-1), priority: 0.6 },
    ...codes.map((c) => ({ path: landingPath(c), lastModified: countryHomeLastModified(c), priority: 0.7 }))
  ];
  return pages.flatMap(({ path, lastModified, priority }) => {
    const languages: Record<string, string> = Object.fromEntries(locales.map((l) => [l, `${SITE_URL}/${l}${path}`]));
    languages['x-default'] = `${SITE_URL}/${locales.includes(routing.defaultLocale) ? routing.defaultLocale : locales[0]}${path}`;
    return locales.map((l) => ({
      url: `${SITE_URL}/${l}${path}`,
      ...(lastModified ? { lastModified } : {}),
      changeFrequency: 'monthly' as const,
      priority,
      alternates: { languages }
    }));
  });
}
