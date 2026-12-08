import { CURRENCY_PATTERN, parseAmount, parseDate } from "../bank-reconciliation/csv-values";
import type { PayoutField, PayoutParseResult, PayoutRow, PayoutSkip } from "./payout-csv";

/**
 * Exports whose columns are documented, read by their exact names instead of
 * the alias guessing in payout-csv.ts. Sources in docs/payout-imports.md.
 *
 * - Paddle: the payout reconciliation report. One row per balance movement;
 *   `direction` says whether it added to the balance or took from it.
 * - Polar, FastSpring, Google Play and the App Store: see each parser.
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

type Cell = (name: string) => string;

/** The header row and a cell reader per data row, or the error for a file without the required columns. */
function readTable(
  table: string[][],
  /** Column → the field it stands for, named in the error when it is missing. */
  required: Record<string, PayoutField>,
): { ok: false; result: PayoutParseResult } | { ok: true; headers: string[]; lines: { line: number; cell: Cell }[] } {
  const nonEmpty = table.filter((r) => r.some((c) => c.trim() !== ""));
  if (nonEmpty.length < 2) return { ok: false, result: { ok: false, error: "payout_import_empty" } };
  const headerIndex = table.indexOf(nonEmpty[0]!);
  const headers = nonEmpty[0]!.map((h) => h.trim().replace(/^﻿/, ""));
  const missing = [...new Set(Object.entries(required).flatMap(([name, field]) => (headers.includes(name) ? [] : [field])))];
  if (missing.length > 0) return { ok: false, result: { ok: false, error: "payout_import_unknown_columns", missing, headers } };
  const lines: { line: number; cell: Cell }[] = [];
  for (let r = headerIndex + 1; r < table.length; r++) {
    const cells = table[r]!;
    if (!cells.some((c) => c.trim() !== "")) continue;
    lines.push({ line: r + 1, cell: (name: string) => (cells[headers.indexOf(name)] ?? "").trim() });
  }
  return { ok: true, headers, lines };
}

function readLayout(
  table: string[][],
  required: Record<string, PayoutField>,
  classify: (cell: Cell, headers: string[]) => Classified,
): PayoutParseResult {
  const read = readTable(table, required);
  if (!read.ok) return read.result;
  return toRows(read.lines.map(({ line, cell }) => ({ line, m: classify(cell, read.headers) })));
}

