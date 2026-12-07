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

/**
 * The richer euro countries pay a higher euro price than Slovakia and the
 * rest of the euro area. Mirrors EUR_HIGH_TIER_COUNTRIES and
 * EUR_HIGH_TIER_PRICES_MINOR in apps/backend/src/billing/plan-currencies.ts
 * (a backend spec checks), which bills it. Per month without VAT in whole
 * units, same shape as PLANS[].price.EUR.
 */
export const EUR_HIGH_TIER_COUNTRIES = ['DE', 'AT', 'NL', 'BE', 'LU', 'IE', 'FI', 'FR'];

export const EUR_HIGH_TIER_PRICES = {
  start: { monthly: 7.49, yearly: 5.99 },
  plus: { monthly: 13.99, yearly: 11.49 },
  business: { monthly: 27.99, yearly: 22.99 }
} as const satisfies Record<Exclude<PlanKey, 'free'>, { monthly: number; yearly: number }>;

export type EurPriceTier = 'base' | 'high';

/**
 * The euro list of a company in `country`. `flag` is PLAN_EUR_HIGH_TIER,
 * read at run time on the server (lib/pricing-caps.ts), the same variable
 * the backend reads, so both switch together without a rebuild.
 */
export function eurPriceTier(country: string, flag: string | undefined): EurPriceTier {
  return flag === '1' && (EUR_HIGH_TIER_COUNTRIES as readonly string[]).includes(country.toUpperCase()) ? 'high' : 'base';
}

/** CZK and EUR only, unless the build switched the proposal on. */
export function pricingCurrencies(flag: string | undefined = process.env.NEXT_PUBLIC_PLAN_EXTRA_CURRENCIES): (PlanCurrency | ExtraPlanCurrency)[] {
  return flag === '1' ? ['CZK', 'EUR', ...EXTRA_PLAN_CURRENCIES] : ['CZK', 'EUR'];
}
