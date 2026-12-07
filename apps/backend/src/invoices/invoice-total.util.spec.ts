import { describe, expect, it } from "vitest";
import { computeVatBreakdown, documentTaxRounding } from "./invoice-total.util";

// Two 10 % lines whose tax only rounds down to 167 when summed per rate first
// (167.5), and one 8 % line (98.96). Per line it would be 83 + 83 = 166, half
// up 168, two decimals 167.50: each wrong rule gives a different number.
const lines = [
  { quantity: "1", unitPrice: "837", vatRate: "10" },
  { quantity: "1", unitPrice: "838", vatRate: "10" },
  { quantity: "1", unitPrice: "1237", vatRate: "8" },
];

describe("computeVatBreakdown with a pack's tax rounding", () => {
  it("rounds the tax of each rate once, down to whole yen, for a Japanese seller", () => {
    const out = computeVatBreakdown(lines, { taxRounding: documentTaxRounding("JP", "JPY") });
    expect(out.byRate).toEqual([
      { vatRatePercent: 8, totalWithoutVat: 1237, vatAmount: 98, totalWithVat: 1335 },
      { vatRatePercent: 10, totalWithoutVat: 1675, vatAmount: 167, totalWithVat: 1842 },
    ]);
    expect(out.totalVat).toBe(265);
    expect(out.totalWithVat).toBe(3177);
  });

  it("rounds the base half up to the same unit", () => {
    const out = computeVatBreakdown([{ quantity: "1", unitPrice: "100.5", vatRate: "10" }], { taxRounding: documentTaxRounding("JP", "JPY") });
    expect(out.byRate[0]).toMatchObject({ totalWithoutVat: 101, vatAmount: 10 });
  });

  it("truncates to cents for a Japanese seller invoicing in dollars", () => {
    const out = computeVatBreakdown([{ quantity: "1", unitPrice: "10.99", vatRate: "10" }], { taxRounding: documentTaxRounding("JP", "USD") });
    expect(out.byRate[0].vatAmount).toBe(1.09);
  });

  it("keeps two decimals, half up, for everyone else", () => {
    expect(documentTaxRounding("CZ", "CZK")).toBeNull();
    expect(documentTaxRounding(null, "JPY")).toBeNull();
    const out = computeVatBreakdown(lines, { taxRounding: documentTaxRounding("CZ", "CZK") });
    expect(out.byRate.map((r) => r.vatAmount)).toEqual([98.96, 167.5]);
  });

  it("charges nothing under reverse charge, whatever the rounding", () => {
    const out = computeVatBreakdown(lines, { reverseCharge: true, taxRounding: documentTaxRounding("JP", "JPY") });
    expect(out.totalVat).toBe(0);
    expect(out.totalWithoutVat).toBe(2912);
  });
});
