import { CURRENCY_PATTERN, normalizeHeader, parseAmount, parseDate } from "../bank-reconciliation/csv-values";
import {
  parseAppStoreFinancial,
  parseFastSpringLineItems,
  parseGooglePlayEarnings,
  parseGumroadPayout,
  parsePaddleReport,
  parsePolarIncome,
} from "./payout-layouts";
import { PLATFORMS, type PayoutPlatform } from "./platforms";

/**
 * Reads a platform's payment export (CSV or .xlsx, already split into
 * cells by `readTableFile`) into one row per payment.
 *
 * Paddle, Gumroad, Polar, FastSpring, Google Play and the App Store document their columns and are read by exact name
 * (payout-layouts.ts). The others don't, so every field is looked up by
 * several header names, in English and Czech. A file without the needed
 * columns is refused with the list of what is missing rather than guessed.
 *
 * Amounts are kept as 2-decimal strings and summed in cents. Refunds and
 * chargebacks are negative. Buyer names and e-mails are never read: the
 * drafts are monthly summaries and don't need personal data.
 */

export interface PayoutRow {
  /** 1-based line in the file, header included. */
  line: number;
  /** The platform's own payment id; dedupes re-uploads. */
  id: string;
  /** Calendar day at UTC midnight (Prague day for timestamps with a zone). */
  date: Date;
  kind: "sale" | "refund";
  currency: string;
  /** What the buyer paid, tax included. */
  gross: string;
  /** Sales tax / VAT the platform collected and kept. */
  tax: string;
  /** Platform, gateway and processor fees together. */
  fee: string;
  /** What the creator was credited: gross − tax − fee. */
  net: string;
  description: string | null;
}

export interface PayoutSkip {
  line: number;
  /** payout_adjustment: a fee or correction of the payout itself (SWIFT fee, rebate), not a sale. */
  reason: "not_completed" | "withdrawal" | "payout_adjustment" | "duplicate_id" | "invalid_date" | "invalid_amount" | "invalid_currency" | "missing_id";
}

export type PayoutField = "id" | "date" | "amount" | "currency";

export type PayoutParseResult =
  | { ok: true; rows: PayoutRow[]; skipped: PayoutSkip[] }
  | { ok: false; error: "payout_import_empty" }
  | { ok: false; error: "payout_import_unknown_columns"; missing: PayoutField[]; headers: string[] };

const ALIASES = {
  id: ["transaction id", "payment id", "purchase id", "order id", "transaction", "id platby", "id transakce", "id objednavky", "id"],
  date: ["date", "date (utc)", "created", "created at", "purchase date", "purchase time", "time", "timestamp", "datum", "datum platby", "cas"],
  status: ["status", "payment status", "stav"],
  type: ["type", "transaction type", "kind", "typ", "typ platby"],
  gross: ["price", "gross", "gross amount", "amount", "total", "amount paid", "castka", "cena", "zaplaceno", "hruba castka"],
  tax: ["sales tax", "tax", "vat", "dan", "dph"],
  net: ["net", "net amount", "earnings", "your earnings", "creator earnings", "received", "vyplata", "castka k vyplate", "cista castka", "vydelek"],
  currency: ["currency", "mena"],
  description: ["package", "packages", "product", "resource", "item", "description", "tier", "popis", "produkt", "typ predplatneho"],
} as const;

/** Every fee column is summed: Tebex and BuiltByBit list the platform and the gateway fee apart. */
const FEE_HEADERS = ["fee", "fees", "platform fee", "gateway fee", "processor fee", "processing fee", "payment fee", "commission", "provize", "poplatek", "poplatky"];

const NOT_COMPLETED = /pending|fail|declin|cancel|void|incomplete|expired|awaiting|ceka|zamitnut|neuspes|zrusen/;
const REFUND = /refund|chargeback|revers|dispute|vracen|vratka/;
const WITHDRAWAL = /withdraw|payout|transfer out|vyber|vyplat/;

const cents = (amount: string) => Math.round(Number(amount) * 100);
const money = (c: number) => (c / 100).toFixed(2);

