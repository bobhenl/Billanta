import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { cardPeriodPriceMinor, checkoutTerms, type PriceTier } from "./plan-currencies";

// /pricing per country (apps/frontend/lib/pricing-country.ts and
// pricing-caps.ts). apps/frontend has no test runner of its own, so the
// rules are checked here, against the real country packs and messages.
type Caps = { legacy: boolean; home: string; tier: PriceTier; locked: string | null; paidOnSale: boolean; returnForm: string | null; xrechnung: boolean };
type Country = {
  chargeCurrencyFor: (home: string, flag?: string) => string;
  currencyOptions: (home: string, flag?: string, locked?: string | null) => string[];
  initialCurrency: (caps: Caps, flag?: string) => string;
  fromPrice: (caps: Caps | null, flag?: string) => { value: number; currency: string };
  planLines: (plan: string, caps: Caps) => string[];
  planPrice: (plan: { key: string; price: Record<string, { monthly: number; yearly: number }> }, currency: string, tier?: PriceTier) => { monthly: number; yearly: number };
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
const messages = (locale: string) =>
  JSON.parse(readFileSync(frontend(`messages/${locale}.json`), "utf8")) as { pricing: Record<string, any>; comparePage: Record<string, any> };

type Marketing = {
  marketingFromPrice: (locale: string) => string;
  pricingMetaParams: (locale: string) => { start: string; plus: string };
  compareEntryPrice: (locale: string) => string;
};

/** Runs `fn` with the env vars set, then restores them. */
function withEnv<T>(env: Record<string, string>, fn: () => T): T {
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
  try {
    return fn();
  } finally {
    vi.unstubAllEnvs();
  }
}
const ALL = { PLAN_COUNTRY_TIERS: "1", PLAN_EUR_HIGH_TIER: "1", NEXT_PUBLIC_PLAN_EXTRA_CURRENCIES: "1" };
// Intl puts a narrow no-break space in some locales; compare on plain spaces.
const plain = (s: string) => s.replace(/[  ]/g, " ");

describe("frontend /pricing per country", () => {
  let c: Country;
  let caps: (country: string) => Caps;
  let plans: Plans;
  let m: Marketing;
  beforeAll(async () => {
    // Computed paths keep the frontend files out of the backend's tsc program.
    c = (await import(frontend("lib/pricing-country.ts"))) as Country;
    const capsModule = (await import(frontend("lib/pricing-caps.ts"))) as Marketing & { pricingCaps: typeof caps };
    caps = capsModule.pricingCaps;
    m = capsModule;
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

  it("keeps every EU/EEA country on the base list with a free choice, whatever the flags", () => {
    withEnv(ALL, () => {
      for (const country of ["DE", "AT", "NL", "FR", "SK", "CZ", "IT", "PL", "NO", "IS", "LI"]) {
        expect(caps(country).tier, country).toBe("base");
        expect(caps(country).locked, country).toBeNull();
      }
      const plus = plans.PLANS.find((p) => p.key === "plus")!;
      expect(c.planPrice(plus, c.initialCurrency(caps("DE")), caps("DE").tier)).toEqual({ monthly: 11.99, yearly: 9.99 });
      expect(c.currencyOptions(caps("PL").home, "1", caps("PL").locked)).toEqual(["EUR", "PLN"]);
    });
  });

  it("prices and locks a country outside the EU/EEA from its tier, only with PLAN_COUNTRY_TIERS=1, as the backend bills it", () => {
    const plus = plans.PLANS.find((p) => p.key === "plus")!;
    const shown = (country: string) => {
      const k = caps(country);
      return { currency: c.initialCurrency(k, "1"), options: c.currencyOptions(k.home, "1", k.locked), price: c.planPrice(plus, c.initialCurrency(k, "1"), k.tier) };
    };
    withEnv(ALL, () => {
      expect(shown("US")).toEqual({ currency: "USD", options: ["USD"], price: { monthly: 21.99, yearly: 17.99 } });
      expect(shown("CH")).toEqual({ currency: "CHF", options: ["CHF"], price: { monthly: 22.9, yearly: 18.9 } });
      expect(shown("GB")).toEqual({ currency: "GBP", options: ["GBP"], price: { monthly: 14.99, yearly: 12.49 } });
      expect(shown("JP")).toEqual({ currency: "EUR", options: ["EUR"], price: { monthly: 11.99, yearly: 9.99 } });
      expect(shown("TH")).toEqual({ currency: "EUR", options: ["EUR"], price: { monthly: 6.99, yearly: 5.99 } });
      // The same number checkout charges, country by country.
      for (const country of ["US", "CH", "GB", "JP", "TH", "CA", "AU", "SG", "HK", "NZ", "DE", "SK", "CZ"]) {
        const k = caps(country);
        const terms = checkoutTerms(country, { PLAN_COUNTRY_TIERS: "1", PLAN_EUR_HIGH_TIER: "1", PLAN_EXTRA_CURRENCIES: "1" });
        expect(k.tier, country).toBe(terms.tier);
        const currency = c.initialCurrency(k, "1");
        expect(currency, country).toBe(terms.defaultCurrency);
        for (const plan of ["start", "plus", "business"] as const) {
          const p = c.planPrice(plans.PLANS.find((x) => x.key === plan)!, currency, k.tier);
          expect(Math.round(p.monthly * 100), `${country} ${plan}`).toBe(cardPeriodPriceMinor(plan, terms.defaultCurrency, "month", terms.tier));
          expect(Math.round(p.yearly * 100 * 12), `${country} ${plan}`).toBe(cardPeriodPriceMinor(plan, terms.defaultCurrency, "year", terms.tier));
        }
      }
    });
    withEnv({ PLAN_EUR_HIGH_TIER: "1", NEXT_PUBLIC_PLAN_EXTRA_CURRENCIES: "1" }, () => {
      expect(caps("US")).toMatchObject({ tier: "base", locked: null });
      expect(shown("US")).toEqual({ currency: "USD", options: ["EUR", "USD"], price: { monthly: 17.99, yearly: 14.99 } });
    });
  });

  it("starts the 'from' price at the cheapest yearly plan on the country's list, base euro when the country is unknown", () => {
    withEnv(ALL, () => {
      expect(c.fromPrice(null)).toEqual({ value: 4.99, currency: "EUR" });
      expect(c.fromPrice(caps("CZ"))).toEqual({ value: 119, currency: "CZK" });
      expect(c.fromPrice(caps("DE"))).toEqual({ value: 4.99, currency: "EUR" });
      expect(c.fromPrice(caps("US"))).toEqual({ value: 9.99, currency: "USD" });
      expect(c.fromPrice(caps("TH"))).toEqual({ value: 2.99, currency: "EUR" });
    });
    // No pack open: German and English pages fall back to CZ, so the copy quotes the base euro price.
    withEnv({ ...ALL, EXTRA_COUNTRIES: "" }, () => {
      expect(plain(m.marketingFromPrice("de"))).toBe("4,99 €");
      expect(plain(m.marketingFromPrice("en"))).toBe("€4.99");
      expect(plain(m.marketingFromPrice("cs"))).toBe("119 Kč");
      expect(plain(m.marketingFromPrice("sk"))).toBe("4,99 €");
    });
    withEnv({ ...ALL, EXTRA_COUNTRIES: "US,DE" }, () => {
      expect(plain(m.marketingFromPrice("en"))).toBe("$9.99");
      expect(plain(m.marketingFromPrice("de"))).toBe("4,99 €");
      expect(plain(m.pricingMetaParams("en").start)).toBe("$9.99");
      expect(plain(m.pricingMetaParams("en").plus)).toBe("$17.99");
    });
    withEnv({ PLAN_COUNTRY_TIERS: "", NEXT_PUBLIC_PLAN_EXTRA_CURRENCIES: "1", EXTRA_COUNTRIES: "US" }, () => {
      expect(plain(m.marketingFromPrice("en"))).toBe("$7.99");
    });
  });

  // The comparison prose (comparePage.brands.*) quotes Billanta's Czech and Slovak prices in words. CZ and
  // SK are in the EU, so no flag may move them; if this fails, that prose is wrong too.
  it("keeps the comparison entry price on the base list the prose quotes", () => {
    withEnv(ALL, () => {
      for (const locale of LOCALES) {
        const expected = locale === "sk" ? c.fromPrice(caps("SK")) : c.fromPrice(caps("CZ"));
        expect(expected, locale).toEqual(locale === "sk" ? { value: 4.99, currency: "EUR" } : { value: 119, currency: "CZK" });
      }
      expect(plain(m.compareEntryPrice("cs"))).toBe("119 Kč");
      expect(plain(m.compareEntryPrice("sk"))).toBe("4,99 €");
    });
    const cs = JSON.stringify(messages("cs").comparePage);
    expect(cs).toContain("Billanta Start 119 Kč");
    expect(cs).toContain("Billanta Start 4,99 €");
  });

  it("has the price placeholders the pages fill in, in all locales", () => {
    for (const locale of LOCALES) {
      const msg = messages(locale);
      expect(msg.pricing.metaDescription, locale).toContain("{start}");
      expect(msg.pricing.metaDescription, locale).toContain("{plus}");
      expect(msg.comparePage.rows.entry.billanta, locale).toContain("{price}");
      expect(msg.pricing.metaDescription, locale).not.toMatch(/€|Kč|\$/);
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
