import { readFileSync } from "node:fs";
import { join } from "node:path";
import { EU_COUNTRIES } from "@faktur/cz-compliance";
import { describe, expect, it, vi } from "vitest";
import {
  COUNTRY_PRICE_TIERS,
  EUR_HIGH_TIER_COUNTRIES,
  EXTRA_PLAN_CURRENCIES,
  TIER_PRICES_MINOR,
  checkoutTerms,
  eurPriceTierFor,
  homePlanCurrency,
  isEeaCountry,
  offeredCheckoutCurrency,
  subscriptionPriceTier,
  PROPOSED_PLAN_PRICES_MINOR,
  cardPeriodPriceMinor,
  cardPlanPriceMinor,
  cardPricesMinor,
  eurEquivalentMinor,
  isNaturalPricePoint,
  offeredCardCurrency,
  cardCurrencyOf,
  offeredPlanCurrencies,
  type CardCurrency,
  type PriceTier,
} from "./plan-currencies";
import { PAID_PLANS, PLAN_PRICES_MINOR, periodPriceMinor } from "./plans";

const TIERS = { PLAN_COUNTRY_TIERS: "1" };
const ALL = { PLAN_COUNTRY_TIERS: "1", PLAN_EXTRA_CURRENCIES: "1", PLAN_EUR_HIGH_TIER: "1" };
const EEA = [...EU_COUNTRIES.map((c) => (c === "EL" ? "GR" : c)), "IS", "LI", "NO"];

