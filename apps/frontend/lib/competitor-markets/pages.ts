import { intlLocale } from '@/i18n/locales';
import { hasMarket, loadMarket, loadMarkets } from './index';
import { localLocaleOf, marketBrandPages, marketIndexLocales, marketSlug, marketText } from './select';
import type { CompetitorMarket, MarketText } from './types';

/**
 * Server helpers for the /compare/<cc> and /compare/<cc>/<brand> pages.
 *
 * URL scheme: the market's country code in lower case under /compare
 * (/compare/de, /compare/de/lexoffice). The CZ/SK brand pages stay at
 * /compare/<brand>; their slugs are brand names, never two letters, and a
 * brand like Zoho that several markets compare gets one page per country
 * instead of one URL fought over by all of them.
 */

/** The market behind a /compare/<slug> segment, when the slug is a lower-case country code with a market file. */
export async function marketForSlug(slug: string): Promise<CompetitorMarket | null> {
  if (!/^[a-z]{2}$/.test(slug) || !hasMarket(slug)) return null;
  return loadMarket(slug);
}

export const countryName = (code: string, locale: string) => new Intl.DisplayNames([intlLocale(locale)], { type: 'region' }).of(code) ?? code;

export function textFor(market: CompetitorMarket, locale: string) {
  const local = localLocaleOf(market);
  return (text: MarketText) => marketText(text, locale, local);
}

/** Every market page with the locales it is indexed in, for the sitemap. Brand pages only where the market has them. */
export async function marketSitemapPages(): Promise<{ path: string; locales: string[] }[]> {
  return (await loadMarkets()).flatMap((m) => {
    const locales = marketIndexLocales(m);
    const base = `/compare/${marketSlug(m.country)}`;
    return [{ path: base, locales }, ...marketBrandPages(m).map((b) => ({ path: `${base}/${b.key}`, locales }))];
  });
}
