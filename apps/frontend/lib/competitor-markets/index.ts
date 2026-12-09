import { createMarketRegistry, type MarketLoader } from './registry';

/**
 * Every country with a competitor comparison outside CZ/SK. To publish a
 * market file `<cc>.ts`, add one line here, e.g.
 *
 *   DE: () => import('./de'),
 *
 * /compare then shows its table to visitors from that country, and
 * /compare/<cc> plus /compare/<cc>/<brand> are generated and listed in the
 * sitemap. The file is checked against types.ts when it loads (build and
 * `pnpm test`), see marketProblems() in ./select.ts.
 */
const LOADERS: Record<string, MarketLoader> = {
  GB: () => import('./gb'),
  IE: () => import('./ie'),
  US: () => import('./us'),
  CA: () => import('./ca'),
  AU: () => import('./au'),
  NZ: () => import('./nz'),
  SE: () => import('./se'),
  DK: () => import('./dk'),
  FI: () => import('./fi'),
  EE: () => import('./ee'),
  LV: () => import('./lv'),
  LT: () => import('./lt'),
  CY: () => import('./cy'),
  MT: () => import('./mt'),
  HK: () => import('./hk'),
  SG: () => import('./sg'),
  JP: () => import('./jp'),
  DE: () => import('./de'),
  AT: () => import('./at'),
  CH: () => import('./ch'),
  LI: () => import('./li'),
  LU: () => import('./lu'),
  NL: () => import('./nl'),
};

export const markets = createMarketRegistry(LOADERS);

/** Upper-case codes of the countries with a market file. */
export const MARKET_COUNTRIES = markets.countries;
export const hasMarket = markets.has;
export const loadMarket = markets.load;
export const loadMarkets = markets.loadAll;
