import { INVOICE_CURRENCIES } from "@faktur/cz-compliance";
import { describe, expect, it } from "vitest";
import { invoiceFieldsSchema, updateInvoiceSchema } from "../invoices/dto/create-invoice.dto";
import { invoiceFormPrefsSchema } from "../tenants/invoice-form-prefs";
import { formatInvoiceAmount } from "../invoices/invoice-total.util";
import { unsupportedCurrencyChange } from "./invoice-currency";

// The currency field of a new document, as create, draft, template and recurring share it.
const createCurrency = invoiceFieldsSchema.pick({ currency: true });
const draft = (currency: string) => ({ currency });

describe("the document currency", () => {
  it("accepts every currency of the shared list on create, and only those", () => {
    for (const code of INVOICE_CURRENCIES) expect(createCurrency.safeParse(draft(code)).success, code).toBe(true);
    for (const code of ["BGN", "XDR", "ABC", "EURO"]) expect(createCurrency.safeParse(draft(code)).success, code).toBe(false);
  });

  it("normalises the case, so jpy is JPY", () => {
    const parsed = createCurrency.parse(draft(" jpy "));
    expect(parsed.currency).toBe("JPY");
  });

  it("names the error with a stable code", () => {
    const result = createCurrency.safeParse(draft("BGN"));
    expect(result.success ? [] : result.error.issues.map((i) => i.message)).toContain("unsupported_currency");
  });

  it("lets a PATCH keep a legacy currency but not switch to one", () => {
    expect(updateInvoiceSchema.safeParse({ currency: "BGN" }).success).toBe(true);
    expect(unsupportedCurrencyChange("BGN", "BGN")).toBe(false);
    expect(unsupportedCurrencyChange("BGN", "bgn")).toBe(false);
    expect(unsupportedCurrencyChange("EUR", "BGN")).toBe(true);
    expect(unsupportedCurrencyChange("BGN", "JPY")).toBe(false);
    expect(unsupportedCurrencyChange("EUR", undefined)).toBe(false);
  });

  it("checks the company's default currency against the same list", () => {
    expect(invoiceFormPrefsSchema.safeParse({ default_currency: "JPY" }).success).toBe(true);
    expect(invoiceFormPrefsSchema.safeParse({ default_currency: "BGN" }).success).toBe(false);
  });
});

describe("amounts in e-mails", () => {
  it("print the currency's minor units", () => {
    expect(formatInvoiceAmount(12345, "JPY")).toBe("12345 JPY");
    expect(formatInvoiceAmount(1815, "CZK")).toBe("1815.00 CZK");
  });
});
