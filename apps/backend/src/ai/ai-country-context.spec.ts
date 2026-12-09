import { describe, expect, it } from "vitest";
import { INVOICE_CURRENCIES } from "@faktur/cz-compliance";
import { aiCountryContext, guestAiCountryContext, aiDraftCurrencies, aiDraftDocumentFields, aiDraftReverseCharge, isAllowedAiRate } from "./ai-country-context";
import { applyPackRules, packContextLine, packSuggestionSchema, packSystemPrompt } from "./ai-pack-prompt";

const DAY = "2026-12-07";
const payer = (country: string, extra: Record<string, unknown> = {}) => ({ country, vatStatus: "payer", dicVatPayer: true, ...extra });

describe("guestAiCountryContext", () => {
  it("follows the visitor's country like a company there", () => {
    expect(guestAiCountryContext({ country: "CZ", locale: "cs", vatPayer: true }, DAY)).toMatchObject({ country: "CZ", legacy: true, buyerLookup: "ares", vatPayer: true });
    expect(guestAiCountryContext({ country: "ie", locale: "en", vatPayer: true }, DAY)).toMatchObject({ country: "IE", legacy: false, homeCurrency: "EUR", euVat: true, vatPayer: true });
    expect(guestAiCountryContext({ country: "DE", locale: "de", vatPayer: false }, DAY)).toMatchObject({ country: "DE", legacy: false, documentLanguage: "de", vatPayer: false });
    expect(guestAiCountryContext({ country: "JP", locale: "ja", vatPayer: true }, DAY)).toMatchObject({ country: "JP", legacy: false, homeCurrency: "JPY", euVat: false });
  });

  it("falls back to CZ for no country or one without a pack", () => {
    expect(guestAiCountryContext({ vatPayer: false }, DAY)).toMatchObject({ country: "CZ", legacy: true });
    expect(guestAiCountryContext({ country: "ZZ", vatPayer: false }, DAY)).toMatchObject({ country: "CZ", legacy: true });
  });

  it("expects the page language as input too", () => {
    expect(guestAiCountryContext({ country: "DE", locale: "cs", vatPayer: true }, DAY).inputLanguages).toContain("cs");
    expect(guestAiCountryContext({ country: "DE", locale: "de", vatPayer: true }, DAY).inputLanguages.filter((l) => l === "de")).toHaveLength(1);
  });
});

describe("aiCountryContext", () => {
  it("keeps a Czech company on the old rules: CZK first, the old currency set, 21/12/0, ARES", () => {
    const ctx = aiCountryContext(payer("CZ"), DAY);
    expect(ctx).toMatchObject({ country: "CZ", legacy: true, homeCurrency: "CZK", documentLanguage: "cs", buyerLookup: "ares", vatPayer: true, decimalSeparator: "," });
    expect(ctx.currencies.slice(0, ["CZK", "EUR", "USD", "GBP", "PLN"].length)).toEqual(["CZK", "EUR", "USD", "GBP", "PLN"]);
    expect(ctx.vatRates.map((r) => r.rate)).toEqual([21, 12, 0]);
    expect(ctx.inputLanguages).toEqual(["cs", "sk", "en"]);
  });

  it("gives a German company EUR, German input, 19/7/0, comma decimals and VIES", () => {
    const ctx = aiCountryContext(payer("DE"), DAY);
    expect(ctx).toMatchObject({ legacy: false, homeCurrency: "EUR", documentLanguage: "de", numberLocale: "de-DE", decimalSeparator: ",", groupSeparator: ".", dateOrder: "DMY", euVat: true, domesticReverseCharge: true, buyerLookup: "registry" });
    expect(ctx.currencies[0]).toBe("EUR");
    expect(ctx.currencies.slice(0, ["EUR", "USD", "GBP", "CZK", "PLN"].length)).toEqual(["EUR", "USD", "GBP", "CZK", "PLN"]);
    expect(ctx.inputLanguages[0]).toBe("de");
    expect(ctx.vatRates).toEqual([
      { rate: 19, kind: "standard" },
      { rate: 7, kind: "reduced" },
      { rate: 0, kind: "zero" },
    ]);
    expect(ctx.taxIdKinds.map((t) => t.kind)).toEqual(expect.arrayContaining(["vat", "company"]));
  });

  it("gives a British company GBP, 20/5/0, point decimals and no EU VAT", () => {
    const ctx = aiCountryContext(payer("GB"), DAY);
    expect(ctx).toMatchObject({ homeCurrency: "GBP", documentLanguage: "en", decimalSeparator: ".", groupSeparator: ",", dateOrder: "DMY", euVat: false });
    expect(ctx.currencies.slice(0, ["GBP", "EUR", "USD", "CZK", "PLN"].length)).toEqual(["GBP", "EUR", "USD", "CZK", "PLN"]);
    expect(ctx.vatRates.map((r) => r.rate)).toEqual([20, 5, 0]);
  });

  it("leaves a US company's sales tax open and reads dates month first", () => {
    const ctx = aiCountryContext(payer("US"), DAY);
    expect(ctx).toMatchObject({ homeCurrency: "USD", taxKind: "sales_tax", openRates: true, dateOrder: "MDY", euVat: false });
    expect(ctx.currencies[0]).toBe("USD");
  });

  it("gives a Swiss company CHF on top of the invoice currencies and the Swiss rates", () => {
    const ctx = aiCountryContext(payer("CH"), DAY);
    expect(ctx.homeCurrency).toBe("CHF");
    expect(ctx.currencies.slice(0, ["CHF", "EUR", "USD", "GBP", "CZK", "PLN"].length)).toEqual(["CHF", "EUR", "USD", "GBP", "CZK", "PLN"]);
    expect(ctx.vatRates.map((r) => r.rate)).toEqual([8.1, 3.8, 2.6, 0]);
    expect(ctx.inputLanguages).toEqual(["de", "fr", "it", "en"]);
    expect(ctx.decimalSeparator).toBe(".");
  });

  it("reads a Swedish date year first", () => {
    expect(aiCountryContext(payer("SE"), DAY).dateOrder).toBe("YMD");
  });

  it("takes vat_status over the legacy flag", () => {
    expect(aiCountryContext({ country: "DE", vatStatus: "non_payer", dicVatPayer: true }, DAY).vatPayer).toBe(false);
  });
});

