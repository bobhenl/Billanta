import { PLAN_PRICES_MINOR, periodPriceMinor, type PaidPlan, type PlanCurrency } from "./plans";

/**
 * PROPOSED prices for currencies beyond CZK and EUR, for when a pack country
 * opens (docs/country-packs.md). Not approved and not billable: Stripe has no
 * prices for them and checkout still takes CZK/EUR only. They are derived
 * from the EUR column (PLAN_PRICES_MINOR) at REFERENCE_EUR_RATES, then moved
 * to a price point people in that country are used to (49,99 zł, 2 390 Ft,
 * 69 kr, CHF 5.90, A$19.99). plan-currencies.spec.ts checks each stays within 10 % of
 * the EUR price and that apps/frontend/lib/plan-currencies.ts says the same.
 *
 * Kept out of plans.ts on purpose, so a price change there and this proposal
 * do not collide.
 */
export const EXTRA_PLAN_CURRENCIES = ["PLN", "HUF", "RON", "GBP", "CHF", "SEK", "NOK", "DKK", "USD", "AUD", "NZD", "CAD", "SGD"] as const;
export type ExtraPlanCurrency = (typeof EXTRA_PLAN_CURRENCIES)[number];

/** Units of the currency per 1 EUR the proposal was set from (rounded mid-2026 ECB levels). Referral credits for a payment in an extra currency use them too (referrals/rewards.ts). */
export const REFERENCE_EUR_RATES: Record<ExtraPlanCurrency, number> = {
  PLN: 4.25,
  HUF: 395,
  RON: 4.98,
  GBP: 0.85,
  CHF: 0.94,
  SEK: 11.2,
  NOK: 11.7,
  DKK: 7.46,
  USD: 1.1,
  AUD: 1.7,
  NZD: 1.85,
  CAD: 1.55,
  SGD: 1.48,
};

/** Minor units (grosze, fillér, pence, öre, cents…), like PLAN_PRICES_MINOR. */
export const PROPOSED_PLAN_PRICES_MINOR: Record<PaidPlan, Record<ExtraPlanCurrency, { monthly: number; yearly: number }>> = {
  start: {
    PLN: { monthly: 2499, yearly: 1999 },
    HUF: { monthly: 239000, yearly: 199000 },
    RON: { monthly: 2999, yearly: 2499 },
    GBP: { monthly: 499, yearly: 399 },
    CHF: { monthly: 590, yearly: 490 },
    SEK: { monthly: 6900, yearly: 5900 },
    NOK: { monthly: 6900, yearly: 5900 },
    DKK: { monthly: 4500, yearly: 3900 },
    USD: { monthly: 649, yearly: 549 },
    AUD: { monthly: 999, yearly: 849 },
    NZD: { monthly: 1099, yearly: 899 },
    CAD: { monthly: 899, yearly: 749 },
    SGD: { monthly: 899, yearly: 749 },
  },
  plus: {
    PLN: { monthly: 4999, yearly: 4199 },
    HUF: { monthly: 469000, yearly: 399000 },
    RON: { monthly: 5999, yearly: 4999 },
    GBP: { monthly: 999, yearly: 799 },
    CHF: { monthly: 1090, yearly: 940 },
    SEK: { monthly: 12900, yearly: 10900 },
    NOK: { monthly: 13900, yearly: 11900 },
    DKK: { monthly: 8900, yearly: 7500 },
    USD: { monthly: 1299, yearly: 1099 },
    AUD: { monthly: 1999, yearly: 1699 },
    NZD: { monthly: 2199, yearly: 1849 },
    CAD: { monthly: 1849, yearly: 1549 },
    SGD: { monthly: 1799, yearly: 1499 },
  },
  business: {
    PLN: { monthly: 9999, yearly: 8499 },
    HUF: { monthly: 949000, yearly: 789000 },
    RON: { monthly: 11999, yearly: 9999 },
    GBP: { monthly: 1999, yearly: 1699 },
    CHF: { monthly: 2290, yearly: 1890 },
    SEK: { monthly: 26900, yearly: 22900 },
    NOK: { monthly: 27900, yearly: 22900 },
    DKK: { monthly: 17900, yearly: 14900 },
    USD: { monthly: 2599, yearly: 2199 },
    AUD: { monthly: 3999, yearly: 3399 },
    NZD: { monthly: 4399, yearly: 3699 },
    CAD: { monthly: 3699, yearly: 3099 },
    SGD: { monthly: 3599, yearly: 2999 },
  },
};

