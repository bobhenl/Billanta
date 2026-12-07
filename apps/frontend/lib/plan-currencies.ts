/**
 * Plan prices in more currencies (richer markets above the EUR column, see
 * the backend file for why). /pricing shows only CZK and EUR (lib/plans.ts)
 * unless NEXT_PUBLIC_PLAN_EXTRA_CURRENCIES=1.
 *
 * Per month without VAT in whole units, same shape as PLANS[].price.
 * Mirrors PROPOSED_PLAN_PRICES_MINOR in
 * apps/backend/src/billing/plan-currencies.ts; a backend spec fails when
 * the two differ.
 */
import type { PlanCurrency, PlanKey } from './plans';

export const EXTRA_PLAN_CURRENCIES = ['PLN', 'HUF', 'RON', 'GBP', 'CHF', 'SEK', 'NOK', 'DKK', 'USD', 'AUD', 'NZD', 'CAD', 'SGD'] as const;
export type ExtraPlanCurrency = (typeof EXTRA_PLAN_CURRENCIES)[number];

export const PROPOSED_PLAN_PRICES = {
  start: {
    PLN: { monthly: 24.99, yearly: 19.99 },
    HUF: { monthly: 2390, yearly: 1990 },
    RON: { monthly: 29.99, yearly: 24.99 },
    GBP: { monthly: 7.99, yearly: 6.49 },
    CHF: { monthly: 9.9, yearly: 7.9 },
    SEK: { monthly: 99, yearly: 79 },
    NOK: { monthly: 99, yearly: 85 },
    DKK: { monthly: 69, yearly: 59 },
    USD: { monthly: 9.99, yearly: 7.99 },
    AUD: { monthly: 14.99, yearly: 12.49 },
    NZD: { monthly: 15.99, yearly: 12.99 },
    CAD: { monthly: 12.99, yearly: 10.99 },
    SGD: { monthly: 12.99, yearly: 10.99 }
  },
  plus: {
    PLN: { monthly: 49.99, yearly: 41.99 },
    HUF: { monthly: 4690, yearly: 3990 },
    RON: { monthly: 59.99, yearly: 49.99 },
    GBP: { monthly: 14.99, yearly: 12.49 },
    CHF: { monthly: 18.9, yearly: 15.9 },
    SEK: { monthly: 179, yearly: 149 },
    NOK: { monthly: 179, yearly: 149 },
    DKK: { monthly: 129, yearly: 109 },
    USD: { monthly: 17.99, yearly: 14.99 },
    AUD: { monthly: 27.99, yearly: 22.99 },
    NZD: { monthly: 29.99, yearly: 24.99 },
    CAD: { monthly: 23.99, yearly: 19.99 },
    SGD: { monthly: 23.99, yearly: 19.99 }
  },
  business: {
    PLN: { monthly: 99.99, yearly: 84.99 },
    HUF: { monthly: 9490, yearly: 7890 },
    RON: { monthly: 119.99, yearly: 99.99 },
    GBP: { monthly: 28.99, yearly: 23.99 },
    CHF: { monthly: 34.9, yearly: 28.9 },
    SEK: { monthly: 349, yearly: 289 },
    NOK: { monthly: 339, yearly: 289 },
    DKK: { monthly: 249, yearly: 209 },
    USD: { monthly: 34.99, yearly: 28.99 },
    AUD: { monthly: 54.99, yearly: 44.99 },
    NZD: { monthly: 58.99, yearly: 48.99 },
    CAD: { monthly: 46.99, yearly: 38.99 },
    SGD: { monthly: 46.99, yearly: 38.99 }
  }
} as const satisfies Record<Exclude<PlanKey, 'free'>, Record<ExtraPlanCurrency, { monthly: number; yearly: number }>>;

export type PriceTier = 'high' | 'base' | 'low';
type TierPrices = Record<Exclude<PlanKey, 'free'>, { monthly: number; yearly: number }>;

/**
 * Country price tiers outside the EU/EEA. The EU and the EEA (IS, LI, NO)
 * are always on the base list in every currency: Regulation (EU) 2018/302
 * (geo-blocking), art. 4(1)(b), does not allow a different price for a
 * company because of where in the Union it is established. The reasoning,
 * the World Bank source and the rule sit next to COUNTRY_PRICE_TIERS in
 * apps/backend/src/billing/plan-currencies.ts, which bills them; this is
 * its mirror (a backend spec fails when the two differ). Whole units, per
 * month without VAT, same shape as PLANS[].price.
 */
export const EEA_NON_EU_COUNTRIES = ['IS', 'LI', 'NO'];

export const COUNTRY_PRICE_TIERS: Readonly<Record<string, PriceTier>> = {
  SG: 'high',
  QA: 'high',
  CH: 'high',
  US: 'high',
  HK: 'high',
  AE: 'high',
  SA: 'high',
  AU: 'high',
  BH: 'high',
  CA: 'high',
  GB: 'base',
  KR: 'base',
  NZ: 'base',
  JP: 'base',
  OM: 'base',
  TH: 'low'
};

