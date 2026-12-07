import { describe, expect, it, vi } from "vitest";
import type Stripe from "stripe";
import type { BuyerEvidence } from "./business-buyer";
import { checkoutMismatch, checkoutNoticeParams, stripeInvoiceSettings, syncStripeCustomer } from "./buyer-evidence";

const de: BuyerEvidence = {
  country: "DE",
  treatment: "eu_reverse_charge",
  proof: { kind: "vat_id", key: "dic", value: "DE136695976", label: "VAT ID", source: "vies" },
  vatId: "DE136695976",
  otherIds: [],
  vies: { state: "valid", consultationNumber: "WAPI1", requestDate: "2026-12-07", name: "ACME" },
};

const gb: BuyerEvidence = {
  country: "GB",
  treatment: "outside_eu",
  proof: { kind: "vat", key: "dic", value: "999999973", label: "VAT registration number", source: "format" },
  vatId: "999999973",
  otherIds: [
    { kind: "vat", key: "dic", label: "VAT registration number", value: "999999973" },
    { kind: "company", key: "ico", label: "Company number", value: "00445790" },
  ],
  vies: null,
};

const cz: BuyerEvidence = {
  country: "CZ",
  treatment: "domestic",
  proof: { kind: "ico", key: "ico", value: "27604977", label: "IČO", source: "format" },
  vatId: null,
  otherIds: [],
  vies: null,
};

const jp: BuyerEvidence = {
  country: "JP",
  treatment: "outside_eu",
  proof: { kind: "vat", key: "dic", value: "T7000012050002", label: "Invoice registration number", source: "format" },
  vatId: "T7000012050002",
  otherIds: [
    { kind: "vat", key: "dic", label: "Invoice registration number", value: "T7000012050002" },
    { kind: "company", key: "ico", label: "Corporate number", value: "7000012050002" },
  ],
  vies: null,
};

describe("Japanese buyers", () => {
  it("get both numbers in the header and the reverse-charge notice in the footer", () => {
    const s = stripeInvoiceSettings(jp, "en");
    expect(s.taxIds).toEqual([
      { type: "jp_trn", value: "T7000012050002" },
      { type: "jp_cn", value: "7000012050002" },
    ]);
    expect(s.footer).toContain("リバースチャージ方式");
    expect(s.footer).toContain("customer is liable to pay the consumption tax");
  });

  it("see the notice on the Checkout page before paying; nobody else does", () => {
    expect(checkoutNoticeParams(jp).custom_text?.submit.message).toMatch(/^Japanese consumption tax: reverse charge.*\n日本の消費税/s);
    expect(checkoutNoticeParams(gb)).toEqual({});
    expect(checkoutNoticeParams(de)).toEqual({});
  });
});

describe("stripeInvoiceSettings", () => {
  it("puts an EU buyer's VAT ID in the header and the reverse-charge note in the footer", () => {
    const s = stripeInvoiceSettings(de, "de");
    expect(s.taxIds).toEqual([{ type: "eu_vat", value: "DE136695976" }]);
    expect(s.customFields).toEqual([]);
    expect(s.footer).toMatch(/^Daň odvede zákazník.*\nReverse charge/s);
    expect(s.preferredLocales).toEqual(["en"]);
  });

  it("prints a UK VAT number as gb_vat and the company number as a custom field, with the outside-scope note", () => {
    const s = stripeInvoiceSettings(gb, "en");
    expect(s.taxIds).toEqual([{ type: "gb_vat", value: "GB999999973" }]);
    expect(s.customFields).toEqual([{ name: "Company number", value: "00445790" }]);
    expect(s.footer).toMatch(/^Plnění nepodléhá DPH v ČR.*\nOutside the scope of Czech VAT/s);
  });

  it("gives a Czech buyer its IČO, no note and Czech", () => {
    expect(stripeInvoiceSettings(cz, "cs")).toEqual({ taxIds: [], customFields: [{ name: "IČO", value: "27604977" }], footer: null, preferredLocales: ["cs"] });
  });
});

