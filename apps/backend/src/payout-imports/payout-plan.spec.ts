import { beforeEach, describe, expect, it } from "vitest";
import type { PayoutRow } from "./payout-csv";
import { buildPayoutPlan, periodEnd, ratesNeeded, type PlanContext } from "./payout-plan";

let n = 0;
beforeEach(() => {
  n = 0;
});
function row(date: string, currency: string, gross: string, tax: string, fee: string, net: string): PayoutRow {
  n += 1;
  return { line: n + 1, id: `p-${n}`, date: new Date(`${date}T00:00:00.000Z`), kind: gross.startsWith("-") ? "refund" : "sale", currency, gross, tax, fee, net, description: null };
}

// Rates differ per currency so a wrong lookup shows up in the home amounts.
const RATES: Record<string, number> = { EUR: 25.1, USD: 23.4 };
const ctx = (over: Partial<PlanContext> = {}): PlanContext => ({
  vatStatus: "identified",
  country: "CZ",
  homeCurrency: "CZK",
  locale: "cs",
  rate: (currency) => RATES[currency] ?? null,
  ...over,
});

describe("periodEnd", () => {
  it("is the last day of the month, leap years included", () => {
    expect(periodEnd("2026-10")).toBe("2026-10-31");
    expect(periodEnd("2028-02")).toBe("2028-02-29");
    expect(periodEnd("2026-12")).toBe("2026-12-31");
  });
});

describe("ratesNeeded", () => {
  it("asks once per currency and month end", () => {
    const rows = [row("2026-10-01", "EUR", "1", "0", "0", "1"), row("2026-10-20", "EUR", "1", "0", "0", "1"), row("2026-11-02", "USD", "1", "0", "0", "1")];
    expect(ratesNeeded(rows)).toEqual([
      { currency: "EUR", day: "2026-10-31" },
      { currency: "USD", day: "2026-11-30" },
    ]);
  });
});

