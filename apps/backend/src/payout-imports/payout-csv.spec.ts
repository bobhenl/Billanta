import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readTableFile } from "../common/table-file";
import { parsePayoutTable, type PayoutParseResult } from "./payout-csv";
import type { PayoutPlatform } from "./platforms";

// The fixtures are made up: no platform documents its export columns.
const fixture = (platform: PayoutPlatform) => readTableFile(readFileSync(join(__dirname, "fixtures", `${platform}.csv`)));

function parsed(platform: PayoutPlatform) {
  const result = parsePayoutTable(platform, fixture(platform));
  if (!result.ok) throw new Error(`fixture ${platform} did not parse: ${result.error}`);
  return result;
}

const brief = (result: Extract<PayoutParseResult, { ok: true }>) =>
  result.rows.map((r) => [r.id, r.date.toISOString().slice(0, 10), r.kind, r.currency, r.gross, r.tax, r.fee, r.net]);

describe("parsePayoutTable", () => {
  it("reads a Tebex export: fees from gross minus net, refunds negative, UTC times as Prague days", () => {
    const result = parsed("tebex");
    expect(brief(result)).toEqual([
      ["tbx-7f3a01", "2026-10-03", "sale", "EUR", "12.10", "2.10", "0.89", "9.11"],
      ["tbx-7f3a02", "2026-10-17", "sale", "EUR", "6.05", "1.05", "0.45", "4.55"],
      ["tbx-7f3a03", "2026-10-20", "refund", "EUR", "-6.05", "-1.05", "-0.45", "-4.55"],
      // 23:30 UTC on 31 October is already 1 November in Prague.
      ["tbx-7f3a04", "2026-11-01", "sale", "EUR", "24.00", "4.00", "1.78", "18.22"],
      ["tbx-7f3a06", "2026-10-15", "sale", "USD", "10.00", "0.00", "0.73", "9.27"],
    ]);
    expect(result.skipped).toEqual([
      { line: 6, reason: "not_completed" },
      { line: 8, reason: "withdrawal" },
      { line: 9, reason: "duplicate_id" },
    ]);
    expect(result.rows[0]!.description).toBe("VIP Rank");
  });

  it("never keeps buyer names or e-mails", () => {
    const text = JSON.stringify(parsed("tebex").rows);
    expect(text).not.toContain("Steve_Test");
    expect(text).not.toContain("@example.test");
  });

  it("derives the net from the summed fee columns when there is no net column (BuiltByBit)", () => {
    expect(brief(parsed("builtbybit"))).toEqual([
      ["bbb-100201", "2026-09-28", "sale", "USD", "15.00", "0.00", "1.94", "13.06"],
      ["bbb-100202", "2026-10-02", "sale", "USD", "15.00", "0.00", "1.94", "13.06"],
      ["bbb-100203", "2026-10-05", "refund", "USD", "-15.00", "0.00", "-1.94", "-13.06"],
      ["bbb-100204", "2026-10-09", "sale", "USD", "8.50", "0.00", "1.23", "7.27"],
    ]);
  });

  it("reads voxel.shop orders with collected tax and drops failed ones", () => {
    const result = parsed("voxel");
    expect(brief(result)).toEqual([
      ["vx_ord_9a1", "2026-11-02", "sale", "USD", "20.00", "0.00", "1.28", "18.72"],
      ["vx_ord_9a2", "2026-11-14", "sale", "USD", "24.20", "4.20", "1.40", "18.60"],
    ]);
    expect(result.skipped).toEqual([{ line: 4, reason: "not_completed" }]);
  });

  it("reads a Herohero report with Czech headers, semicolons and decimal commas", () => {
    expect(brief(parsed("herohero"))).toEqual([
      ["hh-55001", "2026-10-01", "sale", "CZK", "100.00", "0.00", "12.10", "87.90"],
      ["hh-55002", "2026-10-05", "sale", "CZK", "250.00", "0.00", "30.25", "219.75"],
      ["hh-55003", "2026-10-12", "refund", "CZK", "-100.00", "0.00", "-12.10", "-87.90"],
      ["hh-55004", "2026-10-30", "sale", "EUR", "4.50", "0.00", "0.54", "3.96"],
    ]);
  });

  it("falls back to CZK for Forendors, which has no currency column", () => {
    const result = parsed("forendors");
    expect(brief(result)).toEqual([
      ["fd-20260901", "2026-09-03", "sale", "CZK", "200.00", "0.00", "30.00", "170.00"],
      ["fd-20260902", "2026-09-15", "sale", "CZK", "500.00", "0.00", "100.00", "400.00"],
      ["fd-20260903", "2026-09-21", "sale", "CZK", "200.00", "0.00", "30.00", "170.00"],
    ]);
    expect(result.skipped).toEqual([{ line: 5, reason: "not_completed" }]);
  });

  it("refuses a file without the needed columns and says which are missing", () => {
    expect(parsePayoutTable("tebex", [["Name", "Price"], ["x", "1"]])).toEqual({
      ok: false,
      error: "payout_import_unknown_columns",
      missing: ["id", "date", "currency"],
      headers: ["Name", "Price"],
    });
    // Forendors needs no currency column, but an amount it does.
    expect(parsePayoutTable("forendors", [["ID transakce", "Datum"], ["a", "1.9.2026"]])).toMatchObject({ missing: ["amount"] });
  });

  it("refuses an empty file", () => {
    expect(parsePayoutTable("tebex", [["Transaction ID", "Date"], ["", ""]])).toEqual({ ok: false, error: "payout_import_empty" });
  });

  it("skips rows with unreadable cells instead of guessing", () => {
    const result = parsePayoutTable("tebex", [
      ["Transaction ID", "Date", "Price", "Currency"],
      ["a", "31.02.2026", "1.00", "EUR"],
      ["b", "2026-02-01", "abc", "EUR"],
      ["c", "2026-02-01", "1.00", "euro"],
      ["", "2026-02-01", "1.00", "EUR"],
    ]);
    expect(result).toEqual({
      ok: true,
      rows: [],
      skipped: [
        { line: 2, reason: "invalid_date" },
        { line: 3, reason: "invalid_amount" },
        { line: 4, reason: "invalid_currency" },
        { line: 5, reason: "missing_id" },
      ],
    });
  });
});
