import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ACCOUNTANT_SEATS,
  BANK_TRANSFER_SURCHARGE_PERCENT,
  FEATURE_MIN_PLAN,
  FEATURE_TASTE,
  PACKS,
  PLAN_LIMITS,
  RECURRING_ADDONS,
  PLAN_PARTNERS,
  CARD_TRIAL_DAYS,
  DEFAULT_TRIAL_DAYS,
  cardTrialEnabled,
  PLAN_PRICES_MINOR,
  TRIAL_PLAN,
  PACK_KEYS,
  PLAN_KEYS,
  packOnPlan,
  periodPriceMinor,
  transferPriceMinor,
  transferPricesMinor,
  trialDays,
  type PackKey,
  type PlanKey,
} from "./plans";

describe("transferPriceMinor", () => {
  it("adds the surcharge and rounds up to a whole koruna", () => {
    expect(transferPriceMinor(14900, "CZK")).toBe(16400); // 163.90
    expect(transferPriceMinor(23900, "CZK")).toBe(26300); // 262.90
    expect(transferPriceMinor(10000, "CZK")).toBe(11000); // exact stays exact
  });

  it("rounds euro up to a whole cent", () => {
    expect(transferPriceMinor(599, "EUR")).toBe(659); // 6.589
    expect(transferPriceMinor(1000, "EUR")).toBe(1100);
  });

  it("is always dearer than the card price", () => {
    for (const [, byCurrency] of Object.entries(PLAN_PRICES_MINOR)) {
      for (const [currency, p] of Object.entries(byCurrency) as [ "CZK" | "EUR", { monthly: number; yearly: number }][]) {
        expect(transferPriceMinor(p.monthly, currency)).toBeGreaterThan(p.monthly);
        expect(transferPriceMinor(p.yearly, currency)).toBeGreaterThan(p.yearly);
      }
    }
  });
});

describe("periodPriceMinor by method", () => {
  it("keeps the card price as it was (live subscribers' checkout amount)", () => {
    expect(periodPriceMinor("plus", "CZK", "month")).toBe(28900);
    expect(periodPriceMinor("plus", "CZK", "year", "card")).toBe(239 * 12 * 100);
  });

  it("charges twelve rounded transfer months for a year, not a rounded year", () => {
    expect(periodPriceMinor("plus", "CZK", "year", "transfer")).toBe(263 * 12 * 100);
    expect(periodPriceMinor("start", "CZK", "month", "transfer")).toBe(16400);
  });

  it("lists the same transfer prices the proformas charge", () => {
    expect(transferPricesMinor().business.CZK).toEqual({ monthly: 63700, yearly: 52700 });
  });
});

describe("frontend price list", () => {
  // apps/frontend/lib/plans.ts renders /pricing without the backend, so it
  // carries its own copy of the surcharge; this keeps the two from drifting.
  it("uses the same bank-transfer surcharge", () => {
    const src = readFileSync(join(__dirname, "../../../frontend/lib/plans.ts"), "utf8");
    const m = /BANK_TRANSFER_SURCHARGE_PERCENT\s*=\s*(\d+)/.exec(src);
    expect(Number(m?.[1])).toBe(BANK_TRANSFER_SURCHARGE_PERCENT);
  });

  // The comparison table is built from these, so a limit changed on one side
  // only would make the pricing page promise something the API refuses.
  const literal = (src: string, name: string) => {
    const m = new RegExp(`export const ${name}\\b[^=]*=\\s*(\\{[\\s\\S]*?\\n\\})`).exec(src);
    if (!m) throw new Error(`${name} not found in apps/frontend/lib/plans.ts`);
    return new Function(`return ${m[1]}`)() as unknown;
  };
  it("states the same limits, feature plans and tastes the backend enforces", () => {
    const src = readFileSync(join(__dirname, "../../../frontend/lib/plans.ts"), "utf8");
    expect(literal(src, "PLAN_LIMITS")).toEqual(PLAN_LIMITS);
    expect(literal(src, "FEATURE_MIN_PLAN")).toEqual(FEATURE_MIN_PLAN);
    expect(literal(src, "FEATURE_TASTE")).toEqual(FEATURE_TASTE);
    expect(literal(src, "PLAN_PARTNERS")).toEqual(PLAN_PARTNERS);
    expect(Number(/ACCOUNTANT_SEATS\s*=\s*(\d+)/.exec(src)?.[1])).toBe(ACCOUNTANT_SEATS);
  });

  it("sells the same packs and add-ons at the same prices", () => {
    const src = readFileSync(join(__dirname, "../../../frontend/lib/plans.ts"), "utf8");
    // The frontend writes whole units (49, 2), the backend minor units.
    const inMinor = (list: Record<string, { units: number; price: Record<string, number>; plans: readonly string[] }>) =>
      Object.fromEntries(
        Object.entries(list).map(([k, v]) => [k, { ...v, price: { CZK: Math.round(v.price.CZK * 100), EUR: Math.round(v.price.EUR * 100) } }]),
      );
    expect(inMinor(literal(src, "PACKS") as never)).toEqual(PACKS);
    expect(inMinor(literal(src, "RECURRING_ADDONS") as never)).toEqual(RECURRING_ADDONS);
  });
});

