import { describe, expect, it } from "vitest";
import { emailEinvoiceFormat } from "./einvoice-attachment";

describe("emailEinvoiceFormat", () => {
  it("attaches the country's default format when asked to", () => {
    expect(emailEinvoiceFormat("CZ", {}, true, "invoice")).toBe("isdoc");
    expect(emailEinvoiceFormat("DE", {}, true, "invoice")).toBe("xrechnung");
    expect(emailEinvoiceFormat("IE", {}, true, "invoice")).toBe("ubl");
    expect(emailEinvoiceFormat("JP", {}, true, "invoice")).toBeNull();
    expect(emailEinvoiceFormat("IE", {}, false, "invoice")).toBeNull();
  });

  it("follows the company's choice", () => {
    expect(emailEinvoiceFormat("CZ", { einvoiceFormat: "ubl" }, true, "invoice")).toBe("ubl");
    expect(emailEinvoiceFormat("AU", { einvoiceFormat: "ubl" }, true, "credit_note")).toBe("ubl");
    expect(emailEinvoiceFormat("IE", { einvoiceFormat: "none" }, true, "invoice")).toBeNull();
    // ISDOC is not offered to an Irish company; it keeps its default.
    expect(emailEinvoiceFormat("IE", { einvoiceFormat: "isdoc" }, true, "invoice")).toBe("ubl");
  });

  it("gives a proforma no UBL, which has no such document", () => {
    expect(emailEinvoiceFormat("IE", {}, true, "proforma")).toBeNull();
    expect(emailEinvoiceFormat("CZ", {}, true, "proforma")).toBe("isdoc");
  });
});
