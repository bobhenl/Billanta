import { PLAN_PRICES_MINOR, periodPriceMinor, type PaidPlan, type PlanCurrency } from "./plans";

/**
 * Plan prices for currencies beyond CZK and EUR, billed as inline price_data
 * once PLAN_EXTRA_CURRENCIES=1. PLN, HUF and RON follow the EUR column
 * (PLAN_PRICES_MINOR) at REFERENCE_EUR_RATES. The richer markets (GBP, CHF,
 * SEK, NOK, DKK, USD, AUD, NZD, CAD, SGD) sit 1.1–1.8× above it: there the EUR
 * price looked cheap next to local invoicing apps, so these were set below the
 * invoicing-focused competitors checked on 2026-12-07 (FreshBooks, Zoho,
 * Invoice Ninja, FreeAgent, Rounded, smallinvoice, Zervant, Billy…) but not far
 * below. Each is moved to a local price point (49,99 zł, 2 390 Ft, 99 kr,
 * CHF 9.90, A$14.99). plan-currencies.spec.ts checks both bands and that
 * apps/frontend/lib/plan-currencies.ts says the same.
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
    GBP: { monthly: 799, yearly: 649 },
    CHF: { monthly: 990, yearly: 790 },
    SEK: { monthly: 9900, yearly: 7900 },
    NOK: { monthly: 9900, yearly: 8500 },
    DKK: { monthly: 6900, yearly: 5900 },
    USD: { monthly: 999, yearly: 799 },
    AUD: { monthly: 1499, yearly: 1249 },
    NZD: { monthly: 1599, yearly: 1299 },
    CAD: { monthly: 1299, yearly: 1099 },
    SGD: { monthly: 1299, yearly: 1099 },
  },
  plus: {
    PLN: { monthly: 4999, yearly: 4199 },
    HUF: { monthly: 469000, yearly: 399000 },
    RON: { monthly: 5999, yearly: 4999 },
    GBP: { monthly: 1499, yearly: 1249 },
    CHF: { monthly: 1890, yearly: 1590 },
    SEK: { monthly: 17900, yearly: 14900 },
    NOK: { monthly: 17900, yearly: 14900 },
    DKK: { monthly: 12900, yearly: 10900 },
    USD: { monthly: 1799, yearly: 1499 },
    AUD: { monthly: 2799, yearly: 2299 },
    NZD: { monthly: 2999, yearly: 2499 },
    CAD: { monthly: 2399, yearly: 1999 },
    SGD: { monthly: 2399, yearly: 1999 },
  },
  business: {
    PLN: { monthly: 9999, yearly: 8499 },
    HUF: { monthly: 949000, yearly: 789000 },
    RON: { monthly: 11999, yearly: 9999 },
    GBP: { monthly: 2899, yearly: 2399 },
    CHF: { monthly: 3490, yearly: 2890 },
    SEK: { monthly: 34900, yearly: 28900 },
    NOK: { monthly: 33900, yearly: 28900 },
    DKK: { monthly: 24900, yearly: 20900 },
    USD: { monthly: 3499, yearly: 2899 },
    AUD: { monthly: 5499, yearly: 4499 },
    NZD: { monthly: 5899, yearly: 4899 },
    CAD: { monthly: 4699, yearly: 3899 },
    SGD: { monthly: 4699, yearly: 3899 },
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

/**
 * The richer euro countries pay a higher euro price than Slovakia and the
 * rest of the euro area, where the base list stays. Behind
 * PLAN_EUR_HIGH_TIER=1 rather than PLAN_EXTRA_CURRENCIES, because that one
 * is already on in production and a price rise for eight markets should go
 * live on its own decision. The flag is read at run time on both sides (the
 * frontend in lib/pricing-caps.ts), so no rebuild is needed to flip it.
 * apps/frontend/lib/plan-currencies.ts mirrors the list and the prices;
 * plan-currencies.spec.ts keeps them equal.
 */
export const EUR_HIGH_TIER_COUNTRIES = ["DE", "AT", "NL", "BE", "LU", "IE", "FI", "FR"] as const;

