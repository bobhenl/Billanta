import { describe, expect, it } from "vitest";
import { tenantDocumentDefaults, tenantDocumentLanguage, tenantHomeCurrencyOf, tenantTaxCountry } from "./home-currency";

/** A select chain that resolves to `rows` however it is built. */
function fakeDb(rows: unknown[]) {
  const chain: Record<string, unknown> = {};
  for (const m of ["select", "from", "where", "limit"]) chain[m] = () => chain;
  chain.then = (resolve: (v: unknown) => unknown) => resolve(rows);
  return chain as never;
}

describe("tenant country helpers", () => {
  it("keeps the real tax country and its currency", () => {
    expect(tenantTaxCountry({ country: "de" })).toBe("DE");
    expect(tenantTaxCountry(null)).toBe("CZ");
    expect(tenantHomeCurrencyOf({ country: "SK" })).toBe("EUR");
    expect(tenantHomeCurrencyOf({ country: "PL" })).toBe("PLN");
    expect(tenantHomeCurrencyOf({ country: "CZ" })).toBe("CZK");
  });

  it("starts a document in the company's language, else by country", () => {
    expect(tenantDocumentLanguage({ country: "CZ", defaultLocale: "en" })).toBe("en");
    expect(tenantDocumentLanguage({ country: "SK", defaultLocale: "sk" })).toBe("sk");
    // A German company's UI may be German, which no PDF speaks yet: English, not Czech.
    expect(tenantDocumentLanguage({ country: "DE", defaultLocale: "de" })).toBe("en");
    expect(tenantDocumentLanguage({ country: "SK", defaultLocale: "de" })).toBe("sk");
    expect(tenantDocumentLanguage({ country: "CZ", defaultLocale: null })).toBe("cs");
  });

  it("reads the defaults of a new document from the tenant row", async () => {
    expect(await tenantDocumentDefaults(fakeDb([{ country: "SK", defaultLocale: "sk" }]), "t")).toEqual({ currency: "EUR", language: "sk" });
    expect(await tenantDocumentDefaults(fakeDb([{ country: "PL", defaultLocale: "pl" }]), "t")).toEqual({ currency: "PLN", language: "en" });
  });
});
