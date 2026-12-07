import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { cardPeriodPriceMinor, eurPriceTierFor } from "./plan-currencies";

// /pricing per country (apps/frontend/lib/pricing-country.ts and
// pricing-caps.ts). apps/frontend has no test runner of its own, so the
// rules are checked here, against the real country packs and messages.
type Caps = { legacy: boolean; home: string; eurTier: string; paidOnSale: boolean; returnForm: string | null; xrechnung: boolean };
type Country = {
  chargeCurrencyFor: (home: string, flag?: string) => string;
  currencyOptions: (home: string, flag?: string) => string[];
  planLines: (plan: string, caps: Caps) => string[];
  planPrice: (plan: { key: string; price: Record<string, { monthly: number; yearly: number }> }, currency: string, eurTier?: string) => { monthly: number; yearly: number };
  compareRowApplies: (row: string, caps: Caps) => boolean;
  addonApplies: (key: string, caps: Caps) => boolean;
  standardsOf: (caps: Caps) => string[];
  packTaxVariant: (caps: Caps) => string | null;
  PLAN_LINES: Record<string, readonly (readonly [string, unknown])[]>;
  COMPOSED_LINES: readonly string[];
};
type Plans = {
  PLANS: { key: string; price: Record<string, { monthly: number; yearly: number }> }[];
  COMPARISON: { group: string; rows: [string, unknown][] }[];
};

const LOCALES = ["cs", "sk", "en", "de", "pl", "uk", "hu", "ro", "fr", "es", "it", "nl", "pt"];
const frontend = (path: string) => join(__dirname, "../../../frontend", path);
const messages = (locale: string) => JSON.parse(readFileSync(frontend(`messages/${locale}.json`), "utf8")) as { pricing: Record<string, any> };

