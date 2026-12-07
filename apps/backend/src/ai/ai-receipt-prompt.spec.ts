import { describe, expect, it } from "vitest";
import { z } from "zod/v4";
import { INVOICE_CURRENCIES } from "@faktur/cz-compliance";
import { aiCountryContext } from "./ai-country-context";
import { receiptSchema, receiptSystemPrompt } from "./ai-receipt-prompt";

const DAY = "2026-12-07";
const company = (country: string) => aiCountryContext({ country, vatStatus: "payer", dicVatPayer: true }, DAY);
const asText = (country: string) => receiptSystemPrompt(company(country)) + JSON.stringify(z.toJSONSchema(receiptSchema(company(country))));

describe("receipt prompt", () => {
  it("keeps the Czech-oriented prompt for CZ and SK", () => {
    for (const country of ["CZ", "SK"]) {
      const text = asText(country);
      expect(text).toContain("Czech/Slovak invoicing app");
      expect(text).toContain("IČO");
      expect(text).toContain("A short Czech description");
    }
  });

  it("is country-neutral for a pack country", () => {
    const text = asText("DE");
    expect(text).toContain("registered in Germany");
    expect(text).toContain("A short German description");
    for (const czech of ["Czech", "IČO", "DIČ", "DUZP", "uhrazeno", "dodavatel", "Variabilní"]) {
      expect(text).not.toContain(czech);
    }
    expect(asText("GB")).toContain("A short English description");
  });

  it("offers the shared invoice currencies, home currency first", () => {
    for (const [country, home] of [["CZ", "CZK"], ["DE", "EUR"], ["CH", "CHF"]] as const) {
      const options = receiptSchema(company(country)).shape.currency.options as string[];
      expect(options[0]).toBe(home);
      expect(new Set(options)).toEqual(new Set([home, ...INVOICE_CURRENCIES]));
    }
  });

  it("defaults an unprinted currency to the home currency for a pack country", () => {
    expect(receiptSystemPrompt(company("CH"))).toContain("when none is printed, CHF");
  });
});