describe("aiDraftCurrencies", () => {
  it("puts the home currency first without duplicating it", () => {
    expect(aiDraftCurrencies("EUR").slice(0, ["EUR", "USD", "GBP", "CZK", "PLN"].length)).toEqual(["EUR", "USD", "GBP", "CZK", "PLN"]);
    expect(aiDraftCurrencies("sek").slice(0, ["SEK", "EUR", "USD", "GBP", "CZK", "PLN"].length)).toEqual(["SEK", "EUR", "USD", "GBP", "CZK", "PLN"]);
  });
});

describe("aiDraftCurrencies against the shared list", () => {
  it("offers exactly the invoice currencies the form and API accept, once each", () => {
    const list = aiDraftCurrencies("CHF");
    expect(new Set(list).size).toBe(list.length);
    expect([...list].sort()).toEqual([...INVOICE_CURRENCIES].sort());
  });
});

describe("isAllowedAiRate", () => {
  it("accepts only the pack's rates for a payer", () => {
    const de = aiCountryContext(payer("DE"), DAY);
    expect(isAllowedAiRate(de, 19)).toBe(true);
    expect(isAllowedAiRate(de, 21)).toBe(false);
    expect(isAllowedAiRate(de, null)).toBe(true);
  });

  it("drops every rate for a business that charges no VAT", () => {
    expect(isAllowedAiRate(aiCountryContext({ country: "DE", vatStatus: "non_payer" }, DAY), 19)).toBe(false);
  });

  it("accepts a stated US sales-tax rate but not an impossible one", () => {
    const us = aiCountryContext(payer("US"), DAY);
    expect(isAllowedAiRate(us, 8.875)).toBe(true);
    expect(isAllowedAiRate(us, 45)).toBe(false);
    expect(isAllowedAiRate(us, -1)).toBe(false);
  });
});

describe("applyPackRules", () => {
  const item = (vat_rate: number | null) => ({ description: "x", quantity: 1, unit_price: 10, vat_rate });

  it("nulls a rate the pack does not have and keeps the ones it has", () => {
    const de = aiCountryContext(payer("DE"), DAY);
    const out = applyPackRules({ items: [item(21), item(7)], currency: "EUR", reverse_charge: false }, de);
    expect(out.items.map((i) => i.vat_rate)).toEqual([null, 7]);
  });

  it("falls back to the home currency and drops reverse charge for a non-payer", () => {
    const ch = aiCountryContext({ country: "CH", vatStatus: "non_payer" }, DAY);
    const out = applyPackRules({ items: [item(8.1)], currency: "XYZ", reverse_charge: true }, ch);
    expect(out).toMatchObject({ currency: "CHF", reverse_charge: false });
    expect(out.items[0]!.vat_rate).toBeNull();
  });
});

describe("pack prompt", () => {
  it("no longer assumes Czech or Slovak for a German company", () => {
    const prompt = packSystemPrompt(aiCountryContext(payer("DE"), DAY));
    expect(prompt).not.toMatch(/Czech|Slovak|CZK|IČO/);
    expect(prompt).toContain("Germany");
    expect(prompt).toContain("German");
    expect(prompt).toContain("19 % (standard), 7 % (reduced), 0 % (zero / exempt)");
    expect(prompt).toContain("Default currency is EUR");
    expect(prompt).toContain('decimal separator ","');
  });

  it("tells the model US sales tax is never guessed and dates are month first", () => {
    const prompt = packSystemPrompt(aiCountryContext(payer("US"), DAY));
    expect(prompt).toContain("depends on the state or province");
    expect(prompt).toContain("M-D-Y");
    expect(prompt).toContain("Default currency is USD");
  });

  it("states the non-payer rule in the context line", () => {
    expect(packContextLine(aiCountryContext({ country: "GB", vatStatus: "non_payer" }, DAY), DAY)).toContain("NOT registered for VAT, so vat_rate must be null");
  });

  it("limits the currency to the company's list", () => {
    const schema = packSuggestionSchema(aiCountryContext(payer("CH"), DAY));
    const base = { customer: { ico: null, vat_id: null, country: null, name: null }, items: [], due_in_days: null, issue_date: null, reverse_charge: false };
    expect(schema.safeParse({ ...base, currency: "CHF" }).success).toBe(true);
    expect(schema.safeParse({ ...base, currency: "XYZ" }).success).toBe(false);
  });
});

