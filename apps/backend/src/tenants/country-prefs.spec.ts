import { describe, expect, it } from "vitest";
import { countryPrefsSchema } from "./country-prefs";

describe("countryPrefsSchema", () => {
  it("stores the form's snake_case keys as camelCase, unset as null (the pack's default)", () => {
    expect(countryPrefsSchema.parse({ payment_qr: false, einvoice_format: "ubl", customer_registry: "DE" })).toEqual({
      paymentQr: false,
      taxStatusNote: null,
      einvoiceFormat: "ubl",
      czSkApps: null,
      customerRegistry: "DE",
    });
  });

  it("stores the registry picker's own default as no choice", () => {
    expect(countryPrefsSchema.parse({ customer_registry: "auto" }).customerRegistry).toBeNull();
  });

  it("rejects an unknown e-invoice format or registry", () => {
    expect(countryPrefsSchema.safeParse({ einvoice_format: "pdf" }).success).toBe(false);
    expect(countryPrefsSchema.safeParse({ customer_registry: "XX" }).success).toBe(false);
  });
});
