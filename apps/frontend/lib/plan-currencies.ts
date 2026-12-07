/**
 * PROPOSED plan prices in more currencies, for when a pack country opens.
 * Not approved and not billable, and switched off: /pricing keeps showing
 * CZK and EUR (lib/plans.ts) unless NEXT_PUBLIC_PLAN_EXTRA_CURRENCIES=1.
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
    GBP: { monthly: 4.99, yearly: 3.99 },
    CHF: { monthly: 5.9, yearly: 4.9 },
    SEK: { monthly: 69, yearly: 59 },
    NOK: { monthly: 69, yearly: 59 },
    DKK: { monthly: 45, yearly: 39 },
    USD: { monthly: 6.49, yearly: 5.49 },
    AUD: { monthly: 9.99, yearly: 8.49 },
    NZD: { monthly: 10.99, yearly: 8.99 },
    CAD: { monthly: 8.99, yearly: 7.49 },
    SGD: { monthly: 8.99, yearly: 7.49 }
  },
  plus: {
    PLN: { monthly: 49.99, yearly: 41.99 },
    HUF: { monthly: 4690, yearly: 3990 },
    RON: { monthly: 59.99, yearly: 49.99 },
    GBP: { monthly: 9.99, yearly: 7.99 },
    CHF: { monthly: 10.9, yearly: 9.4 },
    SEK: { monthly: 129, yearly: 109 },
    NOK: { monthly: 139, yearly: 119 },
    DKK: { monthly: 89, yearly: 75 },
    USD: { monthly: 12.99, yearly: 10.99 },
    AUD: { monthly: 19.99, yearly: 16.99 },
    NZD: { monthly: 21.99, yearly: 18.49 },
    CAD: { monthly: 18.49, yearly: 15.49 },
    SGD: { monthly: 17.99, yearly: 14.99 }
  },
  business: {
    PLN: { monthly: 99.99, yearly: 84.99 },
    HUF: { monthly: 9490, yearly: 7890 },
    RON: { monthly: 119.99, yearly: 99.99 },
    GBP: { monthly: 19.99, yearly: 16.99 },
    CHF: { monthly: 22.9, yearly: 18.9 },
    SEK: { monthly: 269, yearly: 229 },
    NOK: { monthly: 279, yearly: 229 },
    DKK: { monthly: 179, yearly: 149 },
    USD: { monthly: 25.99, yearly: 21.99 },
    AUD: { monthly: 39.99, yearly: 33.99 },
    NZD: { monthly: 43.99, yearly: 36.99 },
    CAD: { monthly: 36.99, yearly: 30.99 },
    SGD: { monthly: 35.99, yearly: 29.99 }
  }
} as const satisfies Record<Exclude<PlanKey, 'free'>, Record<ExtraPlanCurrency, { monthly: number; yearly: number }>>;

/** CZK and EUR only, unless the build switched the proposal on. */
export function pricingCurrencies(flag: string | undefined = process.env.NEXT_PUBLIC_PLAN_EXTRA_CURRENCIES): (PlanCurrency | ExtraPlanCurrency)[] {
  return flag === '1' ? ['CZK', 'EUR', ...EXTRA_PLAN_CURRENCIES] : ['CZK', 'EUR'];
}