export const TIER_PRICES: Record<Exclude<PriceTier, 'base'>, Partial<Record<PlanCurrency | ExtraPlanCurrency, TierPrices>>> = {
  high: {
    EUR: { start: { monthly: 7.49, yearly: 5.99 }, plus: { monthly: 13.99, yearly: 11.49 }, business: { monthly: 27.99, yearly: 22.99 } },
    GBP: { start: { monthly: 9.49, yearly: 7.99 }, plus: { monthly: 17.99, yearly: 14.99 }, business: { monthly: 34.99, yearly: 28.99 } },
    CHF: { start: { monthly: 11.9, yearly: 9.5 }, plus: { monthly: 22.9, yearly: 18.9 }, business: { monthly: 41.9, yearly: 34.9 } },
    USD: { start: { monthly: 11.99, yearly: 9.99 }, plus: { monthly: 21.99, yearly: 17.99 }, business: { monthly: 41.99, yearly: 34.99 } },
    AUD: { start: { monthly: 17.99, yearly: 14.99 }, plus: { monthly: 33.99, yearly: 27.99 }, business: { monthly: 65.99, yearly: 53.99 } },
    NZD: { start: { monthly: 18.99, yearly: 15.99 }, plus: { monthly: 35.99, yearly: 29.99 }, business: { monthly: 69.99, yearly: 58.99 } },
    CAD: { start: { monthly: 15.49, yearly: 12.99 }, plus: { monthly: 28.99, yearly: 23.99 }, business: { monthly: 55.99, yearly: 46.99 } },
    SGD: { start: { monthly: 15.49, yearly: 12.99 }, plus: { monthly: 28.99, yearly: 23.99 }, business: { monthly: 55.99, yearly: 46.99 } }
  },
  low: {
    EUR: { start: { monthly: 3.49, yearly: 2.99 }, plus: { monthly: 6.99, yearly: 5.99 }, business: { monthly: 13.99, yearly: 11.99 } },
    USD: { start: { monthly: 3.99, yearly: 3.49 }, plus: { monthly: 7.99, yearly: 6.49 }, business: { monthly: 15.99, yearly: 12.99 } }
  }
};

/** Countries of the Americas, charged in USD (when offered) rather than EUR. */
export const AMERICAS_COUNTRIES = [
  'US', 'CA', 'MX', 'GT', 'BZ', 'SV', 'HN', 'NI', 'CR', 'PA', 'CU', 'DO', 'HT', 'JM', 'PR', 'TT', 'BS', 'BB',
  'CO', 'VE', 'EC', 'PE', 'BO', 'BR', 'PY', 'UY', 'AR', 'CL', 'GY', 'SR'
];

/**
 * The older PLAN_EUR_HIGH_TIER list. It named eight euro countries, which
 * the regulation above does not allow, so it is empty, and pricingTerms()
 * ignores any EU/EEA country even if one is put back.
 */
export const EUR_HIGH_TIER_COUNTRIES: readonly string[] = [];

const tierHas = (tier: PriceTier, currency: string) => tier === 'base' || TIER_PRICES[tier][currency as PlanCurrency] !== undefined;

/** The currency a company in `country` is charged in: its own when priced (and on the tier), else USD in the Americas, else EUR. */
export function homePlanCurrency(country: string, home: string, extraFlag: string | undefined, tier: PriceTier = 'base'): PlanCurrency | ExtraPlanCurrency {
  const offered = pricingCurrencies(extraFlag) as string[];
  const fits = (c: string) => offered.includes(c) && tierHas(tier, c);
  // homeCurrencyForCountry() answers CZK for a country without a pack; koruna is only Czechia's own.
  const own = home === 'CZK' && country.toUpperCase() !== 'CZ' ? '' : home;
  if (fits(own)) return own as PlanCurrency | ExtraPlanCurrency;
  if (AMERICAS_COUNTRIES.includes(country.toUpperCase()) && fits('USD')) return 'USD';
  return 'EUR';
}

export type PricingFlags = {
  /** PLAN_COUNTRY_TIERS, runtime, the same variable the backend's checkout reads. */
  tiers: string | undefined;
  /** PLAN_EUR_HIGH_TIER, runtime. */
  eurHigh: string | undefined;
  /** NEXT_PUBLIC_PLAN_EXTRA_CURRENCIES (build). */
  extra: string | undefined;
};

/**
 * The tier of a company in `country` and the one currency it is locked to
 * (null: free choice). Mirrors checkoutTerms() in the backend, which a
 * backend spec compares country by country. `eu` comes from the caller
 * (isEuCountry in @faktur/cz-compliance) so this file stays light enough
 * for the client bundle.
 */
export function pricingTerms(
  country: string,
  home: string,
  eu: boolean,
  flags: PricingFlags
): { tier: PriceTier; locked: PlanCurrency | ExtraPlanCurrency | null } {
  const code = country.trim().toUpperCase();
  if (!code || eu || EEA_NON_EU_COUNTRIES.includes(code)) return { tier: 'base', locked: null };
  if (flags.tiers === '1') {
    const tier = COUNTRY_PRICE_TIERS[code] ?? 'base';
    return { tier, locked: homePlanCurrency(code, home, flags.extra, tier) };
  }
  if (flags.eurHigh === '1' && EUR_HIGH_TIER_COUNTRIES.includes(code)) return { tier: 'high', locked: 'EUR' };
  return { tier: 'base', locked: null };
}

/** CZK and EUR only, unless the build switched the proposal on. */
export function pricingCurrencies(flag: string | undefined = process.env.NEXT_PUBLIC_PLAN_EXTRA_CURRENCIES): (PlanCurrency | ExtraPlanCurrency)[] {
  return flag === '1' ? ['CZK', 'EUR', ...EXTRA_PLAN_CURRENCIES] : ['CZK', 'EUR'];
}