export function parsePayoutTable(platform: PayoutPlatform, table: string[][]): PayoutParseResult {
  if (platform === "paddle") return parsePaddleReport(table);
  if (platform === "gumroad") return parseGumroadPayout(table);
  if (platform === "polar") return parsePolarIncome(table);
  if (platform === "fastspring") return parseFastSpringLineItems(table);
  if (platform === "googleplay") return parseGooglePlayEarnings(table);
  if (platform === "appstore") return parseAppStoreFinancial(table);
  const nonEmpty = table.filter((r) => r.some((c) => c.trim() !== ""));
  if (nonEmpty.length < 2) return { ok: false, error: "payout_import_empty" };
  const headerIndex = table.indexOf(nonEmpty[0]!);
  const headers = nonEmpty[0]!.map(normalizeHeader);
  const col = (names: readonly string[]) => {
    for (const name of names) {
      const i = headers.indexOf(name);
      if (i >= 0) return i;
    }
    return -1;
  };
  const idx = Object.fromEntries(Object.entries(ALIASES).map(([k, names]) => [k, col(names)])) as Record<keyof typeof ALIASES, number>;
  const feeCols = headers.flatMap((h, i) => (FEE_HEADERS.includes(h) ? [i] : []));
  const info = PLATFORMS[platform];

  const missing: PayoutField[] = [];
  if (idx.id < 0) missing.push("id");
  if (idx.date < 0) missing.push("date");
  if (idx.gross < 0 && idx.net < 0) missing.push("amount");
  if (idx.currency < 0 && !info.defaultCurrency) missing.push("currency");
  if (missing.length > 0) return { ok: false, error: "payout_import_unknown_columns", missing, headers: nonEmpty[0]!.map((h) => h.trim()) };

  const rows: PayoutRow[] = [];
  const skipped: PayoutSkip[] = [];
  const seen = new Set<string>();
  // Tebex says its exports are in UTC; the others give a plain date.
  const utc = platform === "tebex";

  for (let r = headerIndex + 1; r < table.length; r++) {
    const cells = table[r]!;
    if (!cells.some((c) => c.trim() !== "")) continue;
    const line = r + 1;
    const cell = (i: number) => (i >= 0 ? (cells[i] ?? "").trim() : "");
    const status = normalizeHeader(`${cell(idx.status)} ${cell(idx.type)}`);
    if (WITHDRAWAL.test(normalizeHeader(cell(idx.type)))) {
      skipped.push({ line, reason: "withdrawal" });
      continue;
    }
    if (NOT_COMPLETED.test(status)) {
      skipped.push({ line, reason: "not_completed" });
      continue;
    }
    const id = cell(idx.id);
    if (!id) {
      skipped.push({ line, reason: "missing_id" });
      continue;
    }
    if (seen.has(id)) {
      skipped.push({ line, reason: "duplicate_id" });
      continue;
    }
    const date = parseDate(cell(idx.date), { utc });
    if (!date) {
      skipped.push({ line, reason: "invalid_date" });
      continue;
    }
    const currency = (cell(idx.currency) || info.defaultCurrency || "").toUpperCase();
    if (!CURRENCY_PATTERN.test(currency)) {
      skipped.push({ line, reason: "invalid_currency" });
      continue;
    }
    const read = (i: number) => (i >= 0 && cell(i) !== "" ? parseAmount(cell(i)) : undefined);
    const grossRaw = read(idx.gross);
    const netRaw = read(idx.net);
    const taxRaw = read(idx.tax);
    const feeRaw = feeCols.map(read);
    if (grossRaw === null || netRaw === null || taxRaw === null || feeRaw.some((f) => f === null) || (grossRaw === undefined && netRaw === undefined)) {
      skipped.push({ line, reason: "invalid_amount" });
      continue;
    }
    const refund = REFUND.test(status) || Number(grossRaw ?? netRaw) < 0;
    // Exports differ in whether a refund carries a minus sign; the status decides.
    const sign = refund ? -1 : 1;
    const abs = (v: string | undefined) => (v === undefined ? undefined : Math.abs(cents(v)));
    const tax = sign * (abs(taxRaw) ?? 0);
    const feeSum = feeRaw.reduce((s, f) => s + (abs(f as string | undefined) ?? 0), 0);
    let gross: number;
    let net: number;
    let fee: number;
    if (grossRaw !== undefined && netRaw !== undefined) {
      gross = sign * abs(grossRaw)!;
      net = sign * abs(netRaw)!;
      fee = gross - tax - net;
    } else if (grossRaw !== undefined) {
      gross = sign * abs(grossRaw)!;
      fee = sign * feeSum;
      net = gross - tax - fee;
    } else {
      net = sign * abs(netRaw)!;
      fee = sign * feeSum;
      gross = net + tax + fee;
    }
    seen.add(id);
    rows.push({
      line,
      id: id.slice(0, 200),
      date,
      kind: refund ? "refund" : "sale",
      currency,
      gross: money(gross),
      tax: money(tax),
      fee: money(fee),
      net: money(net),
      description: cell(idx.description).slice(0, 200) || null,
    });
  }
  return { ok: true, rows, skipped };
}
