import { homeCurrencyForCountry, isEuCountry } from "@faktur/cz-compliance";
import {
  PACKS,
  PACK_KEYS,
  PLAN_PRICES_MINOR,
  RECURRING_ADDONS,
  RECURRING_ADDON_KEYS,
  addonUnitPriceMinor,
  periodPriceMinor,
  type PackKey,
  type PaidPlan,
  type PlanCurrency,
  type PlanKey,
  type RecurringAddonKey,
} from "./plans";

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
 * Price tiers by country. "base" is the list above (PLAN_PRICES_MINOR and
 * PROPOSED_PLAN_PRICES_MINOR), "high" and "low" are TIER_PRICES_MINOR.
 *
 * The EU and the EEA are always on the base list, in every currency, and a
 * company there may pick any offered currency. Regulation (EU) 2018/302
 * (geo-blocking), art. 4(1)(b), forbids applying different general
 * conditions of access, prices included, to electronically supplied
 * services such as a SaaS plan for reasons related to the customer's
 * nationality, residence or place of establishment, and B2B buyers for
 * their own use are covered. Prices may differ per country only if every
 * EU customer can still buy on any other member state's terms; a list a
 * German company is pinned to is exactly what it forbids. So
 * isEeaCountry() wins over everything below, PLAN_EUR_HIGH_TIER included.
 * Do not "optimise" this. IS, LI and NO are treated the same way.
 */
export type PriceTier = "high" | "base" | "low";

/** EEA members outside the EU; treated like the EU (see above). */
export const EEA_NON_EU_COUNTRIES = ["IS", "LI", "NO"] as const;

const norm = (country: string | null | undefined) => (country ?? "").trim().toUpperCase();

export const isEeaCountry = (country: string | null | undefined): boolean => {
  const code = norm(country);
  return isEuCountry(code) || (EEA_NON_EU_COUNTRIES as readonly string[]).includes(code);
};

/**
 * The tier of each country outside the EU/EEA that has a country pack. One
 * table, edit it here; apps/frontend/lib/plan-currencies.ts mirrors it and
 * plan-currencies.spec.ts keeps the two equal. A country missing here is on
 * the base list.
 *
 * Assigned from GDP per capita, PPP (current international $), World Bank
 * WDI indicator NY.GDP.PCAP.PP.CD, 2025 values (AE: 2024, the latest it
 * has), read 2026-12-07. EU average 65,503: at or above it "high", below
 * half of it (32,752) "low", the rest "base".
 */
export const COUNTRY_PRICE_TIERS: Readonly<Record<string, PriceTier>> = {
  SG: "high", // 163,354
  QA: "high", // 128,883
  CH: "high", // 102,513
  US: "high", // 90,027
  HK: "high", // 80,423
  AE: "high", // 79,344 (2024)
  SA: "high", // 73,784
  AU: "high", // 71,934
  BH: "high", // 70,997
  CA: "high", // 66,746
  GB: "base", // 64,606
  KR: "base", // 63,125
  NZ: "base", // 57,350
  JP: "base", // 55,422
  OM: "base", // 42,295
  TH: "low", // 26,250
};

/**
 * Per-month card prices of the high and low tiers, minor units, per
 * currency. A tier needs EUR (the fallback currency) and the currency of
 * each of its countries that has a price list (USD for a low country in the
 * Americas). High sits about 1.2× above the base price of the same
 * currency, low about 0.6× the base euro price; all on local price points.
 */
export const TIER_PRICES_MINOR: Record<
  Exclude<PriceTier, "base">,
  Partial<Record<CardCurrency, Record<PaidPlan, { monthly: number; yearly: number }>>>