describe("welcome trial", () => {
  it("is 7 days of Plus, 30 with a card", () => {
    expect(TRIAL_PLAN).toBe("plus");
    expect(DEFAULT_TRIAL_DAYS).toBe(7);
    expect(CARD_TRIAL_DAYS).toBe(30);
  });

  it("offers the card extension only behind its flag and with Stripe", () => {
    expect(cardTrialEnabled({ TRIAL_CARD_EXTENSION: "1", STRIPE_SECRET_KEY: "sk" })).toBe(true);
    expect(cardTrialEnabled({ STRIPE_SECRET_KEY: "sk" })).toBe(false);
    expect(cardTrialEnabled({ TRIAL_CARD_EXTENSION: "1" })).toBe(false);
  });

  it("takes TRIAL_DAYS from the env, 0 switches it off, clamped to 90", () => {
    expect(trialDays(undefined)).toBe(DEFAULT_TRIAL_DAYS);
    expect(trialDays(" ")).toBe(DEFAULT_TRIAL_DAYS);
    expect(trialDays("7")).toBe(7);
    expect(trialDays("0")).toBe(0);
    expect(trialDays("-3")).toBe(0);
    expect(trialDays("365")).toBe(90);
    expect(trialDays("abc")).toBe(DEFAULT_TRIAL_DAYS);
  });

  // grant_welcome_trial (SQL) starts the trial and the frontend advertises it (the
  // pricing and signup pages read no backend), so each carries a copy.
  it("is granted as TRIAL_PLAN by grant_welcome_trial", () => {
    const src = readFileSync(join(__dirname, "../../drizzle/rls-policies.sql"), "utf8");
    const fn = src.slice(src.indexOf("CREATE OR REPLACE FUNCTION grant_welcome_trial("));
    const m = /SET trial_plan = '(\w+)'/.exec(fn);
    expect(m?.[1]).toBe(TRIAL_PLAN);
  });

  it("is advertised with the same plan and length by the frontend", () => {
    const src = readFileSync(join(__dirname, "../../../frontend/lib/plan.ts"), "utf8");
    expect(/export const TRIAL_PLAN[^=]*=\s*'(\w+)'/.exec(src)?.[1]).toBe(TRIAL_PLAN);
    expect(Number(/DEFAULT_TRIAL_DAYS\s*=\s*(\d+)/.exec(src)?.[1])).toBe(DEFAULT_TRIAL_DAYS);
    expect(Number(/CARD_TRIAL_DAYS\s*=\s*(\d+)/.exec(src)?.[1])).toBe(CARD_TRIAL_DAYS);
  });
});

describe("pack availability", () => {
  const order = (p: PlanKey) => PLAN_KEYS.indexOf(p);
  /**
   * A pack is offered on a plan exactly when it tops up something that plan
   * has: a finite monthly limit above zero (documents, AI credits, API
   * requests), or the free taste of a feature the plan does not include yet
   * (VAT filings, the accountant export).
   */
  const expected = (pack: PackKey, plan: PlanKey): boolean => {
    if (pack in PLAN_LIMITS) {
      const limit = PLAN_LIMITS[pack as keyof typeof PLAN_LIMITS][plan];
      return limit !== null && limit > 0;
    }
    const feature = pack as keyof typeof FEATURE_TASTE;
    return Boolean(FEATURE_TASTE[feature]) && order(plan) < order(FEATURE_MIN_PLAN[feature] as PlanKey);
  };

  it("offers every pack on every plan that has the limit it tops up, and nowhere else", () => {
    for (const pack of PACK_KEYS) for (const plan of PLAN_KEYS) expect([pack, plan, packOnPlan(pack, plan)]).toEqual([pack, plan, expected(pack, plan)]);
  });

  it("matches the matrix in the billing page brief", () => {
    expect(Object.fromEntries(PACK_KEYS.map((k) => [k, PLAN_KEYS.filter((p) => packOnPlan(k, p))]))).toEqual({
      documents: ["free"],
      ai_credits: ["free", "start", "plus", "business"],
      api_requests: ["start", "plus", "business"],
      vat_filings: ["free", "start"],
      accounting_export: ["free"],
    });
  });
});
