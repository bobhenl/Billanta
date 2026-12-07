import { describe, expect, it } from "vitest";
import { ecSalesList, ecSalesListCsv, monthRange, type PlatformSale } from "./ec-sales-list";

const sale = (over: Partial<PlatformSale>): PlatformSale => ({
  source: "stripe",
  ref: "in_1",
  tenant_id: "t1",
  company_name: "ACME GmbH",
  tenant_country: "DE",
  paid_at: "2026-11-10T10:00:00Z",
  currency: "EUR",
  amount_minor: 1000,
  buyer_country: "DE",
  buyer_vat_id: "DE136695976",
  ...over,
});

// EUR 25.00 CZK, USD 22.50 CZK; a different EUR rate on another day so the day matters.
const rates = async (currency: string, date: Date) =>
  currency === "CZK" ? 1 : currency === "EUR" ? (date.getUTCDate() === 20 ? 24 : 25) : currency === "USD" ? 22.5 : null;

describe("ecSalesList", () => {
  it("sums each buyer VAT ID in whole CZK at the rate of the payment day, supply code 3", async () => {
    const r = await ecSalesList(
      [
        sale({ ref: "in_1" }),
        sale({ ref: "in_2", paid_at: "2026-11-20T10:00:00Z", amount_minor: 1050 }),
        sale({ ref: "PF-1", source: "proforma", currency: "CZK", amount_minor: 19900, buyer_vat_id: "136695976" }),
      ],
      rates,
    );
    // 10.00 * 25 + 10.50 * 24 + 199 = 250 + 252 + 199
    expect(r.lines).toEqual([{ country: "DE", vatNumber: "136695976", supplyCode: 3, count: 3, valueCzk: 701, refs: ["in_1", "in_2", "PF-1"] }]);
    expect(r.issues).toEqual([]);
  });

  it("leaves out Czech buyers and buyers outside the EU", async () => {
    const r = await ecSalesList(
      [
        sale({ buyer_country: "CZ", tenant_country: "CZ", buyer_vat_id: "CZ27604977" }),
        sale({ buyer_country: "GB", tenant_country: "GB", buyer_vat_id: null, currency: "USD" }),
        sale({ buyer_country: "US", tenant_country: "US", buyer_vat_id: null }),
      ],
      rates,
    );
    expect(r).toEqual({ lines: [], issues: [] });
  });

  it("writes Greece as EL and keeps Slovak buyers", async () => {
    const r = await ecSalesList(
      [sale({ buyer_country: "GR", buyer_vat_id: "EL094014201" }), sale({ ref: "in_sk", buyer_country: "SK", buyer_vat_id: "SK2020317068" })],
      rates,
    );
    expect(r.lines.map((l) => [l.country, l.vatNumber])).toEqual([
      ["EL", "094014201"],
      ["SK", "2020317068"],
    ]);
  });

  it("flags a sale without a VAT ID, with another country's VAT ID or without a rate instead of guessing", async () => {
    const r = await ecSalesList(
      [
        sale({ ref: "a", buyer_vat_id: null }),
        sale({ ref: "b", buyer_vat_id: "FR12345678901" }),
        sale({ ref: "c", currency: "XYZ" }),
      ],
      rates,
    );
    expect(r.lines).toEqual([]);
    expect(r.issues.map((i) => [i.ref, i.reason])).toEqual([
      ["a", "missing_vat_id"],
      ["b", "vat_id_country_differs"],
      ["c", "missing_rate"],
    ]);
  });

  it("falls back to the company's tax country when Stripe had no address", async () => {
    const r = await ecSalesList([sale({ buyer_country: null, tenant_country: "AT", buyer_vat_id: "ATU12345678" })], rates);
    expect(r.lines[0]).toMatchObject({ country: "AT", vatNumber: "U12345678" });
  });
});

describe("ecSalesListCsv", () => {
  it("writes one line per buyer and the issues after them", async () => {
    const csv = ecSalesListCsv("2026-11", {
      lines: [{ country: "DE", vatNumber: "136695976", supplyCode: 3, count: 2, valueCzk: 500, refs: ["in_1", "in_2"] }],
      issues: [{ ref: "in_3", companyName: "X;Y", reason: "missing_vat_id" }],
    });
    expect(csv.split("\r\n")).toEqual([
      "month;country;vat_number;supply_code;count;value_czk;refs",
      "2026-11;DE;136695976;3;2;500;in_1 in_2",
      "2026-11;;;;;;missing_vat_id: in_3 X Y",
      "",
    ]);
  });
});

describe("monthRange", () => {
  it("cuts months at midnight in Prague, winter and summer time", () => {
    expect(monthRange("2026-11")).toEqual({ from: new Date("2026-10-31T23:00:00Z"), to: new Date("2026-11-30T23:00:00Z") });
    expect(monthRange("2026-07")).toEqual({ from: new Date("2026-06-30T22:00:00Z"), to: new Date("2026-07-31T22:00:00Z") });
    expect(monthRange("2026-12")?.to).toEqual(new Date("2026-12-31T23:00:00Z"));
  });

  it("rejects anything that is not YYYY-MM", () => {
    for (const m of [undefined, "", "2026-13", "2026-1", "11/2026"]) expect(monthRange(m), String(m)).toBeNull();
  });
});
