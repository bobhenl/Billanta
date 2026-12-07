import { describe, expect, it } from "vitest";
import type { PlatformSale } from "./ec-sales-list";
import { last12Months, worldwideRevenueChf } from "./worldwide-revenue";

const sale = (ref: string, currency: string, amountMinor: number, country: string, paidAt = "2026-06-01T10:00:00Z"): PlatformSale => ({
  source: "stripe",
  ref,
  tenant_id: "t",
  company_name: "ACME",
  tenant_country: country,
  paid_at: paidAt,
  currency,
  amount_minor: amountMinor,
  buyer_country: country,
  buyer_vat_id: null,
});

// CZK per unit; CHF moves between the two days so the payment-day rate is visible.
const rates: Record<string, Record<string, number>> = {
  "2026-06-01": { EUR: 25, CHF: 26, JPY: 0.15 },
  "2026-09-01": { EUR: 25, CHF: 25 },
};
const rateOf = async (currency: string, date: Date) => (currency === "CZK" ? 1 : (rates[date.toISOString().slice(0, 10)]?.[currency] ?? null));
const range = last12Months(new Date("2026-12-07T12:00:00Z"));

describe("worldwideRevenueChf", () => {
  it("adds up every currency in CHF at the rates of the payment day, per country", async () => {
    const r = await worldwideRevenueChf(
      [sale("a", "EUR", 10_400, "DE"), sale("b", "CZK", 26_000, "CZ"), sale("c", "JPY", 1_000, "JP"), sale("d", "EUR", 10_000, "DE", "2026-09-01T10:00:00Z")],
      range,
      rateOf,
    );
    // 104 EUR * 25 / 26 = 100; 260 CZK / 26 = 10; 1000 JPY (no minor unit) * 0.15 / 26 = 5.77; 100 EUR * 25 / 25 = 100.
    expect(r.totalChf).toBe(215.77);
    expect(r.byCountry).toEqual([
      { country: "DE", chf: 200, sales: 2 },
      { country: "CZ", chf: 10, sales: 1 },
      { country: "JP", chf: 5.77, sales: 1 },
    ]);
    expect(r).toMatchObject({ status: "ok", sales: 4, missingRate: [], thresholdChf: 100_000, warnAtChf: 80_000 });
  });

  it("warns from CHF 80,000 and is over at CHF 100,000", async () => {
    expect((await worldwideRevenueChf([sale("a", "CHF", 7_999_999, "CH")], range, rateOf)).status).toBe("ok");
    expect((await worldwideRevenueChf([sale("a", "CHF", 8_000_000, "CH")], range, rateOf)).status).toBe("warn");
    expect((await worldwideRevenueChf([sale("a", "CHF", 10_000_000, "CH")], range, rateOf)).status).toBe("over");
  });

  it("lists a sale without a rate instead of guessing", async () => {
    const r = await worldwideRevenueChf([sale("a", "GBP", 1_000, "GB"), sale("b", "CZK", 2_600, "CZ")], range, rateOf);
    expect(r.missingRate).toEqual(["a"]);
    expect(r).toMatchObject({ totalChf: 1, sales: 1 });
  });

  it("covers the year up to now", () => {
    expect(range.from.toISOString()).toBe("2025-12-07T12:00:00.000Z");
    expect(range.to.toISOString()).toBe("2026-12-07T12:00:00.000Z");
  });
});