describe("country price tiers", () => {
  it("keeps every EU/EEA country on the base list, whatever the flags (Regulation 2018/302)", () => {
    for (const c of EEA) {
      expect(isEeaCountry(c), c).toBe(true);
      const terms = checkoutTerms(c, ALL);
      expect(terms.tier, c).toBe("base");
      expect(terms.locked, c).toBe(false);
      // Free choice of every offered currency, the same base list in each.
      expect(terms.currencies, c).toEqual(offeredPlanCurrencies(ALL));
      expect(eurPriceTierFor(c, ALL), c).toBe("base");
    }
    // Even a country put back on the old list is refused.
    expect(eurPriceTierFor("DE", ALL, ["DE"])).toBe("base");
    expect(EUR_HIGH_TIER_COUNTRIES).toEqual([]);
  });

  it("has no EU/EEA country in the tier table", () => {
    for (const c of Object.keys(COUNTRY_PRICE_TIERS)) expect(isEeaCountry(c), c).toBe(false);
  });

  it("assigns the tiers from the GDP table", () => {
    expect(COUNTRY_PRICE_TIERS).toEqual({
      SG: "high", QA: "high", CH: "high", US: "high", HK: "high", AE: "high", SA: "high", AU: "high", BH: "high", CA: "high",
      GB: "base", KR: "base", NZ: "base", JP: "base", OM: "base",
      TH: "low",
    });
  });

  it("is off unless PLAN_COUNTRY_TIERS=1", () => {
    for (const env of [{}, { PLAN_COUNTRY_TIERS: "true" }, { PLAN_EXTRA_CURRENCIES: "1" }, { PLAN_EUR_HIGH_TIER: "1" }]) {
      const us = checkoutTerms("US", env);
      expect(us.tier).toBe("base");
      expect(us.locked).toBe(false);
      expect(us.currencies).toEqual(offeredPlanCurrencies(env));
    }
  });

  it("locks tier and currency to the country outside the EU/EEA", () => {
    // Without the extra currencies: USD is not offered, so euro on the country's tier.
    expect(checkoutTerms("US", TIERS)).toEqual({ tier: "high", currencies: ["EUR"], defaultCurrency: "EUR", locked: true });
    expect(checkoutTerms("TH", TIERS)).toEqual({ tier: "low", currencies: ["EUR"], defaultCurrency: "EUR", locked: true });
    expect(checkoutTerms("JP", TIERS)).toEqual({ tier: "base", currencies: ["EUR"], defaultCurrency: "EUR", locked: true });
    const both = { ...TIERS, PLAN_EXTRA_CURRENCIES: "1" };
    expect(checkoutTerms("US", both)).toEqual({ tier: "high", currencies: ["USD"], defaultCurrency: "USD", locked: true });
    expect(checkoutTerms("CH", both).currencies).toEqual(["CHF"]);
    expect(checkoutTerms("GB", both)).toEqual({ tier: "base", currencies: ["GBP"], defaultCurrency: "GBP", locked: true });
    // HKD and THB have no list, so euro; Canada its own dollar.
    expect(checkoutTerms("HK", both).currencies).toEqual(["EUR"]);
    expect(checkoutTerms("TH", both).currencies).toEqual(["EUR"]);
    expect(checkoutTerms("CA", both).currencies).toEqual(["CAD"]);
    expect(checkoutTerms("us", both).tier).toBe("high");
    // A country with no pack and no tier: base, still one currency.
    expect(checkoutTerms("BR", both)).toEqual({ tier: "base", currencies: ["USD"], defaultCurrency: "USD", locked: true });
  });

  it("refuses any other currency at checkout for a locked country", () => {
    const both = { ...TIERS, PLAN_EXTRA_CURRENCIES: "1" };
    expect(offeredCheckoutCurrency("usd", "US", both)).toBe("USD");
    expect(offeredCheckoutCurrency("eur", "US", both)).toBeNull();
    expect(offeredCheckoutCurrency("czk", "US", both)).toBeNull();
    expect(offeredCheckoutCurrency("eur", "TH", both)).toBe("EUR");
    expect(offeredCheckoutCurrency("usd", "TH", both)).toBeNull();
    // Inside the EU/EEA any offered currency, base list.
    expect(offeredCheckoutCurrency("czk", "DE", ALL)).toBe("CZK");
    expect(offeredCheckoutCurrency("usd", "SK", ALL)).toBe("USD");
    expect(offeredCheckoutCurrency("gbp", "NO", ALL)).toBe("GBP");
    // Flag off: the old free choice outside the EU too.
    expect(offeredCheckoutCurrency("czk", "US", { PLAN_EXTRA_CURRENCIES: "1" })).toBe("CZK");
  });

  it("defaults to the country's own currency, USD in the Americas, else EUR", () => {
    const on = { PLAN_EXTRA_CURRENCIES: "1" };
    expect(homePlanCurrency("CZ", on)).toBe("CZK");
    expect(homePlanCurrency("SK", on)).toBe("EUR");
    expect(homePlanCurrency("PL", on)).toBe("PLN");
    expect(homePlanCurrency("PL", {})).toBe("EUR");
    expect(homePlanCurrency("MX", on)).toBe("USD");
    expect(homePlanCurrency("MX", {})).toBe("EUR");
    expect(homePlanCurrency("JP", on)).toBe("EUR");
    // A tier without the country's currency falls back the same way.
    expect(homePlanCurrency("NZ", on, "low")).toBe("EUR");
    expect(homePlanCurrency("CA", on, "low")).toBe("USD");
    expect(checkoutTerms("CZ", on).defaultCurrency).toBe("CZK");
    expect(checkoutTerms("PL", on).defaultCurrency).toBe("PLN");
  });

  it("prices the same plan differently per tier", () => {
    expect(cardPeriodPriceMinor("plus", "EUR", "month", checkoutTerms("US", TIERS).tier)).toBe(1399);
    expect(cardPeriodPriceMinor("plus", "EUR", "month", checkoutTerms("JP", TIERS).tier)).toBe(1199);
    expect(cardPeriodPriceMinor("plus", "EUR", "month", checkoutTerms("TH", TIERS).tier)).toBe(699);
    expect(cardPeriodPriceMinor("plus", "EUR", "month", checkoutTerms("DE", ALL).tier)).toBe(1199);
    expect(cardPeriodPriceMinor("business", "USD", "year", "high")).toBe(3499 * 12);
    expect(cardPeriodPriceMinor("start", "USD", "year", "low")).toBe(349 * 12);
    expect(cardPeriodPriceMinor("start", "USD", "year", "base")).toBe(799 * 12);
    // A tier without the currency is the base list, never another currency's numbers.
    expect(cardPeriodPriceMinor("plus", "CZK", "month", "high")).toBe(28900);
    expect(cardPeriodPriceMinor("plus", "PLN", "month", "low")).toBe(4999);
  });

  it("keeps high above base above low, the yearly discount, the ladder and local price points", () => {
    for (const tier of ["high", "low"] as const) {
      for (const [currency, byPlan] of Object.entries(TIER_PRICES_MINOR[tier]) as [CardCurrency, Record<string, { monthly: number; yearly: number }>][]) {
        for (const plan of PAID_PLANS) {
          const p = byPlan[plan]!;
          const base = cardPlanPriceMinor(plan, currency, "base");
          for (const k of ["monthly", "yearly"] as const) {
            if (tier === "high") expect(p[k], `${tier} ${currency} ${plan} ${k}`).toBeGreaterThan(base[k]);
            else expect(p[k], `${tier} ${currency} ${plan} ${k}`).toBeLessThan(base[k]);
            if (currency !== "EUR" && currency !== "CZK") expect(isNaturalPricePoint(p[k], currency), `${currency} ${p[k]}`).toBe(true);
          }
          expect(p.yearly).toBeLessThan(p.monthly);
        }
        expect(byPlan.start!.monthly).toBeLessThan(byPlan.plus!.monthly);
        expect(byPlan.plus!.monthly).toBeLessThan(byPlan.business!.monthly);
      }
    }
  });

  it("has a price list in the currency every tiered country is locked to", () => {
    const both = { ...TIERS, PLAN_EXTRA_CURRENCIES: "1" };
    for (const [country, tier] of Object.entries(COUNTRY_PRICE_TIERS)) {
      const terms = checkoutTerms(country, both);
      expect(terms.tier, country).toBe(tier);
      if (tier !== "base") expect(TIER_PRICES_MINOR[tier][terms.defaultCurrency], `${country} ${terms.defaultCurrency}`).toBeDefined();
    }
  });

  it("lists only the locked currency on a country's list, every offered one in the EU", () => {
    const both = { ...TIERS, PLAN_EXTRA_CURRENCIES: "1" };
    expect(cardPricesMinor(checkoutTerms("US", both)).plus).toEqual({ USD: { monthly: 2199, yearly: 1799 } });
    expect(cardPricesMinor(checkoutTerms("TH", both)).plus).toEqual({ EUR: { monthly: 699, yearly: 599 } });
    expect(cardPricesMinor(checkoutTerms("DE", ALL)).plus.EUR).toEqual(PLAN_PRICES_MINOR.plus.EUR);
    expect(Object.keys(cardPricesMinor(checkoutTerms("DE", ALL)).plus)).toEqual(offeredPlanCurrencies(ALL));
  });

  it("keeps a subscription on the tier it was sold at", () => {
    expect(subscriptionPriceTier({ plan: "plus", priceTier: "high" })).toBe("high");
    expect(subscriptionPriceTier({ plan: "plus", priceTier: "low" })).toBe("low");
    expect(subscriptionPriceTier({ plan: "plus", priceTier: "base" })).toBe("base");
    expect(subscriptionPriceTier({ plan: "plus", priceTier: "nonsense" })).toBe("base");
    expect(subscriptionPriceTier({ plan: "plus" })).toBe("base");
    expect(subscriptionPriceTier(null)).toBe("base");
  });

  // apps/frontend/lib/plan-currencies.ts is what /pricing shows; it must price and lock as checkout does.
  it("matches the frontend copy", async () => {
    const src = readFileSync(join(__dirname, "../../../frontend/lib/plan-currencies.ts"), "utf8");
    const front = (await import(join(__dirname, "../../../frontend/lib/plan-currencies.ts"))) as {
      COUNTRY_PRICE_TIERS: Record<string, PriceTier>;
      TIER_PRICES: Record<string, Record<string, Record<string, { monthly: number; yearly: number }>>>;
      EUR_HIGH_TIER_COUNTRIES: readonly string[];
      pricingTerms: (country: string, home: string, eu: boolean, flags: { tiers?: string; eurHigh?: string; extra?: string }) => { tier: PriceTier; locked: string | null };
    };
    expect(front.COUNTRY_PRICE_TIERS).toEqual(COUNTRY_PRICE_TIERS);
    const toMinor = (byCur: Record<string, Record<string, { monthly: number; yearly: number }>>) =>
      Object.fromEntries(
        Object.entries(byCur).map(([c, byPlan]) => [
          c,
          Object.fromEntries(Object.entries(byPlan).map(([plan, p]) => [plan, { monthly: Math.round(p.monthly * 100), yearly: Math.round(p.yearly * 100) }])),
        ]),
      );
    expect(toMinor(front.TIER_PRICES.high!)).toEqual(TIER_PRICES_MINOR.high);
    expect(toMinor(front.TIER_PRICES.low!)).toEqual(TIER_PRICES_MINOR.low);
    expect([...front.EUR_HIGH_TIER_COUNTRIES]).toEqual([...EUR_HIGH_TIER_COUNTRIES]);
    const { homeCurrencyForCountry, isEuCountry } = await import("@faktur/cz-compliance");
    const countries = [...EEA, ...Object.keys(COUNTRY_PRICE_TIERS), "BR", "MX", "IN", "UA", "ZA", ""];
    for (const env of [{}, TIERS, { PLAN_EXTRA_CURRENCIES: "1" }, ALL] as Record<string, string | undefined>[]) {
      for (const c of countries) {
        const back = checkoutTerms(c, env);
        const got = front.pricingTerms(c, c ? homeCurrencyForCountry(c) : "", c ? isEuCountry(c) : false, {
          tiers: env.PLAN_COUNTRY_TIERS,
          eurHigh: env.PLAN_EUR_HIGH_TIER,
          extra: env.PLAN_EXTRA_CURRENCIES,
        });
        expect(got, `${c} ${JSON.stringify(env)}`).toEqual({ tier: back.tier, locked: back.locked ? back.defaultCurrency : null });
      }
    }
    expect(src.includes("Regulation (EU) 2018/302")).toBe(true);
  });
});

