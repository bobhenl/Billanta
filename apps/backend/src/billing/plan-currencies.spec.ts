import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  EXTRA_PLAN_CURRENCIES,
  PROPOSED_PLAN_PRICES_MINOR,
  eurEquivalentMinor,
  isNaturalPricePoint,
  offeredPlanCurrencies,
} from "./plan-currencies";
import { PAID_PLANS } from "./plans";

describe("proposed prices in more currencies", () => {
  it("stay within 10 % of the EUR price at the reference rate", () => {
    for (const plan of PAID_PLANS) {
      for (const currency of EXTRA_PLAN_CURRENCIES) {
        for (const interval of ["monthly", "yearly"] as const) {
          const ratio = PROPOSED_PLAN_PRICES_MINOR[plan][currency][interval] / eurEquivalentMinor(plan, interval, currency);
          expect(ratio, `${plan} ${currency} ${interval}`).toBeGreaterThan(0.9);
          expect(ratio, `${plan} ${currency} ${interval}`).toBeLessThan(1.1);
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
  });

  it("are off unless PLAN_EXTRA_CURRENCIES=1", () => {
    expect(offeredPlanCurrencies({})).toEqual(["CZK", "EUR"]);
    expect(offeredPlanCurrencies({ PLAN_EXTRA_CURRENCIES: "true" })).toEqual(["CZK", "EUR"]);
    expect(offeredPlanCurrencies({ PLAN_EXTRA_CURRENCIES: "1" })).toEqual(["CZK", "EUR", ...EXTRA_PLAN_CURRENCIES]);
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
    expect(/'PLN', 'HUF', 'RON', 'GBP', 'CHF', 'SEK', 'NOK', 'DKK', 'USD'/.test(src)).toBe(true);
    expect(/flag === '1' \? \['CZK', 'EUR', \.\.\.EXTRA_PLAN_CURRENCIES\] : \['CZK', 'EUR'\]/.test(src)).toBe(true);
  });
});
