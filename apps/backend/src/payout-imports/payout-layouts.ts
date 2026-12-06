import { CURRENCY_PATTERN, parseAmount, parseDate } from "../bank-reconciliation/csv-values";
import type { PayoutField, PayoutParseResult, PayoutRow, PayoutSkip } from "./payout-csv";

/**
 * Exports whose columns are documented, read by their exact names instead of
 * the alias guessing in payout-csv.ts. Sources in docs/payout-imports.md.
 *
 * - Paddle: the payout reconciliation report. One row per balance movement;
 *   `direction` says whether it added to the balance or took from it.
 * - Gumroad: the payout CSV (one per payout), always in USD, one row per
 *   sale, refund, chargeback or credit, followed by subtotal and total rows.
 *
 * A sale and its later refund share the platform's transaction id, so the
 * row id adds what kind of movement it is: otherwise the refund would be
 * skipped as already imported.
 */

const cents = (amount: string) => Math.round(Number(amount) * 100);
const money = (c: number) => (c / 100).toFixed(2);

interface Movement {
  id: string;
  date: string;
  currency: string;
  /** Signed: a refund lowers the month. */
  gross: string;
  tax: string;
  net: string;
  description: string;
  utc: boolean;
}

type Classified = { skip: PayoutSkip["reason"] } | { ignore: true } | Movement;

function readLayout(
  table: string[][],
  /** Column → the field it stands for, named in the error when it is missing. */
  required: Record<string, PayoutField>,
  classify: (cell: (name: string) => string) => Classified,
): PayoutParseResult {
  const nonEmpty = table.filter((r) => r.some((c) => c.trim() !== ""));
  if (nonEmpty.length < 2) return { ok: false, error: "payout_import_empty" };
  const headerIndex = table.indexOf(nonEmpty[0]!);
  const headers = nonEmpty[0]!.map((h) => h.trim().replace(/^﻿/, ""));
  const missing = [...new Set(Object.entries(required).flatMap(([name, field]) => (headers.includes(name) ? [] : [field])))];
  if (missing.length > 0) return { ok: false, error: "payout_import_unknown_columns", missing, headers };

  const rows: PayoutRow[] = [];
  const skipped: PayoutSkip[] = [];
  const seen = new Set<string>();
  for (let r = headerIndex + 1; r < table.length; r++) {
    const cells = table[r]!;
    if (!cells.some((c) => c.trim() !== "")) continue;
    const line = r + 1;
    const cell = (name: string) => (cells[headers.indexOf(name)] ?? "").trim();
    const m = classify(cell);
    if ("ignore" in m) continue;
    if ("skip" in m) {
      skipped.push({ line, reason: m.skip });
      continue;
    }
    if (!m.id) {
      skipped.push({ line, reason: "missing_id" });
      continue;
    }
    if (seen.has(m.id)) {
      skipped.push({ line, reason: "duplicate_id" });
      continue;
    }
    const date = parseDate(m.date, { utc: m.utc });
    if (!date) {
      skipped.push({ line, reason: "invalid_date" });
      continue;
    }
    const currency = m.currency.toUpperCase();
    if (!CURRENCY_PATTERN.test(currency)) {
      skipped.push({ line, reason: "invalid_currency" });
      continue;
    }
    const [gross, tax, net] = [m.gross, m.tax, m.net].map(cents) as [number, number, number];
    if ([gross, tax, net].some(Number.isNaN)) {
      skipped.push({ line, reason: "invalid_amount" });
      continue;
    }
    seen.add(m.id);
    rows.push({
      line,
      id: m.id.slice(0, 200),
      date,
      kind: net < 0 || gross < 0 ? "refund" : "sale",
      currency,
      gross: money(gross),
      tax: money(tax),
      fee: money(gross - tax - net),
      net: money(net),
      description: m.description.slice(0, 200) || null,
    });
  }
  return { ok: true, rows, skipped };
}

/** Amount cell → 2-decimal string; empty counts as zero, unreadable as NaN. */
const amount = (raw: string) => (raw === "" ? "0.00" : (parseAmount(raw) ?? "NaN"));
const abs = (v: string) => v.replace(/^-/, "");

const PADDLE_COLUMNS: Record<string, PayoutField> = {
  transaction_id: "id",
  balance_movement_type: "id",
  balance_movement_date: "date",
  balance_currency_code: "currency",
  direction: "amount",
  total_gross_in_balance_currency: "amount",
  tax_in_balance_currency: "amount",
  balance_movement_in_balance_currency: "amount",
};

/** Rebates and SWIFT fees belong to the payout, not to a sale. */
const PADDLE_PAYOUT_ROWS = new Set(["rebate", "swift_fee"]);

export function parsePaddleReport(table: string[][]): PayoutParseResult {
  return readLayout(table, PADDLE_COLUMNS, (cell) => {
    const type = cell("balance_movement_type").toLowerCase();
    if (PADDLE_PAYOUT_ROWS.has(type)) return { skip: "payout_adjustment" };
    // The report's amounts are what moved; `direction` gives the sign.
    const sign = cell("direction").toLowerCase() === "out" ? "-" : "";
    const signed = (raw: string) => {
      const v = amount(raw);
      return v === "NaN" ? v : `${sign}${abs(v)}`;
    };
    const transaction = cell("transaction_id");
    return {
      id: transaction && `${transaction}/${cell("adjustment_id") || type}`,
      date: cell("balance_movement_date"),
      currency: cell("balance_currency_code"),
      gross: signed(cell("total_gross_in_balance_currency")),
      tax: signed(cell("tax_in_balance_currency")),
      net: signed(cell("balance_movement_in_balance_currency")),
      description: cell("product_name_list"),
      utc: true,
    };
  });
}

const GUMROAD_COLUMNS: Record<string, PayoutField> = {
  Type: "id",
  "Purchase ID": "id",
  Date: "date",
  "Sale Price ($)": "amount",
  "Net Total ($)": "amount",
};

/** Paid out by PayPal or Stripe directly: the sales above them are already in the file. */
const GUMROAD_WITHDRAWALS = new Set(["paypal payouts", "stripe connect payouts"]);
/** Gumroad's own payout fee and its rounding line: not sales. */
const GUMROAD_PAYOUT_ROWS = new Set(["payout fee", "technical adjustment"]);

export function parseGumroadPayout(table: string[][]): PayoutParseResult {
  return readLayout(table, GUMROAD_COLUMNS, (cell) => {
    const type = cell("Type");
    const key = type.toLowerCase();
    if (key === "totals" || key.startsWith("subtotal")) return { ignore: true };
    if (GUMROAD_WITHDRAWALS.has(key)) return { skip: "withdrawal" };
    if (GUMROAD_PAYOUT_ROWS.has(key)) return { skip: "payout_adjustment" };
    if (key === "") return { skip: "missing_id" };
    const net = amount(cell("Net Total ($)"));
    // A purchase can have several partial refunds; rows without a purchase
    // (credits, affiliate lines) are told apart by their amount as well.
    const purchase = cell("Purchase ID");
    return {
      id: [key, purchase, cell("Date"), purchase ? "" : net].filter(Boolean).join("/"),
      date: cell("Date"),
      currency: "USD",
      // Credit rows leave the price empty and carry the amount in the net.
      gross: cell("Sale Price ($)") === "" ? net : amount(cell("Sale Price ($)")),
      // The VAT Gumroad charges as merchant of record is never in the report;
      // the "Taxes ($)" column is the creator's own sales tax from before 2025.
      tax: "0.00",
      net,
      description: cell("Item Name"),
      utc: true,
    };
  });
}