> = {
  high: {
    EUR: { start: { monthly: 749, yearly: 599 }, plus: { monthly: 1399, yearly: 1149 }, business: { monthly: 2799, yearly: 2299 } },
    GBP: { start: { monthly: 949, yearly: 799 }, plus: { monthly: 1799, yearly: 1499 }, business: { monthly: 3499, yearly: 2899 } },
    CHF: { start: { monthly: 1190, yearly: 950 }, plus: { monthly: 2290, yearly: 1890 }, business: { monthly: 4190, yearly: 3490 } },
    USD: { start: { monthly: 1199, yearly: 999 }, plus: { monthly: 2199, yearly: 1799 }, business: { monthly: 4199, yearly: 3499 } },
    AUD: { start: { monthly: 1799, yearly: 1499 }, plus: { monthly: 3399, yearly: 2799 }, business: { monthly: 6599, yearly: 5399 } },
    NZD: { start: { monthly: 1899, yearly: 1599 }, plus: { monthly: 3599, yearly: 2999 }, business: { monthly: 6999, yearly: 5899 } },
    CAD: { start: { monthly: 1549, yearly: 1299 }, plus: { monthly: 2899, yearly: 2399 }, business: { monthly: 5599, yearly: 4699 } },
    SGD: { start: { monthly: 1549, yearly: 1299 }, plus: { monthly: 2899, yearly: 2399 }, business: { monthly: 5599, yearly: 4699 } },
  },
  low: {
    EUR: { start: { monthly: 349, yearly: 299 }, plus: { monthly: 699, yearly: 599 }, business: { monthly: 1399, yearly: 1199 } },
    USD: { start: { monthly: 399, yearly: 349 }, plus: { monthly: 799, yearly: 649 }, business: { monthly: 1599, yearly: 1299 } },
  },
};

/** Countries of the Americas, which fall back to USD (when offered) rather than EUR. */
export const AMERICAS_COUNTRIES = [
  "US", "CA", "MX", "GT", "BZ", "SV", "HN", "NI", "CR", "PA", "CU", "DO", "HT", "JM", "PR", "TT", "BS", "BB",
  "CO", "VE", "EC", "PE", "BO", "BR", "PY", "UY", "AR", "CL", "GY", "SR",
] as const;

/** PLAN_COUNTRY_TIERS=1 switches the high and low tiers (and the currency lock) on outside the EU/EEA. Read at run time, like the frontend. */
export const countryTiersEnabled = (env: NodeJS.ProcessEnv = process.env): boolean => env.PLAN_COUNTRY_TIERS === "1";

/**
 * The older switch, PLAN_EUR_HIGH_TIER: a higher euro list for the
 * countries named here. It used to name eight euro countries (DE, AT, NL,
 * BE, LU, IE, FI, FR), which Regulation 2018/302 does not allow (see
 * above), so the list is empty and eurPriceTierFor() refuses any EU/EEA
 * country even if one is put back. The country tiers replace it; it stays
 * so a subscription sold under it keeps reading its priceTier.
 */
export const EUR_HIGH_TIER_COUNTRIES: readonly string[] = [];

/**
 * Countries that may hold a subscription sold while the old list named
 * them (priceTier "high" in its metadata). Only used to decide whether
 * reading that back from Stripe is worth a call, never to price a checkout.
 */
export const LEGACY_EUR_HIGH_TIER_COUNTRIES = ["DE", "AT", "NL", "BE", "LU", "IE", "FI", "FR"] as const;

export const eurHighTierEnabled = (env: NodeJS.ProcessEnv = process.env): boolean => env.PLAN_EUR_HIGH_TIER === "1";

/** The old switch: "high" for a country in `countries` while it is on, never inside the EU/EEA. */
export function eurPriceTierFor(
  country: string | null | undefined,
  env: NodeJS.ProcessEnv = process.env,
  countries: readonly string[] = EUR_HIGH_TIER_COUNTRIES,
): "base" | "high" {
  const code = norm(country);
  if (!code || isEeaCountry(code)) return "base";
  return eurHighTierEnabled(env) && countries.includes(code) ? "high" : "base";
}

const tierHasCurrency = (tier: PriceTier, currency: string) =>
  tier === "base" || TIER_PRICES_MINOR[tier][currency as CardCurrency] !== undefined;

/**
 * The currency a company in `country` is charged in by default: its own,
 * when plans are priced in it (and `tier` has it), else USD in the Americas
 * when offered, else EUR.
 */
export function homePlanCurrency(country: string | null | undefined, env: NodeJS.ProcessEnv = process.env, tier: PriceTier = "base"): CardCurrency {
  const code = norm(country);
  const offered = offeredPlanCurrencies(env) as string[];
  const fits = (c: string) => offered.includes(c) && tierHasCurrency(tier, c);
  // homeCurrencyForCountry() answers CZK for a country without a pack; koruna is only Czechia's own.
  const pack = code ? homeCurrencyForCountry(code) : "";
  const own = pack === "CZK" && code !== "CZ" ? "" : pack;
  if (fits(own)) return own as CardCurrency;
  if ((AMERICAS_COUNTRIES as readonly string[]).includes(code) && fits("USD")) return "USD";
  return "EUR";
}