describe("proposed prices in more currencies", () => {
  it("follow the EUR price in CEE and sit 1.1–1.8× above it in richer markets", () => {
    const eurParity = new Set(["PLN", "HUF", "RON"]);
    for (const plan of PAID_PLANS) {
      for (const currency of EXTRA_PLAN_CURRENCIES) {
        const [min, max] = eurParity.has(currency) ? [0.9, 1.1] : [1.1, 1.8];
        for (const interval of ["monthly", "yearly"] as const) {
          const ratio = PROPOSED_PLAN_PRICES_MINOR[plan][currency][interval] / eurEquivalentMinor(plan, interval, currency);
          expect(ratio, `${plan} ${currency} ${interval}`).toBeGreaterThan(min);
          expect(ratio, `${plan} ${currency} ${interval}`).toBeLessThan(max);
        }
      }
    }
  });

  it("sit on local price points", () => {
    for (const plan of PAID_PLANS) {
      for (const currency of EXTRA_PLAN_CURRENCIES) {
        const { monthly, yearly } = PROPOSED_PLAN_PRICES_MINOR[plan][currency];
        expect(isNaturalPricePoint(monthly, currency), `${plan} ${currency} monthly`).toBe(true);
        expect(isNaturalPricePoint(yearly, currency), `${plan} ${currency} yearly`).toBe(true);
      }
    }
  });

  it("keep the yearly discount and the plan ladder", () => {
    for (const currency of EXTRA_PLAN_CURRENCIES) {
      const [start, plus, business] = PAID_PLANS.map((p) => PROPOSED_PLAN_PRICES_MINOR[p][currency]);
      for (const p of [start, plus, business]) expect(p.yearly).toBeLessThan(p.monthly);
      expect(start.monthly).toBeLessThan(plus.monthly);
      expect(plus.monthly).toBeLessThan(business.monthly);
    }
  });

  it("knows a price point from an odd price", () => {
    expect(isNaturalPricePoint(4999, "PLN")).toBe(true);
    expect(isNaturalPricePoint(5000, "PLN")).toBe(false);
    expect(isNaturalPricePoint(649, "USD")).toBe(true);
    expect(isNaturalPricePoint(429, "GBP")).toBe(false);
    expect(isNaturalPricePoint(590, "CHF")).toBe(true);
    expect(isNaturalPricePoint(595, "CHF")).toBe(false);
    expect(isNaturalPricePoint(239000, "HUF")).toBe(true);
    expect(isNaturalPricePoint(239500, "HUF")).toBe(false);
    expect(isNaturalPricePoint(6900, "SEK")).toBe(true);
    expect(isNaturalPricePoint(4500, "DKK")).toBe(true);
    expect(isNaturalPricePoint(7000, "NOK")).toBe(false);
    expect(isNaturalPricePoint(6950, "SEK")).toBe(false);
    expect(isNaturalPricePoint(1999, "AUD")).toBe(true);
    expect(isNaturalPricePoint(1849, "NZD")).toBe(true);
    expect(isNaturalPricePoint(1850, "CAD")).toBe(false);
    expect(isNaturalPricePoint(749, "SGD")).toBe(true);
  });

  it("are off unless PLAN_EXTRA_CURRENCIES=1", () => {
    expect(offeredPlanCurrencies({})).toEqual(["CZK", "EUR"]);
    expect(offeredPlanCurrencies({ PLAN_EXTRA_CURRENCIES: "true" })).toEqual(["CZK", "EUR"]);
    expect(offeredPlanCurrencies({ PLAN_EXTRA_CURRENCIES: "1" })).toEqual(["CZK", "EUR", ...EXTRA_PLAN_CURRENCIES]);
  });

  it("let a card subscription run in an extra currency only with the flag", () => {
    expect(offeredCardCurrency("czk", {})).toBe("CZK");
    expect(offeredCardCurrency("pln", {})).toBeNull();
    expect(offeredCardCurrency("pln", { PLAN_EXTRA_CURRENCIES: "1" })).toBe("PLN");
    expect(offeredCardCurrency("xyz", { PLAN_EXTRA_CURRENCIES: "1" })).toBeNull();
  });

  it("keep the currency of a subscription that already runs in one after the flag is turned off", () => {
    vi.stubEnv("PLAN_EXTRA_CURRENCIES", "");
    expect(offeredCardCurrency("pln")).toBeNull();
    expect(cardCurrencyOf("pln")).toBe("PLN");
    expect(cardCurrencyOf("eur")).toBe("EUR");
    expect(cardCurrencyOf("jpy")).toBeNull();
    vi.unstubAllEnvs();
  });

  it("price a card period in an extra currency from the proposal", () => {
    expect(cardPeriodPriceMinor("plus", "PLN", "month")).toBe(4999);
    expect(cardPeriodPriceMinor("plus", "PLN", "year")).toBe(4199 * 12);
    expect(cardPeriodPriceMinor("start", "CZK", "year")).toBe(periodPriceMinor("start", "CZK", "year"));
  });

  it("list card prices for the offered currencies only", () => {
    expect(Object.keys(cardPricesMinor(checkoutTerms("CZ", {})).plus)).toEqual(["CZK", "EUR"]);
    const on = cardPricesMinor(checkoutTerms("CZ", { PLAN_EXTRA_CURRENCIES: "1" }));
    expect(Object.keys(on.plus)).toEqual(["CZK", "EUR", ...EXTRA_PLAN_CURRENCIES]);
    expect(on.business.HUF).toEqual(PROPOSED_PLAN_PRICES_MINOR.business.HUF);
  });

  // apps/frontend/lib/plan-currencies.ts is the copy /pricing would show.
  it("match the frontend copy", () => {
    const src = readFileSync(join(__dirname, "../../../frontend/lib/plan-currencies.ts"), "utf8");
    const m = /export const PROPOSED_PLAN_PRICES\b[^=]*=\s*(\{[\s\S]*?\n\})/.exec(src);
    if (!m) throw new Error("PROPOSED_PLAN_PRICES not found in apps/frontend/lib/plan-currencies.ts");
    const front = new Function(`return ${m[1]}`)() as Record<string, Record<string, { monthly: number; yearly: number }>>;
    const toMinor = Object.fromEntries(
      Object.entries(front).map(([plan, byCur]) => [
        plan,
        Object.fromEntries(Object.entries(byCur).map(([c, p]) => [c, { monthly: Math.round(p.monthly * 100), yearly: Math.round(p.yearly * 100) }])),
      ]),
    );
    expect(toMinor).toEqual(PROPOSED_PLAN_PRICES_MINOR);
    expect(/'PLN', 'HUF', 'RON', 'GBP', 'CHF', 'SEK', 'NOK', 'DKK', 'USD', 'AUD', 'NZD', 'CAD', 'SGD'/.test(src)).toBe(true);
    expect(/flag === '1' \? \['CZK', 'EUR', \.\.\.EXTRA_PLAN_CURRENCIES\] : \['CZK', 'EUR'\]/.test(src)).toBe(true);
  });
});