function stripeMock(existing: { id: string; type: string; value: string }[], createFails = false) {
  return {
    customers: {
      listTaxIds: vi.fn(async () => ({ data: existing })),
      deleteTaxId: vi.fn(async () => ({})),
      createTaxId: vi.fn(async () => {
        if (createFails) throw Object.assign(new Error("invalid"), { type: "StripeInvalidRequestError" });
        return {};
      }),
      update: vi.fn(async () => ({})),
    },
  };
}

describe("syncStripeCustomer", () => {
  it("replaces a tax ID the buyer typed earlier with the verified one", async () => {
    const stripe = stripeMock([{ id: "txi_old", type: "eu_vat", value: "DE999999999" }]);
    await syncStripeCustomer(stripe as unknown as Stripe, "cus_1", de, "de");
    expect(stripe.customers.deleteTaxId).toHaveBeenCalledWith("cus_1", "txi_old");
    expect(stripe.customers.createTaxId).toHaveBeenCalledWith("cus_1", { type: "eu_vat", value: "DE136695976" });
    expect(stripe.customers.update).toHaveBeenCalledWith("cus_1", {
      preferred_locales: ["en"],
      invoice_settings: { custom_fields: "", footer: expect.stringContaining("Reverse charge") },
    });
  });

  it("keeps a matching tax ID and removes duplicates", async () => {
    const stripe = stripeMock([
      { id: "txi_a", type: "eu_vat", value: "DE136695976" },
      { id: "txi_b", type: "eu_vat", value: "DE136695976" },
    ]);
    await syncStripeCustomer(stripe as unknown as Stripe, "cus_1", de, "cs");
    expect(stripe.customers.deleteTaxId.mock.calls).toEqual([["cus_1", "txi_b"]]);
    expect(stripe.customers.createTaxId).not.toHaveBeenCalled();
  });

  it("clears every tax ID and the footer of a Czech buyer", async () => {
    const stripe = stripeMock([{ id: "txi_x", type: "eu_vat", value: "CZ27604977" }]);
    await syncStripeCustomer(stripe as unknown as Stripe, "cus_1", cz, "cs");
    expect(stripe.customers.deleteTaxId).toHaveBeenCalledWith("cus_1", "txi_x");
    expect(stripe.customers.update).toHaveBeenCalledWith("cus_1", {
      preferred_locales: ["cs"],
      invoice_settings: { custom_fields: [{ name: "IČO", value: "27604977" }], footer: "" },
    });
  });

  it("prints a number Stripe refuses as a custom field instead", async () => {
    const stripe = stripeMock([], true);
    const s = await syncStripeCustomer(stripe as unknown as Stripe, "cus_1", gb, "en");
    expect(s.customFields).toEqual([
      { name: "Company number", value: "00445790" },
      { name: "VAT / tax ID", value: "GB999999973" },
    ]);
  });
});

describe("checkoutMismatch", () => {
  it("is false when the country and the VAT ID agree, or Checkout collected none", () => {
    expect(checkoutMismatch({ country: "DE", vatId: "DE136695976" }, { country: "DE", taxIds: [{ type: "eu_vat", value: "DE136695976" }] })).toBe(false);
    expect(checkoutMismatch({ country: "GB", vatId: "999999973" }, { country: "GB", taxIds: [{ type: "gb_vat", value: "GB999999973" }] })).toBe(false);
    expect(checkoutMismatch({ country: "GR", vatId: "EL094014201" }, { country: "GR", taxIds: [] })).toBe(false);
  });

  it("flags another billing country or another tax ID", () => {
    expect(checkoutMismatch({ country: "DE", vatId: "DE136695976" }, { country: "AT", taxIds: [] })).toBe(true);
    expect(checkoutMismatch({ country: "DE", vatId: "DE136695976" }, { country: "DE", taxIds: [{ type: "eu_vat", value: "DE111111111" }] })).toBe(true);
  });
});
