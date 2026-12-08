import { BadRequestException } from "@nestjs/common";
import { describe, expect, it } from "vitest";
import { issueRefusal } from "./issue-requirements";

// Fictitious companies. Rows carry only the columns the check reads.
const tenant = (over: Record<string, unknown> = {}) =>
  ({
    legalName: "Beispiel Software GmbH",
    ico: "HRB 99999",
    dic: "DE999999999",
    dicVatPayer: true,
    vatStatus: "payer",
    addressStreet: "Musterweg 1",
    addressCity: "Leipzig",
    addressPostalCode: "04109",
    addressCountry: "DE",
    country: "DE",
    registryNote: null,
    taxIds: null,
    ...over,
  }) as never;

const contact = (over: Record<string, unknown> = {}) =>
  ({
    legalName: "Fiktiv Handels AG",
    ico: "HRB 88888",
    dic: "DE888888888",
    isVatPayer: true,
    isPerson: false,
    addressStreet: "Testallee 3",
    addressCity: "Köln",
    addressPostalCode: "50667",
    addressCountry: "DE",
    email: null,
    ...over,
  }) as never;

const items = [{ description: "Beratung", quantity: "10", unitPrice: "100", vatRate: "19" }] as never[];
const invoice = (over: Record<string, unknown> = {}) =>
  ({ documentType: "invoice", reverseCharge: false, currency: "EUR", encAmounts: null, ...over }) as never;

const codeOf = (e: BadRequestException | null) => (e?.getResponse() as { error?: string } | undefined)?.error ?? null;
const issuesOf = (e: BadRequestException | null) =>
  ((e?.getResponse() as { issues?: { field: string; code: string }[] } | undefined)?.issues ?? []).map((i) => `${i.field}:${i.code}`);

describe("issueRefusal", () => {
  it("lets a complete German VAT invoice through", () => {
    expect(issueRefusal(invoice(), tenant(), contact(), items, null)).toBeNull();
  });

  it("blocks a pack company's VAT invoice without its VAT number or Steuernummer", () => {
    const e = issueRefusal(invoice(), tenant({ dic: null }), contact(), items, null);
    expect(codeOf(e)).toBe("invoice_requirements_missing");
    expect(issuesOf(e)).toEqual(["supplier:vatIdOrTaxNumberMissing"]);
    expect(issueRefusal(invoice(), tenant({ dic: null, taxIds: { tax: "21/815/08150" } }), contact(), items, null)).toBeNull();
  });

  it("blocks a missing buyer address and a reverse charge without the buyer's VAT number", () => {
    expect(issuesOf(issueRefusal(invoice(), tenant(), contact({ addressStreet: null }), items, null))).toEqual(["customer:addressIncomplete"]);
    const euBuyer = contact({ addressCountry: "AT", dic: null });
    expect(issuesOf(issueRefusal(invoice({ reverseCharge: true }), tenant(), euBuyer, items, null))).toEqual(["customer:dicMissingReverse"]);
  });

  it("only warns about a missing register number, and leaves warnings alone", () => {
    expect(issueRefusal(invoice(), tenant({ ico: null, country: "NL", addressCountry: "NL", dic: "NL999999999B01" }), contact({ addressCountry: "NL", dic: "NL888888888B01" }), items, null)).toBeNull();
  });

  it("leaves a Kleinunternehmer and a pro forma to the practical checks", () => {
    expect(issueRefusal(invoice(), tenant({ dic: null, vatStatus: "non_payer", dicVatPayer: false }), contact(), items, null)).toBeNull();
    expect(issueRefusal(invoice({ documentType: "proforma" }), tenant({ dic: null }), contact(), items, null)).toBeNull();
  });

  it("keeps CZ and SK on the advisory banner", () => {
    const cz = tenant({ country: "CZ", addressCountry: "CZ", dic: null });
    expect(issueRefusal(invoice({ currency: "CZK" }), cz, contact({ addressCountry: "CZ" }), items, null)).toBeNull();
    expect(issueRefusal(invoice(), tenant({ country: "SK", addressCountry: "SK", dic: null }), contact(), items, null)).toBeNull();
  });

  describe("art. 230: VAT in the home currency", () => {
    const se = (over: Record<string, unknown> = {}) =>
      tenant({ country: "SE", addressCountry: "SE", dic: "SE559999999901", ico: "559999-9999", ...over });
    const seBuyer = contact({ addressCountry: "SE", dic: "SE556666666601" });

    it("blocks a foreign-currency VAT invoice when no rate could be found", () => {
      expect(codeOf(issueRefusal(invoice({ currency: "EUR" }), se(), seBuyer, items, null))).toBe("exchange_rate_unavailable");
    });

    it("lets it through with a rate, in the home currency, without VAT or for a non-payer", () => {
      expect(issueRefusal(invoice({ currency: "EUR" }), se(), seBuyer, items, "11.2000000000")).toBeNull();
      expect(issueRefusal(invoice({ currency: "SEK" }), se(), seBuyer, items, null)).toBeNull();
      const euBuyer = contact({ addressCountry: "DE" });
      expect(issueRefusal(invoice({ currency: "EUR", reverseCharge: true }), se(), euBuyer, items, null)).toBeNull();
      expect(issueRefusal(invoice({ currency: "EUR" }), se({ vatStatus: "non_payer", dicVatPayer: false }), seBuyer, items, null)).toBeNull();
    });

    // Sealed items hold the placeholder (price 0, no rate), so the server sums the VAT to 0.
    it("asks for the rate when the amounts are sealed and the VAT is unknown", () => {
      expect(codeOf(issueRefusal(invoice({ currency: "EUR", encAmounts: `enc:v1:AAAAAAAAAAAAAAAA:${"Q".repeat(24)}` }), se(), seBuyer, [{ description: "Konsult", quantity: "1", unitPrice: "0", vatRate: null }] as never[], null))).toBe("exchange_rate_unavailable");
    });
  });
});
