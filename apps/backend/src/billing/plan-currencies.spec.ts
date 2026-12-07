import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  EUR_HIGH_TIER_COUNTRIES,
  EUR_HIGH_TIER_PRICES_MINOR,
  EXTRA_PLAN_CURRENCIES,
  eurPriceTierFor,
  offeredCheckoutCurrency,
  subscriptionEurTier,
  PROPOSED_PLAN_PRICES_MINOR,
  cardPeriodPriceMinor,
  cardPricesMinor,
  eurEquivalentMinor,
  isNaturalPricePoint,
  offeredCardCurrency,
  cardCurrencyOf,
  offeredPlanCurrencies,
} from "./plan-currencies";
import { PAID_PLANS, PLAN_PRICES_MINOR, periodPriceMinor } from "./plans";

const ON = { PLAN_EUR_HIGH_TIER: "1" };

describe("higher euro list", () => {
  it("covers the eight richer euro countries and nobody else", () => {
    expect([...EUR_HIGH_TIER_COUNTRIES].sort()).toEqual(["AT", "BE", "DE", "FI", "FR", "IE", "LU", "NL"]);
    for (const c of EUR_HIGH_TIER_COUNTRIES) expect(eurPriceTierFor(c, ON), c).toBe("high");
    for (const c of ["SK", "CZ", "IT", "ES", "PT", "GR", "EE", "LV", "LT", "CY", "MT", "SI", "HR", "GB", "", null]) {
      expect(eurPriceTierFor(c, ON), String(c)).toBe("base");
    }
    expect(eurPriceTierFor("de", ON)).toBe("high");
  });

  it("is off unless PLAN_EUR_HIGH_TIER=1", () => {
    expect(eurPriceTierFor("DE", {})).toBe("base");
    expect(eurPriceTierFor("DE", { PLAN_EUR_HIGH_TIER: "true" })).toBe("base");
    expect(eurPriceTierFor("DE", { PLAN_EXTRA_CURRENCIES: "1" })).toBe("base");
  });

  it("prices Plus monthly at 13.99 € in Germany and 11.99 € in Slovakia and Italy", () => {
    expect(cardPeriodPriceMinor("plus", "EUR", "month", eurPriceTierFor("DE", ON))).toBe(1399);
    expect(cardPeriodPriceMinor("plus", "EUR", "month", eurPriceTierFor("SK", ON))).toBe(1199);
    expect(cardPeriodPriceMinor("plus", "EUR", "month", eurPriceTierFor("IT", ON))).toBe(1199);
    expect(cardPeriodPriceMinor("business", "EUR", "year", "high")).toBe(2299 * 12);
    expect(cardPeriodPriceMinor("start", "EUR", "year", "high")).toBe(599 * 12);
    // The tier is a euro thing: koruna and the extra currencies ignore it.
    expect(cardPeriodPriceMinor("plus", "CZK", "month", "high")).toBe(28900);
    expect(cardPeriodPriceMinor("plus", "PLN", "month", "high")).toBe(4999);
  });

  it("sits above the base euro list, keeps the yearly discount and the ladder", () => {
    expect(EUR_HIGH_TIER_PRICES_MINOR).toEqual({
      start: { monthly: 749, yearly: 599 },
      plus: { monthly: 1399, yearly: 1149 },
      business: { monthly: 2799, yearly: 2299 },
    });
    for (const plan of PAID_PLANS) {
      const p = EUR_HIGH_TIER_PRICES_MINOR[plan];
      expect(p.monthly).toBeGreaterThan(PLAN_PRICES_MINOR[plan].EUR.monthly);
      expect(p.yearly).toBeGreaterThan(PLAN_PRICES_MINOR[plan].EUR.yearly);
      expect(p.yearly).toBeLessThan(p.monthly);
    }
    expect(EUR_HIGH_TIER_PRICES_MINOR.start.monthly).toBeLessThan(EUR_HIGH_TIER_PRICES_MINOR.plus.monthly);
    expect(EUR_HIGH_TIER_PRICES_MINOR.plus.monthly).toBeLessThan(EUR_HIGH_TIER_PRICES_MINOR.business.monthly);
  });

  it("lets a company on the higher list check out in euro only", () => {
    const both = { ...ON, PLAN_EXTRA_CURRENCIES: "1" };
    expect(offeredCheckoutCurrency("eur", "DE", both)).toBe("EUR");
    expect(offeredCheckoutCurrency("czk", "DE", both)).toBeNull();
    expect(offeredCheckoutCurrency("pln", "FR", both)).toBeNull();
    expect(offeredCheckoutCurrency("czk", "SK", both)).toBe("CZK");
    expect(offeredCheckoutCurrency("czk", "DE", { PLAN_EXTRA_CURRENCIES: "1" })).toBe("CZK");
  });

  it("lists the higher euro prices alone for that list, the full table otherwise", () => {
    expect(cardPricesMinor({ PLAN_EXTRA_CURRENCIES: "1" }, "high").plus).toEqual({ EUR: { monthly: 1399, yearly: 1149 } });
    expect(cardPricesMinor({}, "base").plus).toEqual(PLAN_PRICES_MINOR.plus);
  });

  it("keeps a subscription sold before the list on the base prices", () => {
    expect(subscriptionEurTier({ plan: "plus", priceTier: "high" })).toBe("high");
    expect(subscriptionEurTier({ plan: "plus" })).toBe("base");
    expect(subscriptionEurTier(null)).toBe("base");
  });

  // apps/frontend/lib/plan-currencies.ts is what /pricing shows a German company.
  it("matches the frontend copy", () => {
    const src = readFileSync(join(__dirname, "../../../frontend/lib/plan-currencies.ts"), "utf8");
    const prices = /export const EUR_HIGH_TIER_PRICES\b[^=]*=\s*(\{[\s\S]*?\n\})/.exec(src);
    const countries = /export const EUR_HIGH_TIER_COUNTRIES\s*=\s*(\[[^\]]*\])/.exec(src);
    if (!prices || !countries) throw new Error("EUR_HIGH_TIER_PRICES or EUR_HIGH_TIER_COUNTRIES not found in apps/frontend/lib/plan-currencies.ts");
    const front = new Function(`return ${prices[1]}`)() as Record<string, { monthly: number; yearly: number }>;
    const toMinor = Object.fromEntries(Object.entries(front).map(([plan, p]) => [plan, { monthly: Math.round(p.monthly * 100), yearly: Math.round(p.yearly * 100) }]));
    expect(toMinor).toEqual(EUR_HIGH_TIER_PRICES_MINOR);
    expect(new Function(`return ${countries[1]}`)()).toEqual([...EUR_HIGH_TIER_COUNTRIES]);
    expect(/flag === '1' && \(EUR_HIGH_TIER_COUNTRIES as readonly string\[\]\)\.includes/.test(src)).toBe(true);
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
    expect(Object.keys(cardPricesMinor({}).plus)).toEqual(["CZK", "EUR"]);
    const on = cardPricesMinor({ PLAN_EXTRA_CURRENCIES: "1" });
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