/** What a company may buy at, from its registered country (tenants.country), never from the request or the visitor's IP. */
export interface CheckoutTerms {
  tier: PriceTier;
  /** The currencies it may check out in; one when `locked`. */
  currencies: CardCurrency[];
  defaultCurrency: CardCurrency;
  /** Tier and currency follow the country, no choice (outside the EU/EEA with PLAN_COUNTRY_TIERS=1). */
  locked: boolean;
}

export function checkoutTerms(country: string | null | undefined, env: NodeJS.ProcessEnv = process.env): CheckoutTerms {
  const code = norm(country);
  const offered = offeredPlanCurrencies(env);
  const free: CheckoutTerms = { tier: "base", currencies: offered, defaultCurrency: homePlanCurrency(code, env), locked: false };
  // No country (rows from before tenants.country) or EU/EEA: the base list, in any offered currency.
  if (!code || isEeaCountry(code)) return free;
  if (countryTiersEnabled(env)) {
    const tier = COUNTRY_PRICE_TIERS[code] ?? "base";
    // One currency, so a US company cannot buy the low tier in THB or pick a cheaper list of its own tier.
    const currency = homePlanCurrency(code, env, tier);
    return { tier, currencies: [currency], defaultCurrency: currency, locked: true };
  }
  // The old switch buys in euro only, so koruna or zloty cannot step around it.
  if (eurPriceTierFor(code, env) === "high") return { tier: "high", currencies: ["EUR"], defaultCurrency: "EUR", locked: true };
  return free;
}

/** `raw` (any case) as a currency the company may start a card subscription in, or null. */
export function offeredCheckoutCurrency(
  raw: string | null | undefined,
  country: string | null | undefined,
  env: NodeJS.ProcessEnv = process.env,
): CardCurrency | null {
  const currency = offeredCardCurrency(raw, env);
  return currency && checkoutTerms(country, env).currencies.includes(currency) ? currency : null;
}

/**
 * The tier a running subscription was sold at, from the metadata Checkout
 * put on it. One without it predates the tiers and stays on the base list,
 * across an interval change too, whatever the flags or the country say now.
 */
export function subscriptionPriceTier(metadata: Record<string, string> | null | undefined): PriceTier {
  const tier = metadata?.priceTier;
  return tier === "high" || tier === "low" ? tier : "base";
}

/** Per-month card price of one plan in one currency on the given tier. */
export function cardPlanPriceMinor(plan: PaidPlan, currency: CardCurrency, tier: PriceTier = "base"): { monthly: number; yearly: number } {
  const tiered = tier === "base" ? undefined : TIER_PRICES_MINOR[tier][currency]?.[plan];
  if (tiered) return tiered;
  return isExtraPlanCurrency(currency) ? PROPOSED_PLAN_PRICES_MINOR[plan][currency] : PLAN_PRICES_MINOR[plan][currency];
}

/**
 * Per-month card prices on the company's terms, the shape of
 * PLAN_PRICES_MINOR (the billing panel picks from its keys): every offered
 * currency on the base list, the one locked currency otherwise.
 */
export function cardPricesMinor(
  terms: Pick<CheckoutTerms, "tier" | "currencies">,
): Record<PaidPlan, Partial<Record<CardCurrency, { monthly: number; yearly: number }>>> {
  const row = (plan: PaidPlan) => Object.fromEntries(terms.currencies.map((c) => [c, cardPlanPriceMinor(plan, c, terms.tier)]));
  return { start: row("start"), plus: row("plus"), business: row("business") };
}

/**
 * What one card period costs: periodPriceMinor for CZK and EUR on the base
 * list, the tier or the proposed table otherwise. Checkout and the interval
 * switch send it as inline price_data, so Stripe needs no Price objects per
 * currency or tier.
 */
export function cardPeriodPriceMinor(plan: PaidPlan, currency: CardCurrency, interval: "month" | "year", tier: PriceTier = "base"): number {
  if (!isExtraPlanCurrency(currency) && cardPlanPriceMinor(plan, currency, tier) === PLAN_PRICES_MINOR[plan][currency]) {
    return periodPriceMinor(plan, currency, interval);
  }
  const p = cardPlanPriceMinor(plan, currency, tier);
  return interval === "year" ? p.yearly * 12 : p.monthly;
}

