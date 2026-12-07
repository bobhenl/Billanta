import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  EXTRA_PLAN_CURRENCIES,
  PROPOSED_PLAN_PRICES_MINOR,
  cardPeriodPriceMinor,
  cardPricesMinor,
  eurEquivalentMinor,
  isNaturalPricePoint,
  offeredCardCurrency,
  cardCurrencyOf,
  offeredPlanCurrencies,
} from "./plan-currencies";
import { PAID_PLANS, periodPriceMinor } from "./plans";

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
