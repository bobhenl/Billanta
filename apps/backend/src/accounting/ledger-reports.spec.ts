import { describe, expect, it } from "vitest";
import { bankAccountFor, costAccountFor, CZ_CHART, POSTING_ACCOUNTS, syntheticOf, vatAccountFor } from "./chart-of-accounts";
import { buildAccountLedger, buildTrialBalance, type AccountSums } from "./ledger-reports";

const sums = (code: string, kind: AccountSums["kind"], o: Partial<AccountSums> = {}): AccountSums => ({
  code,
  name: code,
  kind,
  openingDebit: 0,
  openingCredit: 0,
  debit: 0,
  credit: 0,
  ...o,
});

describe("buildTrialBalance", () => {
  it("adds analytics into their synthetic account and skips accounts without movement", () => {
    const tb = buildTrialBalance([
      sums("311", "A"),
      sums("311.001", "A", { openingDebit: 500, debit: 1546, credit: 300 }),
      sums("311.002", "A", { debit: 100 }),
      sums("343", "P"),
      sums("343.221", "P", { credit: 210 }),
      sums("343.212", "P", { credit: 36 }),
      sums("602", "V"),
      sums("602.001", "V", { credit: 1400 }),
      sums("221.001", "A", { openingCredit: 500, debit: 300 }),
      sums("501.001", "N"),
    ]);
    expect(tb.rows.map((r) => `${r.code} ${r.opening} ${r.debit} ${r.credit} ${r.closing}`)).toEqual([
      "221 -500 300 0 -200",
      "221.001 -500 300 0 -200",
      "311 500 1646 300 1846",
      "311.001 500 1546 300 1746",
      "311.002 0 100 0 100",
      "343 0 0 246 -246",
      "343.212 0 0 36 -36",
      "343.221 0 0 210 -210",
      "602 0 0 1400 -1400",
      "602.001 0 0 1400 -1400",
    ]);
    expect(tb.totals).toEqual({ opening: 0, debit: 1946, credit: 1946, closing: 0 });
    expect(tb.balanced).toBe(true);
  });

  it("reports an unbalanced turnover", () => {
    const tb = buildTrialBalance([sums("311.001", "A", { debit: 100 }), sums("602.001", "V", { credit: 99.99 })]);
    expect(tb.balanced).toBe(false);
  });
});

describe("buildAccountLedger", () => {
  it("runs the balance from the opening and totals each side", () => {
    const l = buildAccountLedger(1000, [
      { entryDate: "2026-03-08", number: 1, description: "a", documentRef: null, side: "D", amount: 1546 },
      { entryDate: "2026-04-02", number: 2, description: "b", documentRef: null, side: "C", amount: 1546.5 },
      { entryDate: "2026-04-03", number: 3, description: "storno", documentRef: null, side: "D", amount: -46 },
    ]);
    expect(l.rows.map((r) => r.balance)).toEqual([2546, 999.5, 953.5]);
    expect(l).toMatchObject({ opening: 1000, debit: 1500, credit: 1546.5, closing: 953.5 });
  });
});

describe("chart of accounts", () => {
  const codes = new Set(CZ_CHART.map((a) => a.code));

  it("has every account the posting rules use, and its synthetic parent", () => {
    const used = [
      ...Object.values(POSTING_ACCOUNTS),
      ...[0, 10, 12, 15, 21].flatMap((r) => [vatAccountFor("input", r), vatAccountFor("output", r)]),
      ...["material", "services", "software", "travel", "fuel", "office", "telecom", "rent", "marketing", "other", null].map(costAccountFor),
      ...["CZK", "EUR", "USD", "PLN"].map(bankAccountFor),
    ];
    for (const code of used) {
      expect(codes, code).toContain(code);
      expect(codes, syntheticOf(code)).toContain(syntheticOf(code));
    }
  });

  it("gives each analytic the kind of its synthetic", () => {
    const kinds = new Map(CZ_CHART.map((a) => [a.code, a.kind]));
    for (const a of CZ_CHART) if (a.code.includes(".")) expect(a.kind, a.code).toBe(kinds.get(syntheticOf(a.code)));
  });

  it("separates the 21 % and 12 % VAT and the input and output side", () => {
    expect([vatAccountFor("input", 21), vatAccountFor("input", 12), vatAccountFor("output", 21), vatAccountFor("output", 12), vatAccountFor("output", 0)]).toEqual([
      "343.121",
      "343.112",
      "343.221",
      "343.212",
      "343.200",
    ]);
  });
});