/** Per-month EUR card prices for EUR_HIGH_TIER_COUNTRIES, minor units, the shape of PLAN_PRICES_MINOR's EUR column. */
export const EUR_HIGH_TIER_PRICES_MINOR: Record<PaidPlan, { monthly: number; yearly: number }> = {
  start: { monthly: 749, yearly: 599 },
  plus: { monthly: 1399, yearly: 1149 },
  business: { monthly: 2799, yearly: 2299 },
};

/** Which EUR price list a card subscription uses. The other currencies have one list each. */
export type EurPriceTier = "base" | "high";

export const eurHighTierEnabled = (env: NodeJS.ProcessEnv = process.env): boolean => env.PLAN_EUR_HIGH_TIER === "1";

/** The EUR list a company in `country` gets at checkout today: "high" in EUR_HIGH_TIER_COUNTRIES while the flag is on. */
export function eurPriceTierFor(country: string | null | undefined, env: NodeJS.ProcessEnv = process.env): EurPriceTier {
  const code = (country ?? "").trim().toUpperCase();
  return eurHighTierEnabled(env) && (EUR_HIGH_TIER_COUNTRIES as readonly string[]).includes(code) ? "high" : "base";
}

/**
 * The tier a running subscription was sold at, from the metadata Checkout
 * put on it. One without it predates the tier and stays on the base list,
 * across an interval change too, whatever the flag or the country says now.
 */
export function subscriptionEurTier(metadata: Record<string, string> | null | undefined): EurPriceTier {
  return metadata?.priceTier === "high" ? "high" : "base";
}

/**
 * `raw` as a currency the company may start a card subscription in. A
 * company on the higher euro list buys in euro only, so it cannot step
 * around the list by sending CZK or PLN; everyone else as offeredCardCurrency.
 */
export function offeredCheckoutCurrency(
  raw: string | null | undefined,
  country: string | null | undefined,
  env: NodeJS.ProcessEnv = process.env,
): CardCurrency | null {
  const currency = offeredCardCurrency(raw, env);
  if (currency && currency !== "EUR" && eurPriceTierFor(country, env) === "high") return null;
  return currency;
}

/**
 * Per-month card prices of every offered currency, the shape of
 * PLAN_PRICES_MINOR (the billing panel picks from its keys). On the higher
 * euro list it is EUR only, at those prices, as offeredCheckoutCurrency allows.
 */
export function cardPricesMinor(
  env: NodeJS.ProcessEnv = process.env,
  tier: EurPriceTier = "base",
): Record<PaidPlan, Partial<Record<CardCurrency, { monthly: number; yearly: number }>>> {
  if (tier === "high") return { start: { EUR: EUR_HIGH_TIER_PRICES_MINOR.start }, plus: { EUR: EUR_HIGH_TIER_PRICES_MINOR.plus }, business: { EUR: EUR_HIGH_TIER_PRICES_MINOR.business } };
  const extras = offeredPlanCurrencies(env).filter(isExtraPlanCurrency);
  const row = (plan: PaidPlan) => ({ ...PLAN_PRICES_MINOR[plan], ...Object.fromEntries(extras.map((c) => [c, PROPOSED_PLAN_PRICES_MINOR[plan][c]])) });
  return { start: row("start"), plus: row("plus"), business: row("business") };
}

/** Per-month card price of one plan in one currency on the given euro list. */
export function cardPlanPriceMinor(plan: PaidPlan, currency: CardCurrency, tier: EurPriceTier = "base"): { monthly: number; yearly: number } {
  if (currency === "EUR" && tier === "high") return EUR_HIGH_TIER_PRICES_MINOR[plan];
  return isExtraPlanCurrency(currency) ? PROPOSED_PLAN_PRICES_MINOR[plan][currency] : PLAN_PRICES_MINOR[plan][currency];
}

/**
 * What one card period costs: periodPriceMinor for CZK and EUR, the higher
 * euro list for `tier` "high", the proposed table for an extra currency.
 * Checkout and the interval switch send it as inline price_data, so Stripe
 * needs no Price objects per currency or tier.
 */
export function cardPeriodPriceMinor(plan: PaidPlan, currency: CardCurrency, interval: "month" | "year", tier: EurPriceTier = "base"): number {
  if (!isExtraPlanCurrency(currency) && !(currency === "EUR" && tier === "high")) return periodPriceMinor(plan, currency, interval);
  const p = cardPlanPriceMinor(plan, currency, tier);
  return interval === "year" ? p.yearly * 12 : p.monthly;
}
