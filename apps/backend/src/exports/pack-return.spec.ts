import { describe, expect, it } from "vitest";
import { countryPack } from "@faktur/cz-compliance";
import { packReturnCsv, packReturnTotals } from "./pack-return";

describe("packReturnTotals", () => {
  const issued = [
    { parts: [{ ratePercent: 20, base: 1000, vat: 200 }, { ratePercent: 0, base: 300, vat: 0 }], reverseCharge: false },
    { parts: [{ ratePercent: 0, base: 400, vat: 0 }], reverseCharge: true },
    // A credit note lowers the totals.
    { parts: [{ ratePercent: 20, base: -100, vat: -20 }], reverseCharge: false },
  ];
  const expenses = [
    { amount: 120, ratePercent: 20, reverseCharge: false },
    { amount: 50, ratePercent: 0, reverseCharge: false },
    { amount: 200, ratePercent: 20, reverseCharge: true },
  ];

  it("splits sales by rate and reverse charge, purchases into net and input tax", () => {
    const t = packReturnTotals(issued, expenses);
    expect(t.sales).toEqual({ standardNet: 900, tax: 180, zeroNet: 300, exemptNet: 0, euNet: 400 });
    expect(t.purchases).toEqual({ net: 350, tax: 20 });
    expect(t.byRate).toEqual([
      { rate: 20, net: 900, tax: 180 },
      { rate: 0, net: 700, tax: 0 },
    ]);
    expect(t.reverseChargePurchases).toBe(1);
  });

  it("feeds the GB VAT100 boxes", () => {
    const boxes = countryPack("GB")!.returnSummary!.boxes(packReturnTotals(issued, expenses));
    const box = (c: string) => boxes.find((b) => b.code === c)?.amount;
    expect(box("1")).toBe(180);
    expect(box("4")).toBe(20);
    expect(box("5")).toBe(160);
    expect(box("6")).toBe(1600);
    expect(box("7")).toBe(350);
  });

  it("writes a comma CSV with the source and the portal", () => {
    const form = countryPack("GB")!.returnSummary!;
    const csv = packReturnCsv(form, [{ code: "1", label: "VAT due, sales", amount: -1.5 }, { code: "9", label: "=cmd", amount: null }], "2026-Q1");
    expect(csv).toContain("1,\"VAT due, sales\",-1.50");
    expect(csv).toContain("9,'=cmd,");
    expect(csv).toContain(`File at,${form.portal.url}`);
  });
});