/**
 * How far a market's plan list sits above the euro one: Plus per month in
 * that currency over Plus per month in euro. Packs and add-ons carry the
 * same mark-up, so a pack costs the same share of a plan in every market.
 */
export function marketFactor(currency: ExtraPlanCurrency): number {
  return PROPOSED_PLAN_PRICES_MINOR.plus[currency].monthly / PLAN_PRICES_MINOR.plus.EUR.monthly;
}

/** The smallest price at or above `minor` that isNaturalPricePoint() accepts. */
export function naturalPriceCeil(minor: number, currency: ExtraPlanCurrency): number {
  const at = Math.max(1, Math.ceil(minor));
  switch (currency) {
    case "CHF":
      return Math.ceil(at / 10) * 10;
    case "HUF":
      return Math.ceil(at / 1000) * 1000;
    case "SEK":
    case "NOK":
    case "DKK": {
      let whole = Math.ceil(at / 100);
      while (whole % 10 !== 5 && whole % 10 !== 9) whole++;
      return whole * 100;
    }
    default: {
      const base = Math.floor(at / 100) * 100;
      return [base + 49, base + 99, base + 149].find((p) => p >= at)!;
    }
  }
}

/**
 * A pack or add-on price in an extra currency: the euro price times the
 * market's factor, rounded up to the next local price point. Derived rather
 * than listed, so a change to PACKS or RECURRING_ADDONS carries over;
 * plan-currencies.spec.ts pins the resulting table.
 */
export function extraCurrencyAddonMinor(eurMinor: number, currency: ExtraPlanCurrency): number {
  return naturalPriceCeil(eurMinor * marketFactor(currency), currency);
}

export type AddonItem = { kind: "pack"; key: PackKey } | { kind: "addon"; key: RecurringAddonKey };

/** One pack or one unit of an add-on for a month, card price, in any card currency. */
export function cardAddonUnitPriceMinor(item: AddonItem, currency: CardCurrency): number {
  const list = item.kind === "pack" ? PACKS[item.key].price : RECURRING_ADDONS[item.key].price;
  return isExtraPlanCurrency(currency) ? extraCurrencyAddonMinor(list.EUR, currency) : list[currency];
}

/** A recurring add-on for one card period: twelve monthly prices for a year, as addonPeriodPriceMinor. */
export function cardAddonPeriodPriceMinor(addon: RecurringAddonKey, currency: CardCurrency, interval: "month" | "year"): number {
  const unit = cardAddonUnitPriceMinor({ kind: "addon", key: addon }, currency);
  return interval === "year" ? unit * 12 : unit;
}

type AddonPrice = {
  units: number;
  plans: readonly PlanKey[];
  card: Partial<Record<CardCurrency, number>>;
  transfer: Record<PlanCurrency, number>;
};

/**
 * Every pack and add-on with its card price in each of `currencies` (the
 * company's checkout currencies) and its transfer price in CZK and EUR, for
 * the billing page.
 */
export function addonPriceListFor(currencies: readonly CardCurrency[]): {
  packs: Record<PackKey, AddonPrice>;
  recurring: Record<RecurringAddonKey, AddonPrice>;
} {
  const entry = (item: AddonItem, units: number, plans: readonly PlanKey[]): AddonPrice => ({
    units,
    plans,
    card: Object.fromEntries(currencies.map((c) => [c, cardAddonUnitPriceMinor(item, c)])),
    transfer: { CZK: addonUnitPriceMinor(item, "CZK", "transfer"), EUR: addonUnitPriceMinor(item, "EUR", "transfer") },
  });
  return {
    packs: Object.fromEntries(PACK_KEYS.map((k) => [k, entry({ kind: "pack", key: k }, PACKS[k].units, PACKS[k].plans)])) as Record<PackKey, AddonPrice>,
    recurring: Object.fromEntries(
      RECURRING_ADDON_KEYS.map((k) => [k, entry({ kind: "addon", key: k }, RECURRING_ADDONS[k].units, RECURRING_ADDONS[k].plans)]),
    ) as Record<RecurringAddonKey, AddonPrice>,
  };
}
