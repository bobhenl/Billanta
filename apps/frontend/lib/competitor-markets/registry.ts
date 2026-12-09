import { CZSK_COUNTRIES, marketProblems } from './select';
import type { CompetitorMarket } from './types';

export type MarketLoader = () => Promise<{ market: CompetitorMarket }>;

export type MarketRegistry = {
  /** Upper-case codes with a market file, in registration order. */
  countries: readonly string[];
  has: (country: string) => boolean;
  /** The market of `country` (any case), null when it has none. Throws on a file that breaks the contract. */
  load: (country: string) => Promise<CompetitorMarket | null>;
  loadAll: () => Promise<CompetitorMarket[]>;
};

/**
 * The markets behind the loaders. Lazy imports, so the browser fetches a
 * country's file only when a visitor from there opens a comparison, and
 * tests can build a registry from a fixture.
 */
export function createMarketRegistry(loaders: Readonly<Record<string, MarketLoader>>): MarketRegistry {
  const countries = Object.keys(loaders).filter((c) => !CZSK_COUNTRIES.includes(c));
  const has = (country: string) => countries.includes(country.toUpperCase());
  const cache = new Map<string, Promise<CompetitorMarket>>();
  const load = async (country: string) => {
    const cc = country.toUpperCase();
    if (!has(cc)) return null;
    let pending = cache.get(cc);
    if (!pending) {
      pending = loaders[cc]!().then(({ market }) => {
        const problems = marketProblems(market, cc);
        if (problems.length) throw new Error(`competitor-markets/${cc.toLowerCase()}.ts: ${problems.join('; ')}`);
        return market;
      });
      cache.set(cc, pending);
    }
    return pending;
  };
  return {
    countries,
    has,
    load,
    loadAll: async () => (await Promise.all(countries.map(load))).filter((m): m is CompetitorMarket => !!m)
  };
}