describe("frontend /pricing per country", () => {
  let c: Country;
  let caps: (country: string) => Caps;
  let plans: Plans;
  beforeAll(async () => {
    // Computed paths keep the frontend files out of the backend's tsc program.
    c = (await import(frontend("lib/pricing-country.ts"))) as Country;
    caps = ((await import(frontend("lib/pricing-caps.ts"))) as { pricingCaps: typeof caps }).pricingCaps;
    plans = (await import(frontend("lib/plans.ts"))) as Plans;
  }, 60_000);

  it("charges koruna for CZ, euro for euro countries, and a local currency only behind the flag", () => {
    expect(c.chargeCurrencyFor(caps("CZ").home, "0")).toBe("CZK");
    expect(c.chargeCurrencyFor(caps("SK").home, "0")).toBe("EUR");
    expect(c.chargeCurrencyFor(caps("DE").home, "0")).toBe("EUR");
    expect(c.chargeCurrencyFor(caps("DE").home, "1")).toBe("EUR");
    expect(c.chargeCurrencyFor(caps("GB").home, "0")).toBe("EUR");
    expect(c.chargeCurrencyFor(caps("GB").home, "1")).toBe("GBP");
    expect(c.chargeCurrencyFor(caps("AU").home, "1")).toBe("AUD");
    // No proposed Hong Kong dollar price: euro even with the flag on.
    expect(c.chargeCurrencyFor(caps("HK").home, "1")).toBe("EUR");
    // Koruna is offered to a Czech company only.
    expect(c.currencyOptions(caps("CZ").home, "1")).toEqual(["CZK", "EUR"]);
    expect(c.currencyOptions(caps("DE").home, "1")).toEqual(["EUR"]);
    expect(c.currencyOptions(caps("GB").home, "0")).toEqual(["EUR"]);
    expect(c.currencyOptions(caps("GB").home, "1")).toEqual(["EUR", "GBP"]);
  });

  it("prices a plan in the proposed local currency, Free at zero", () => {
    const plus = plans.PLANS.find((p) => p.key === "plus")!;
    const free = plans.PLANS.find((p) => p.key === "free")!;
    expect(c.planPrice(plus, "EUR")).toEqual(plus.price.EUR);
    expect(c.planPrice(plus, "GBP")).toEqual({ monthly: 14.99, yearly: 12.49 });
    expect(c.planPrice(free, "AUD")).toEqual({ monthly: 0, yearly: 0 });
  });

  it("prices the richer euro countries from the higher euro list, only with PLAN_EUR_HIGH_TIER=1, as the backend bills them", () => {
    const plus = plans.PLANS.find((p) => p.key === "plus")!;
    const free = plans.PLANS.find((p) => p.key === "free")!;
    const eurPlus = (country: string) => {
      const k = caps(country);
      return c.planPrice(plus, c.chargeCurrencyFor(k.home, "1"), k.eurTier);
    };
    vi.stubEnv("PLAN_EUR_HIGH_TIER", "1");
    try {
      expect(eurPlus("DE")).toEqual({ monthly: 13.99, yearly: 11.49 });
      for (const country of ["AT", "NL", "BE", "LU", "IE", "FI", "FR"]) expect(caps(country).eurTier, country).toBe("high");
      expect(eurPlus("SK")).toEqual({ monthly: 11.99, yearly: 9.99 });
      expect(eurPlus("IT")).toEqual({ monthly: 11.99, yearly: 9.99 });
      for (const country of ["SK", "IT", "ES", "PT", "GR", "EE", "LV", "LT", "CY", "MT", "SI", "HR", "CZ", "GB"]) expect(caps(country).eurTier, country).toBe("base");
      // The tier is a euro thing: Free stays free, koruna and pounds ignore it.
      expect(c.planPrice(free, "EUR", "high")).toEqual({ monthly: 0, yearly: 0 });
      expect(c.planPrice(plus, "CZK", "high")).toEqual(plus.price.CZK);
      expect(c.planPrice(plus, "GBP", "high")).toEqual({ monthly: 14.99, yearly: 12.49 });
      // The same number the backend charges at checkout.
      for (const plan of ["start", "plus", "business"] as const) {
        const p = c.planPrice(plans.PLANS.find((x) => x.key === plan)!, "EUR", caps("DE").eurTier);
        expect(Math.round(p.monthly * 100), plan).toBe(cardPeriodPriceMinor(plan, "EUR", "month", eurPriceTierFor("DE", { PLAN_EUR_HIGH_TIER: "1" })));
        expect(Math.round(p.yearly * 100 * 12), plan).toBe(cardPeriodPriceMinor(plan, "EUR", "year", eurPriceTierFor("DE", { PLAN_EUR_HIGH_TIER: "1" })));
      }
    } finally {
      vi.unstubAllEnvs();
    }
    vi.stubEnv("PLAN_EUR_HIGH_TIER", "");
    try {
      expect(eurPlus("DE")).toEqual({ monthly: 11.99, yearly: 9.99 });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("keeps the Czech and Slovak lines to CZ and SK and gives a pack its own", () => {
    const de = caps("DE");
    expect(c.planLines("free", de).slice(0, 5)).toEqual(["docs", "users", "standards", "ai", "packTax"]);
    expect(c.planLines("free", caps("CZ")).slice(0, 5)).toEqual(["docs", "users", "isdoc", "ai", "czTax"]);
    expect(c.planLines("start", de)).not.toContain("pohoda");
    expect(c.planLines("start", de)).not.toContain("incomeTax");
    expect(c.planLines("plus", de)).not.toContain("vatFilings");
    expect(c.planLines("plus", caps("SK"))).toContain("vatFilings");
    expect(c.planLines("business", caps("CZ"))).toContain("netIncome");
    expect(c.planLines("business", caps("SK"))).not.toContain("netIncome");
    expect(c.standardsOf(de)).toEqual(["ubl", "xrechnung", "epcQr", "vies"]);
    expect(c.standardsOf(caps("AT"))).toEqual(["ubl", "epcQr", "vies"]);
    expect(c.standardsOf(caps("GB"))).toEqual(["ubl"]);
    expect(c.packTaxVariant(de)).toBe("calendar");
    expect(c.packTaxVariant(caps("GB"))).toBe("calendarReturn");
    expect(caps("GB").returnForm).toBe("VAT100");
    expect(c.packTaxVariant(caps("CZ"))).toBeNull();
  });

  it("filters the comparison rows and add-ons per country", () => {
    const de = caps("DE");
    for (const row of ["isdoc", "vatLimit", "annual", "vatFilings", "vatFilingsSk", "netIncome", "accountantExport", "returnSummary"]) {
      expect(c.compareRowApplies(row, de), row).toBe(false);
    }
    for (const row of ["standards", "packCalendar", "csvExport", "docs", "bank"]) expect(c.compareRowApplies(row, de), row).toBe(true);
    expect(c.compareRowApplies("returnSummary", caps("GB"))).toBe(true);
    for (const row of ["standards", "packCalendar", "returnSummary", "csvExport"]) expect(c.compareRowApplies(row, caps("CZ")), row).toBe(false);
    for (const key of ["vat_filings", "accounting_export", "extra_partner"]) expect(c.addonApplies(key, de), key).toBe(false);
    for (const key of ["vat_filings", "accounting_export", "extra_partner", "documents"]) expect(c.addonApplies(key, caps("CZ")), key).toBe(true);
  });

  it("marks paid plans on sale only where the business-buyer check can pass", () => {
    expect(caps("CZ").paidOnSale).toBe(true);
    expect(caps("DE").paidOnSale).toBe(true);
    for (const country of ["GB", "AU", "NZ", "CA", "US", "SG", "HK", "CH", "LI", "JP"]) expect(caps(country).paidOnSale, country).toBe(true);
    for (const country of ["NO", "AE", "KR"]) expect(caps(country).paidOnSale, country).toBe(false);
  });

  it("has every line, row and note in all locales", () => {
    const rows = plans.COMPARISON.flatMap((g) => g.rows.map(([row]) => row)).filter((row) => row !== "standards");
    for (const locale of LOCALES) {
      const p = messages(locale).pricing;
      for (const [plan, lines] of Object.entries(c.PLAN_LINES)) {
        for (const [id] of lines) {
          if (c.COMPOSED_LINES.includes(id)) continue;
          expect(typeof p.plans[plan].features[id], `${locale} ${plan}.${id}`).toBe("string");
        }
      }
      for (const key of ["ubl", "xrechnung", "ksef", "epcQr", "vies"]) expect(typeof p.standards[key], `${locale} standards.${key}`).toBe("string");
      for (const key of ["calendar", "calendarReturn", "return"]) expect(typeof p.packTax[key], `${locale} packTax.${key}`).toBe("string");
      for (const row of rows) expect(typeof p.compare.rows[row], `${locale} compare.rows.${row}`).toBe("string");
      for (const key of ["limitsNotePack", "notOnSale", "countryLabel"]) expect(typeof p[key], `${locale} ${key}`).toBe("string");
      expect(typeof p.addons.currencyNote, `${locale} addons.currencyNote`).toBe("string");
      expect(typeof p.faq.items[0].aOther, `${locale} faq 0`).toBe("string");
      expect(typeof p.faq.items[8].aOther, `${locale} faq 8`).toBe("string");
    }
  });

  it("shows a German company no Czech or Slovak feature in any language", () => {
    const de = caps("DE");
    const czech = /\b(CZ|SK)\b|ISDOC|ARES|Pohoda|Money S3|ČNB/;
    for (const locale of LOCALES) {
      const p = messages(locale).pricing;
      for (const plan of Object.keys(c.PLAN_LINES)) {
        for (const id of c.planLines(plan, de)) {
          if (c.COMPOSED_LINES.includes(id)) continue;
          expect(p.plans[plan].features[id], `${locale} ${plan}.${id}`).not.toMatch(czech);
        }
      }
      for (const row of plans.COMPARISON.flatMap((g) => g.rows.map(([r]) => r))) {
        if (!c.compareRowApplies(row, de) || row === "standards") continue;
        expect(p.compare.rows[row], `${locale} compare.rows.${row}`).not.toMatch(czech);
      }
      expect(p.limitsNotePack, locale).not.toMatch(czech);
      expect(p.faq.items[0].aOther, locale).not.toMatch(czech);
    }
  });
});