describe("Ireland, Germany and Japan against Czechia", () => {
  it("sends each country's own currency, rates, tax name, IDs and date separator", () => {
    const ie = aiCountryContext(payer("IE"), DAY);
    const de = aiCountryContext(payer("DE"), DAY);
    const jp = aiCountryContext(payer("JP"), DAY);
    const cz = aiCountryContext(payer("CZ"), DAY);
    expect(ie).toMatchObject({ homeCurrency: "EUR", documentLanguage: "en", taxName: "VAT", standardVatRate: 23, dateOrder: "DMY", dateSeparator: "/" });
    expect(ie.taxIdKinds.map((t) => t.label)).toEqual(expect.arrayContaining(["VAT number", "CRO number"]));
    expect(de).toMatchObject({ standardVatRate: 19, dateSeparator: "." });
    expect(jp).toMatchObject({ homeCurrency: "JPY", documentLanguage: "ja", numberLocale: "ja-JP", dateOrder: "YMD", dateSeparator: "/", euVat: false });
    expect(jp.vatRates.map((r) => r.rate)).toEqual([10, 8, 0]);
    expect(jp.inputLanguages[0]).toBe("ja");
    expect(cz).toMatchObject({ homeCurrency: "CZK", taxName: "DPH", dateSeparator: "." });
  });

  it("writes a Japanese prompt with yen, 10 / 8 % and year-first dates, and no Czech", () => {
    const prompt = packSystemPrompt(aiCountryContext(payer("JP"), DAY));
    expect(prompt).toContain("Japan");
    expect(prompt).toContain("Japanese");
    expect(prompt).toContain("Default currency is JPY");
    expect(prompt).toContain("10 % (standard), 8 % (reduced)");
    expect(prompt).toContain("Y-M-D");
    expect(prompt).not.toMatch(/Czech|Slovak|CZK|IČO|DPH/);
  });

  it("writes an Irish prompt with 23 % and the CRO number", () => {
    const prompt = packSystemPrompt(aiCountryContext(payer("IE"), DAY));
    expect(prompt).toContain("Ireland");
    expect(prompt).toContain("23 % (standard)");
    expect(prompt).toContain("CRO number");
    expect(prompt).not.toMatch(/Czech|Slovak|CZK|IČO|DPH/);
  });
});

describe("aiDraftReverseCharge / aiDraftDocumentFields", () => {
  it("ticks reverse charge for a German payer billing an Austrian VAT ID", () => {
    const de = aiCountryContext(payer("DE"), DAY);
    expect(aiDraftReverseCharge(de, { vatStatus: "payer" }, { vatId: "ATU13585627" })).toBe(true);
    expect(aiDraftReverseCharge(de, { vatStatus: "payer" }, { country: "AT", vatId: null })).toBe(false);
    expect(aiDraftReverseCharge(de, { vatStatus: "non_payer" }, { vatId: "ATU13585627" })).toBe(false);
  });

  it("ticks a domestic reverse charge only when said and the pack has one", () => {
    expect(aiDraftReverseCharge(aiCountryContext(payer("DE"), DAY), { vatStatus: "payer" }, { mentioned: true })).toBe(true);
    expect(aiDraftReverseCharge(aiCountryContext(payer("DE"), DAY), { vatStatus: "payer" }, { mentioned: false })).toBe(false);
    expect(aiDraftReverseCharge(aiCountryContext(payer("CH"), DAY), { vatStatus: "payer" }, { mentioned: true })).toBe(false);
  });

  it("sets the draft language for a pack country and leaves a Czech draft as it was", () => {
    expect(aiDraftDocumentFields(payer("DE"), DAY, { vatId: "FR40303265045" })).toEqual({ language: "de", reverseCharge: true });
    expect(aiDraftDocumentFields(payer("GB"), DAY, {})).toEqual({ language: "en", reverseCharge: false });
    expect(aiDraftDocumentFields(payer("CZ"), DAY, { vatId: "DE136695976", mentioned: true })).toEqual({ language: "cs" });
  });

  it("gives a Slovak company a Slovak draft and keeps the company's own document language", () => {
    expect(aiDraftDocumentFields(payer("SK"), DAY, { vatId: "DE136695976", mentioned: true })).toEqual({ language: "sk" });
    expect(aiDraftDocumentFields(payer("SK", { defaultLocale: "en" }), DAY, {})).toEqual({ language: "en" });
    expect(aiDraftDocumentFields(payer("CZ", { defaultLocale: "sk" }), DAY, {})).toEqual({ language: "sk" });
  });
});