describe("buildPayoutPlan", () => {
  const tebexRows = () => [
    row("2026-10-03", "EUR", "12.10", "2.10", "0.89", "9.11"),
    row("2026-10-17", "EUR", "6.05", "1.05", "0.45", "4.55"),
    row("2026-10-20", "EUR", "-6.05", "-1.05", "-0.45", "-4.55"),
    row("2026-10-15", "USD", "10.00", "0.00", "0.73", "9.27"),
    row("2026-11-01", "EUR", "24.00", "4.00", "1.78", "18.22"),
  ];

  it("Tebex: one self-billed income per month and currency at the trade price, no fee expense", () => {
    const plan = buildPayoutPlan("tebex", tebexRows(), ctx());
    expect(plan.map((g) => [g.period, g.currency, g.rows, g.income?.amount, g.income?.homeAmount, g.expense])).toEqual([
      ["2026-10", "EUR", 3, "9.11", "228.66", null],
      ["2026-10", "USD", 1, "9.27", "216.92", null],
      ["2026-11", "EUR", 1, "18.22", "457.32", null],
    ]);
    const income = plan[0]!.income!;
    expect(income.selfBilled).toBe(true);
    expect(income.customer).toMatchObject({ legalName: "Tebex Limited", country: "GB", isPerson: false });
    expect(income.date).toBe("2026-10-31");
    expect(income.rate).toBe(25.1);
    expect(income.description).toBe("Digitální obsah dodaný společnosti Tebex Limited (obchodní cena), 10/2026");
    expect(income.noteBelow).toBe("Místo plnění mimo tuzemsko (§ 9 odst. 1 zákona o DPH).");
    expect(plan[0]!.totals).toEqual({ gross: "12.10", tax: "2.10", fee: "0.89", net: "9.11" });
    expect(plan[0]!.rowIds).toEqual(["p-1", "p-2", "p-3"]);
  });

  it("Tebex: a non-payer gets no place-of-supply clause, a Slovak company a note to check its own rules", () => {
    expect(buildPayoutPlan("tebex", tebexRows(), ctx({ vatStatus: "non_payer" }))[0]!.income!.noteBelow).toBeNull();
    const sk = buildPayoutPlan("tebex", tebexRows(), ctx({ country: "SK", homeCurrency: "EUR", locale: "sk" }));
    expect(sk[0]!.income!.noteBelow).toBeNull();
    expect(sk[0]!.income!.note).toContain("slovenské pravidlá overte");
    // EUR is the home currency there: no rate, same amount.
    expect(sk[0]!.income).toMatchObject({ rate: null, homeAmount: "9.11" });
  });

  it("BuiltByBit: billed by Tebex and says so", () => {
    const plan = buildPayoutPlan("builtbybit", [row("2026-10-02", "USD", "15.00", "0.00", "1.94", "13.06")], ctx({ locale: "en" }));
    expect(plan[0]!.income).toMatchObject({ selfBilled: true, amount: "13.06", customer: { legalName: "Tebex Limited" } });
    expect(plan[0]!.income!.note).toContain("for BuiltByBit sales the merchant is Tebex");
    expect(plan[0]!.expense).toBeNull();
  });

  it("Paddle: self-billed income to Paddle.com Market Limited at the net, pointing to the reverse invoice", () => {
    const plan = buildPayoutPlan("paddle", [row("2026-10-03", "EUR", "12.10", "2.10", "1.10", "8.90"), row("2026-10-20", "EUR", "-12.10", "-2.10", "0.50", "-10.50"), row("2026-10-14", "EUR", "36.30", "6.30", "2.00", "28.00")], ctx());
    expect(plan[0]!.income).toMatchObject({ selfBilled: true, amount: "26.40", customer: { legalName: "Paddle.com Market Limited", country: "GB" } });
    expect(plan[0]!.income!.note).toContain("reverse invoice");
    expect(plan[0]!.income!.noteBelow).toBe("Místo plnění mimo tuzemsko (§ 9 odst. 1 zákona o DPH).");
    expect(plan[0]!.expense).toBeNull();
  });

  it("Polar: a self-billed income at the net with the generic reverse-invoice note", () => {
    const rows = [row("2026-11-02", "USD", "12.10", "2.10", "0.95", "9.05"), row("2026-11-10", "USD", "-12.10", "-2.10", "-0.40", "-9.60"), row("2026-11-05", "USD", "24.00", "0.00", "1.46", "22.54")];
    const [group] = buildPayoutPlan("polar", rows, ctx({ vatStatus: "payer" }));
    expect(group!.income).toMatchObject({ selfBilled: true, amount: "21.99", vatRate: 0, customer: { legalName: "Polar Software, Inc.", country: "US" } });
    expect(group!.income!.note).toMatch(/^Samofakturace: Polar je obchodník/);
    expect(group!.income!.noteBelow).toBe("Místo plnění mimo tuzemsko (§ 9 odst. 1 zákona o DPH).");
    expect(group!.expense).toBeNull();
  });

  it("Google Play and the App Store: the Irish customer gets reverse charge and the EC Sales List note", () => {
    const rows = [row("2026-11-03", "EUR", "4.99", "0.80", "0.63", "3.56"), row("2026-11-09", "EUR", "9.99", "1.73", "1.50", "6.76")];
    const [play] = buildPayoutPlan("googleplay", rows, ctx({ vatStatus: "payer", locale: "en" }));
    expect(play!.income).toMatchObject({ selfBilled: false, amount: "10.32", vatRate: 0, customer: { legalName: "Google Commerce Limited", country: "IE" } });
    expect(play!.income!.noteBelow).toBe("Place of supply outside the Czech Republic (Section 9(1) of the VAT Act). Reverse charge: the customer accounts for the VAT.");
    expect(play!.income!.note).toContain("you invoice it to Google Commerce Limited");
    expect(play!.income!.note).toContain("EC Sales List");

    const [apple] = buildPayoutPlan("appstore", rows, ctx({ vatStatus: "non_payer", locale: "sk" }));
    expect(apple!.income).toMatchObject({ vatRate: null, noteBelow: null, customer: { legalName: "Apple Distribution International Ltd" } });
    expect(apple!.income!.note).not.toContain("súhrnnom hlásení");
  });

  it("Gumroad: an income the creator issues to Gumroad, Inc. at the net, no fee expense", () => {
    const plan = buildPayoutPlan("gumroad", [row("2026-10-02", "USD", "10.00", "0.00", "1.30", "8.70"), row("2026-10-05", "USD", "20.00", "0.00", "2.30", "17.70")], ctx({ locale: "en", vatStatus: "payer" }));
    expect(plan[0]!.income).toMatchObject({ selfBilled: false, amount: "26.40", vatRate: 0, customer: { legalName: "Gumroad, Inc.", country: "US" } });
    expect(plan[0]!.income!.note).toContain("you invoice it to Gumroad, Inc.");
    expect(plan[0]!.expense).toBeNull();
  });

  it("a month that nets to zero or less creates no income", () => {
    const plan = buildPayoutPlan("tebex", [row("2026-10-03", "EUR", "5.00", "0", "0.50", "4.50"), row("2026-10-04", "EUR", "-5.00", "0", "-0.50", "-4.50")], ctx());
    expect(plan[0]!.income).toBeNull();
    expect(plan[0]!.rowIds).toHaveLength(2);
  });

  const heroRows = () => [
    row("2026-10-01", "CZK", "100.00", "0.00", "12.10", "87.90"),
    row("2026-10-05", "CZK", "250.00", "0.00", "30.25", "219.75"),
    row("2026-10-12", "CZK", "-100.00", "0.00", "-12.10", "-87.90"),
  ];

  it("Herohero: income from subscribers at the gross amount, commission as a domestic expense with VAT included", () => {
    const [group] = buildPayoutPlan("herohero", heroRows(), ctx());
    expect(group!.income).toMatchObject({
      amount: "250.00",
      homeAmount: "250.00",
      rate: null,
      selfBilled: false,
      noteBelow: null,
      customer: { legalName: "Herohero – předplatitelé (souhrn)", isPerson: true },
    });
    expect(group!.expense).toMatchObject({
      amount: "30.25",
      vatRate: 21,
      reverseCharge: false,
      date: "2026-10-31",
      supplier: { legalName: "Herohero a.s.", country: "CZ" },
    });
    expect(group!.income!.note).toContain("Herohero samotnému fakturu nevystavujte");
    expect(group!.expense!.note).toContain("ne při paušálu");
  });

  it("Forendors: the commission is from NEBUDE s.r.o. and the note warns about supporters already invoiced", () => {
    const [group] = buildPayoutPlan("forendors", [row("2026-09-03", "CZK", "200.00", "0.00", "30.00", "170.00")], ctx());
    expect(group!.expense!.supplier).toEqual({ legalName: "NEBUDE s.r.o.", country: "CZ", ico: "09650504" });
    expect(group!.income!.note).toContain("druhou nevystavujte");
  });

  const voxelRows = () => [row("2026-11-02", "USD", "20.00", "0.00", "1.28", "18.72"), row("2026-11-14", "USD", "24.20", "4.20", "1.40", "18.60")];

  it("voxel.shop: income before fees and without collected tax, fees reverse charged for an identified person", () => {
    const [group] = buildPayoutPlan("voxel", voxelRows(), ctx());
    expect(group!.income).toMatchObject({ amount: "40.00", homeAmount: "936.00", selfBilled: false });
    expect(group!.income!.note).toContain("37.32 USD");
    expect(group!.expense).toMatchObject({ amount: "2.68", homeAmount: "62.71", vatRate: 21, reverseCharge: true, supplier: { country: "US" } });
    expect(group!.expense!.note).toContain("12/13");
  });

  it("voxel.shop: no reverse charge for a non-payer, with a note about § 6h", () => {
    const [group] = buildPayoutPlan("voxel", voxelRows(), ctx({ vatStatus: "non_payer" }));
    expect(group!.expense).toMatchObject({ vatRate: 0, reverseCharge: false });
    expect(group!.expense!.note).toContain("§ 6h");
  });

  it("voxel.shop: a payer reverse charges the fees too", () => {
    const [group] = buildPayoutPlan("voxel", voxelRows(), ctx({ vatStatus: "payer" }));
    expect(group!.expense).toMatchObject({ vatRate: 21, reverseCharge: true });
  });

  it("line VAT: none outside the VAT system, 0 for a supply to Tebex, 21 included in a payer's fan payments", () => {
    expect(buildPayoutPlan("herohero", heroRows(), ctx())[0]!.income!.vatRate).toBeNull();
    expect(buildPayoutPlan("tebex", tebexRows(), ctx())[0]!.income!.vatRate).toBeNull();
    expect(buildPayoutPlan("tebex", tebexRows(), ctx({ vatStatus: "payer" }))[0]!.income!.vatRate).toBe(0);
    const payer = buildPayoutPlan("herohero", heroRows(), ctx({ vatStatus: "payer" }))[0]!.income!;
    expect(payer.vatRate).toBe(21);
    expect(payer.note).toContain("zahrnuje DPH 21 %");
    expect(buildPayoutPlan("herohero", heroRows(), ctx({ vatStatus: "payer", country: "SK", locale: "sk" }))[0]!.income!.vatRate).toBeNull();
  });

  it("leaves the home amount empty when no rate was found", () => {
    const [group] = buildPayoutPlan("voxel", voxelRows(), ctx({ rate: () => null }));
    expect(group!.income).toMatchObject({ rate: null, homeAmount: null });
  });

  it("writes English for locales other than Czech and Slovak", () => {
    const [group] = buildPayoutPlan("herohero", heroRows(), ctx({ locale: "de" }));
    expect(group!.income!.description).toBe("Fan payments through Herohero, 10/2026");
    expect(group!.expense!.description).toBe("Herohero commission, 10/2026");
  });
});