/**
 * Whether a price in minor units sits on the price point its market expects:
 * x.99 or x.49 for PLN, RON, GBP, USD, AUD, NZD, CAD and SGD; whole ten rappen for CHF (5.90, 9.40);
 * whole tens of forints for HUF; whole kronor ending in 5 or 9 for SEK, NOK
 * and DKK.
 */
export function isNaturalPricePoint(minor: number, currency: ExtraPlanCurrency): boolean {
  if (!Number.isInteger(minor) || minor <= 0) return false;
  switch (currency) {
    case "PLN":
    case "RON":
    case "GBP":
    case "USD":
    case "AUD":
    case "NZD":
    case "CAD":
    case "SGD":
      return minor % 100 === 99 || minor % 100 === 49;
    case "CHF":
      return minor % 10 === 0;
    case "HUF":
      return minor % 1000 === 0;
    case "SEK":
    case "NOK":
    case "DKK":
      return minor % 100 === 0 && [5, 9].includes((minor / 100) % 10);
  }
}

/** The EUR price the proposal starts from, converted at the reference rate (minor units, not rounded). */
export function eurEquivalentMinor(plan: PaidPlan, interval: "monthly" | "yearly", currency: ExtraPlanCurrency): number {
  return PLAN_PRICES_MINOR[plan].EUR[interval] * REFERENCE_EUR_RATES[currency];
}

/**
 * The currencies a price list may show. Off by default (PLAN_EXTRA_CURRENCIES
 * unset), so only CZK and EUR appear until the owner approves the table and
 * Stripe gets the prices.
 */
export function offeredPlanCurrencies(env: NodeJS.ProcessEnv = process.env): (PlanCurrency | ExtraPlanCurrency)[] {
  return env.PLAN_EXTRA_CURRENCIES === "1" ? ["CZK", "EUR", ...EXTRA_PLAN_CURRENCIES] : ["CZK", "EUR"];
}

/** A currency a card subscription can run in: CZK, EUR, or an extra one once the flag is on. */
export type CardCurrency = PlanCurrency | ExtraPlanCurrency;

/** `raw` (any case) as an offered card currency, or null; null for every extra currency while the flag is off. */
export function offeredCardCurrency(raw: string | null | undefined, env: NodeJS.ProcessEnv = process.env): CardCurrency | null {
  const upper = (raw ?? "").trim().toUpperCase();
  return (offeredPlanCurrencies(env) as string[]).includes(upper) ? (upper as CardCurrency) : null;
}

/**
 * `raw` as a currency a card subscription may already run in, whatever the
 * flag says now. Turning PLAN_EXTRA_CURRENCIES off only stops new checkouts;
 * a subscription started while it was on keeps its currency, its referral
 * payments and its interval changes.
 */
export function cardCurrencyOf(raw: string | null | undefined): CardCurrency | null {
  return offeredCardCurrency(raw, { PLAN_EXTRA_CURRENCIES: "1" });
}

export const isExtraPlanCurrency = (currency: string): currency is ExtraPlanCurrency => (EXTRA_PLAN_CURRENCIES as readonly string[]).includes(currency);

/** Per-month card prices of every offered currency, the shape of PLAN_PRICES_MINOR (the billing panel picks from its keys). */
export function cardPricesMinor(env: NodeJS.ProcessEnv = process.env): Record<PaidPlan, Partial<Record<CardCurrency, { monthly: number; yearly: number }>>> {
  const extras = offeredPlanCurrencies(env).filter(isExtraPlanCurrency);
  const row = (plan: PaidPlan) => ({ ...PLAN_PRICES_MINOR[plan], ...Object.fromEntries(extras.map((c) => [c, PROPOSED_PLAN_PRICES_MINOR[plan][c]])) });
  return { start: row("start"), plus: row("plus"), business: row("business") };
}

/**
 * What one card period costs: periodPriceMinor for CZK and EUR, the proposed
 * table for an extra currency. Checkout and the interval switch send it as
 * inline price_data, so Stripe needs no Price objects per currency.
 */
export function cardPeriodPriceMinor(plan: PaidPlan, currency: CardCurrency, interval: "month" | "year"): number {
  if (!isExtraPlanCurrency(currency)) return periodPriceMinor(plan, currency, interval);
  const p = PROPOSED_PLAN_PRICES_MINOR[plan][currency];
  return interval === "year" ? p.yearly * 12 : p.monthly;
}