/** Validates classified movements into rows; the first one with an id wins, later ones are duplicates. */
function toRows(movements: { line: number; m: Classified }[]): PayoutParseResult {
  const rows: PayoutRow[] = [];
  const skipped: PayoutSkip[] = [];
  const seen = new Set<string>();
  for (const { line, m } of movements) {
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

/** A signed 2-decimal string with the given sign, whatever sign the export wrote. */
const withSign = (v: string, negative: boolean) => (v === "NaN" ? v : negative && Number(v) !== 0 ? `-${abs(v)}` : abs(v));

const POLAR_COLUMNS: Record<string, PayoutField> = {
  "Created At": "date",
  Type: "id",
  Gross: "amount",
  Net: "amount",
  Currency: "currency",
};

/**
 * Polar's income export (Finance → Income → Export, `polar-income.csv`).
 * Amounts are decimals; Tax (and, it seems, Fees) are written negative, so
 * the sign comes from the type: refunds and disputes lower the month. The
 * export has no row id unless "Order ID" was picked as a column, so without
 * it the id is built from the row itself.
 */
export function parsePolarIncome(table: string[][]): PayoutParseResult {
  return readLayout(table, POLAR_COLUMNS, (cell, headers) => {
    const type = cell("Type");
    const key = type.toLowerCase();
    if (key === "payout") return { skip: "withdrawal" };
    if (key === "balance") return { skip: "payout_adjustment" };
    const status = cell("Status").toLowerCase();
    if (status && status !== "paid_out" && status !== "available" && status !== "pending") return { skip: "not_completed" };
    const refund = key === "refund" || key === "dispute" || Number(amount(cell("Net"))) < 0;
    const net = withSign(amount(cell("Net")), refund);
    const order = headers.includes("Order ID") ? cell("Order ID") : "";
    return {
      id: order ? `${order}/${key}` : [cell("Created At"), key, net, cell("Product")].join("/"),
      date: cell("Created At"),
      currency: cell("Currency"),
      // Gross is empty on rows without a payment (rewards, adjustments): the net is all there is.
      gross: cell("Gross") === "" ? net : withSign(amount(cell("Gross")), refund),
      tax: withSign(amount(cell("Tax")), refund),
      net,
      description: cell("Product"),
      utc: false,
    };
  });
}

const FASTSPRING_COLUMNS: Record<string, PayoutField> = {
  Date: "date",
  Reference: "id",
  Type: "id",
  Currency: "currency",
  Income: "amount",
  Amount: "amount",
};

/**
 * FastSpring's Line Item Detail report (Reports → Account → Line Item
 * Detail). Income is the gross of an order line, Expense what FastSpring
 * kept (its fee, or a refund), Amount the net. Payouts appear as negative
 * lines of their own. There is no tax column: FastSpring collects the tax
 * as merchant of record and it never reaches the seller's balance.
 */
export function parseFastSpringLineItems(table: string[][]): PayoutParseResult {
  return readLayout(table, FASTSPRING_COLUMNS, (cell) => {
    const type = cell("Type");
    const key = type.toLowerCase();
    if (/payout|disburse|transfer/.test(key)) return { skip: "withdrawal" };
    const net = amount(cell("Amount"));
    const refund = /return|refund|chargeback/.test(key) || Number(net) < 0;
    const income = amount(cell("Income"));
    return {
      id: [cell("Reference"), cell("Product"), key].filter(Boolean).join("/"),
      date: cell("Date"),
      currency: cell("Currency"),
      // A refund line may leave Income empty and carry the whole amount in Amount.
      gross: refund && Number(income) === 0 ? withSign(net, true) : withSign(income, refund),
      tax: "0.00",
      net: withSign(net, refund),
      description: cell("Display") || cell("Product"),
      utc: false,
    };
  });
}

const GOOGLE_PLAY_COLUMNS: Record<string, PayoutField> = {
  Description: "id",
  "Transaction Date": "date",
  "Transaction Type": "id",
  "Merchant Currency": "currency",
  "Amount (Merchant Currency)": "amount",
};

/**
 * Google Play's monthly earnings report (Play Console → Download reports →
 * Financial → Earnings). One order is several rows: the charge, Google's
 * fee and the tax Google keeps as merchant of record, and for a refund the
 * same three again with opposite signs. Description is the order id; rows
 * are added up per order and per charge / refund.
 */
export function parseGooglePlayEarnings(table: string[][]): PayoutParseResult {
  const read = readTable(table, GOOGLE_PLAY_COLUMNS);
  if (!read.ok) return read.result;
  interface Order {
    line: number;
    id: string;
    date: string;
    currency: string;
    gross: number;
    tax: number;
    net: number;
    description: string;
    invalid: boolean;
  }
  const orders = new Map<string, Order>();
  const skips: { line: number; m: Classified }[] = [];
  for (const { line, cell } of read.lines) {
    const order = cell("Description");
    const type = cell("Transaction Type").toLowerCase();
    if (!order || !type) {
      skips.push({ line, m: { skip: "missing_id" } });
      continue;
    }
    const value = amount(cell("Amount (Merchant Currency)"));
    const refund = type.includes("refund");
    const key = `${order}/${refund ? "refund" : "charge"}/${cell("Merchant Currency")}`;
    const o = orders.get(key) ?? {
      line,
      id: `${order}/${refund ? "refund" : "charge"}`,
      date: cell("Transaction Date"),
      currency: cell("Merchant Currency"),
      gross: 0,
      tax: 0,
      net: 0,
      description: cell("Product Title"),
      invalid: false,
    };
    orders.set(key, o);
    if (value === "NaN") {
      o.invalid = true;
      continue;
    }
    const c = cents(value);
    o.net += c;
    // "Charge" / "Charge refund" are what the buyer paid; "Tax" rows are the VAT Google keeps (negative on a sale).
    if (type.startsWith("charge")) o.gross += c;
    else if (type.startsWith("tax")) o.tax -= c;
  }
  const movements = [...orders.values()].map((o) => ({
    line: o.line,
    m: {
      id: o.id,
      date: o.date,
      currency: o.currency,
      gross: o.invalid ? "NaN" : money(o.gross),
      tax: money(o.tax),
      net: money(o.net),
      description: o.description,
      utc: false,
    } satisfies Movement,
  }));
  return toRows([...movements, ...skips].sort((a, b) => a.line - b.line));
}

const APPLE_COLUMNS: Record<string, PayoutField> = {
  "End Date": "date",
  "Apple Identifier": "id",
  "Extended Partner Share": "amount",
  "Partner Share Currency": "currency",
};

/** "11/30/2026" → "2026-11-30": Apple's reports are month first. */
function usDate(raw: string): string {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw);
  return m ? `${m[3]}-${m[1]!.padStart(2, "0")}-${m[2]!.padStart(2, "0")}` : raw;
}

/**
 * App Store Connect financial report (Payments and Financial Reports →
 * download a region's report, a tab-separated .txt). Each row is one
 * product, country and price point for the fiscal month; "Extended Partner
 * Share" is what Apple pays for it, already without its commission and the
 * tax it collected. Returns (`R`) are negative. The rows at the end
 * (Total_Rows, Total_Amount…) are not sales. The fiscal month's end date is
 * the row's date.
 */
export function parseAppStoreFinancial(table: string[][]): PayoutParseResult {
  return readLayout(table, APPLE_COLUMNS, (cell, headers) => {
    const start = cell("Start Date");
    if (/^total/i.test(start) || /^total/i.test(cell(headers[0]!))) return { ignore: true };
    const net = amount(cell("Extended Partner Share"));
    const returned = (cell("Sales or Return") || cell("Sale or Return")).toUpperCase() === "R" || Number(net) < 0;
    const signed = withSign(net, returned);
    return {
      // One product can have several price points per country in a month.
      id: [
        cell("End Date"),
        cell("Apple Identifier"),
        cell("Country Of Sale"),
        cell("Customer Currency"),
        cell("Partner Share"),
        returned ? "R" : "S",
        cell("Promo Code"),
      ].join("/"),
      date: usDate(cell("End Date")),
      currency: cell("Partner Share Currency"),
      gross: signed,
      tax: "0.00",
      net: signed,
      description: cell("Title"),
      utc: false,
    };
  });
}
