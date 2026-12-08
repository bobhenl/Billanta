import { BadRequestException } from "@nestjs/common";
import { CURRENCY_PATTERN, normalizeHeader, nullIfEmpty, parseAmount, parseDate } from "./csv-values";
import { detectBankLayout } from "./bank-csv-layouts";
import { detectFintechFormat, type FintechFormat } from "./fintech-csv";

/**
 * The bank-statement CSV formats this module accepts – see
 * `apps/backend/README.md`'s "Bank reconciliation" section for the
 * user-facing documentation. Billanta's own format (date, amount, currency,
 * variable_symbol, counterparty_account, counterparty_name) always works;
 * on top of that the usual CZ/SK bank exports are recognised by their
 * column names (Fio, ČSOB, KB, Raiffeisen, Tatra banka…), with `;` or tab
 * delimiters, DD.MM.YYYY dates, decimal commas and a few preamble lines
 * before the header. The CSV exports of Wise, Revolut and Stripe have their
 * own rules (`fintech-csv.ts`), and so do the foreign bank exports whose
 * sign or date format the generic reader cannot guess (`bank-csv-layouts.ts`:
 * N26, bunq, ING, Deutsche Bank, Sparkasse, mBank, Monzo, Chase…). Anything
 * else needs a small conversion to the plain format.
 */
export interface ParsedBankTransactionRow {
  transactionDate: Date;
  /** Decimal string with exactly 2 fraction digits, e.g. "1500.00" — matches
   *  `bank_transactions.amount`'s `numeric(14, 2)` column. */
  amount: string;
  currency: string;
  variableSymbol: string | null;
  counterpartyAccount: string | null;
  counterpartyName: string | null;
  /** The payer's note, when the source has one. */
  message?: string | null;
  /** Constant and specific symbol, digits only, when the source has them. */
  constantSymbol?: string | null;
  specificSymbol?: string | null;
}

/** A CSV row; the Wise / Revolut / Stripe exports also carry an id and a fee. */
export interface ParsedCsvRow extends ParsedBankTransactionRow {
  /** Provider-prefixed transaction id from the export, e.g. "revolut:<id>:EUR". */
  externalId?: string | null;
  /** Fee the provider kept, positive decimal string in `currency`. */
  fee?: string | null;
}

/**
 * Accepted names for each column, after `normalizeHeader` (lower case, no
 * diacritics, single spaces). The first name is Billanta's own format.
 */
const COLUMN_ALIASES = {
  date: [
    "date",
    "datum",
    "datum zauctovani",
    "datum zauctovania",
    "datum provedeni",
    "datum transakce",
    "datum transakcie",
    "datum pohybu",
    "booking date",
    "transaction date",
    // German, Polish, Spanish, Italian, French and Hungarian bank exports (day-first dates).
    "buchungstag",
    "buchungsdatum",
    "data operacji",
    "data ksiegowania",
    "fecha",
    "fecha operacion",
    "data operazione",
    "data contabile",
    "date operation",
    "konyvelesi datum",
  ],
  amount: [
    "amount",
    "objem",
    "castka",
    "suma",
    "zauctovana castka",
    "castka v mene uctu",
    "objem transakcie",
    "betrag",
    "kwota",
    "importe",
    "importo",
    "montant",
    "osszeg",
  ],
  // Not "valuta": in German exports it is the value date, in Italian and Hungarian ones the currency.
  currency: ["currency", "mena", "wahrung", "waehrung", "waluta", "divisa", "moneda", "devise", "penznem"],
  variableSymbol: ["variable_symbol", "vs", "variabilni symbol", "variabilny symbol", "variable symbol"],
  constantSymbol: ["constant_symbol", "ks", "konstantni symbol", "konstantny symbol", "constant symbol"],
  specificSymbol: ["specific_symbol", "ss", "specificky symbol", "specific symbol"],
  counterpartyAccount: [
    "counterparty_account",
    "protiucet",
    "cislo protiuctu",
    "protiucet/kod banky",
    "ucet protistrany",
    "cislo uctu protistrany",
    "counterparty account",
  ],
  counterpartyName: [
    "counterparty_name",
    "nazev protiuctu",
    "nazov protiuctu",
    "nazev uctu protistrany",
    "nazov uctu protistrany",
    "jmeno protistrany",
    "meno protistrany",
    "protistrana",
    "counterparty name",
    "empfanger",
    "auftraggeber/empfanger",
    "kontrahent",
    "beneficiario",
    "beneficiaire",
  ],
  bankCode: ["kod banky", "kod banky protiuctu", "bank code"],
  message: [
    "message",
    "zprava pro prijemce",
    "sprava pre prijemcu",
    "zprava",
    "sprava",
    "poznamka",
    "popis transakcie",
    "verwendungszweck",
    "concepto",
    "causale",
    "libelle",
    "kozlemeny",
  ],
} as const;

type Column = keyof typeof COLUMN_ALIASES;

/** Columns that must be present (looked up by name, order doesn't matter);
 * the others are optional and a row may leave any optional cell blank. */
const REQUIRED_COLUMNS: Column[] = ["date", "amount", "currency"];

/** How many leading lines may be skipped looking for the header. Bank
 * exports (Fio especially) start with a few lines of account details;
 * mBank's summary block runs to some 40 lines. */
const MAX_PREAMBLE_LINES = 60;

/** Matches `invoices.variableSymbol`'s `varchar(10)` column — validated here
 * so a too-long value fails with a clear CSV-row error instead of a raw
 * Postgres string-truncation error deep in the insert. */
const MAX_VARIABLE_SYMBOL_LENGTH = 10;

/**
 * Decodes an uploaded file: UTF-16 when it starts with a UTF-16 byte order
 * mark (Erste George exports), UTF-8 when it is valid UTF-8, otherwise
 * Windows-1250, which older Czech and Slovak banking software still uses.
 */
export function decodeBankStatement(buffer: Buffer): string {
  if (buffer[0] === 0xff && buffer[1] === 0xfe) return new TextDecoder("utf-16le").decode(buffer);
  if (buffer[0] === 0xfe && buffer[1] === 0xff) return new TextDecoder("utf-16be").decode(buffer);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder("windows-1250").decode(buffer);
  }
}

/**
 * Parses the whole file up front and either returns every row or throws
 * with the full list of row-level problems (never inserts partial data —
 * the caller runs this before touching the database, and the request's
 * transaction (see `TenantContextMiddleware`) would roll back anyway if it
 * didn't).
 */
export function parseBankStatementCsv(content: string): ParsedCsvRow[] {
  // Bank-exported CSVs are commonly saved with a UTF-8 BOM (especially from
  // Windows-based banking software) — strip it rather than let it corrupt
  // the first header cell's name.
  const normalized = content.charCodeAt(0) === 0xfeff ? content.slice(1) : content;
  const lines = normalized.split(/\r\n|\r|\n/).filter((line) => line.trim().length > 0);

  if (lines.length === 0) {
    throw new BadRequestException("CSV file is empty");
  }

  let headerLine = 0;
  let delimiter = detectDelimiter(lines[0]);
  let columns = mapColumns(splitCsvLine(lines[0], delimiter));
  for (let i = 0; i < Math.min(lines.length, MAX_PREAMBLE_LINES); i++) {
    const d = detectDelimiter(lines[i]);
    const headerCells = splitCsvLine(lines[i], d);
    const headers = headerCells.map(normalizeHeader);
    const fintech = detectFintechFormat(headers) ?? detectBankLayout(headers);
    if (fintech) return parseFintechRows(fintech, headers, lines, i, d);
    const candidate = mapColumns(headerCells);
    if (candidate.date !== undefined && candidate.amount !== undefined) {
      headerLine = i;
      delimiter = d;
      columns = candidate;
      break;
    }
  }

  const missing = REQUIRED_COLUMNS.filter((name) => columns[name] === undefined);
  if (missing.length > 0) {
    throw new BadRequestException(
      `CSV is missing required column(s): ${missing.map((name) => COLUMN_ALIASES[name][0]).join(", ")}. ` +
        "It needs at least a date, an amount and a currency column (Billanta's names or the ones your bank uses).",
    );
  }

  const headerWidth = Math.max(...Object.values(columns).map((idx) => idx + 1));
  const rows: ParsedBankTransactionRow[] = [];
  const errors: string[] = [];

  for (let i = headerLine + 1; i < lines.length; i++) {
    const lineNumber = i + 1; // 1-based — matches what a user sees in a text editor / spreadsheet app.
    const cells = splitCsvLine(lines[i], delimiter);
    if (cells.every((value) => value.trim() === "")) continue;

    if (cells.length < headerWidth) {
      errors.push(`Line ${lineNumber}: expected ${headerWidth} columns, found ${cells.length}`);
      continue;
    }

    const cell = (name: Column) => {
      const idx = columns[name];
      return idx === undefined ? "" : (cells[idx] ?? "").trim();
    };
    const rawDate = cell("date");
    const rawAmount = cell("amount");
    const rawCurrency = cell("currency").toUpperCase();
    const rawVariableSymbol = nullIfEmpty(cell("variableSymbol"));

    const transactionDate = parseDate(rawDate);
    if (!transactionDate) {
      errors.push(`Line ${lineNumber}: invalid date "${rawDate}" (expected YYYY-MM-DD or DD.MM.YYYY)`);
      continue;
    }

    const amount = parseAmount(rawAmount);
    if (amount === null) {
      errors.push(
        `Line ${lineNumber}: invalid amount "${rawAmount}" (expected a decimal number, e.g. 1500.00, -450,50 or 1 500,00)`,
      );
      continue;
    }

    if (!CURRENCY_PATTERN.test(rawCurrency)) {
      errors.push(
        `Line ${lineNumber}: invalid currency "${rawCurrency}" (expected a 3-letter ISO 4217 code, e.g. CZK)`,
      );
      continue;
    }

    if (rawVariableSymbol && rawVariableSymbol.length > MAX_VARIABLE_SYMBOL_LENGTH) {
      errors.push(
        `Line ${lineNumber}: variable_symbol "${rawVariableSymbol}" is longer than ` +
          `${MAX_VARIABLE_SYMBOL_LENGTH} characters`,
      );
      continue;
    }

    let counterpartyAccount = nullIfEmpty(cell("counterpartyAccount"));
    const bankCode = nullIfEmpty(cell("bankCode"));
    if (counterpartyAccount && bankCode && !counterpartyAccount.includes("/")) {
      counterpartyAccount = `${counterpartyAccount}/${bankCode}`;
    }

    rows.push({
      transactionDate,
      amount,
      currency: rawCurrency,
      variableSymbol: rawVariableSymbol,
      counterpartyAccount,
      counterpartyName: nullIfEmpty(cell("counterpartyName")),
      message: nullIfEmpty(cell("message")),
      constantSymbol: paymentSymbol(cell("constantSymbol"), 4),
      specificSymbol: paymentSymbol(cell("specificSymbol"), 10),
    });
  }

  return finish(rows, errors);
}

/** KS (4 digits) or SS (10) as an invoice can carry it; anything else is dropped, not an error. */
export function paymentSymbol(raw: string | null | undefined, maxDigits: number): string | null {
  const value = raw?.trim() ?? "";
  return /^\d+$/.test(value) && value.length <= maxDigits && !/^0+$/.test(value) ? value : null;
}

function finish(rows: ParsedCsvRow[], errors: string[], skipped = 0): ParsedCsvRow[] {
  if (errors.length > 0) {
    throw new BadRequestException({
      message: "CSV contains invalid rows – no rows were imported",
      errors,
    });
  }

  if (rows.length === 0) {
    throw new BadRequestException(
      skipped > 0
        ? "CSV has no completed payments (only cancelled, pending or internal conversion rows)"
        : "CSV has a valid header but no data rows",
    );
  }

  return rows;
}

/** Rows of a Wise / Revolut / Stripe or foreign bank export, read by its own rules. */
function parseFintechRows(
  format: FintechFormat,
  headers: string[],
  lines: string[],
  headerLine: number,
  delimiter: string,
): ParsedCsvRow[] {
  const rows: ParsedCsvRow[] = [];
  const errors: string[] = [];
  let skipped = 0;
  for (let i = headerLine + 1; i < lines.length; i++) {
    const cells = splitCsvLine(lines[i], delimiter);
    if (cells.every((value) => value.trim() === "")) continue;
    const cell = (...names: string[]) => {
      for (const name of names) {
        const idx = headers.indexOf(name);
        const value = idx >= 0 ? (cells[idx] ?? "").trim() : "";
        if (value) return value;
      }
      return "";
    };
    const result = format.parseRow(cell, headers);
    if ("error" in result) errors.push(`Line ${i + 1}: ${result.error}`);
    else if ("skip" in result) skipped++;
    else rows.push(result.row);
  }
  return finish(rows, errors, skipped);
}

function mapColumns(headerCells: string[]): Partial<Record<Column, number>> {
  const names = headerCells.map(normalizeHeader);
  const result: Partial<Record<Column, number>> = {};
  for (const column of Object.keys(COLUMN_ALIASES) as Column[]) {
    const aliases: readonly string[] = COLUMN_ALIASES[column];
    const idx = names.findIndex((name) => aliases.includes(name));
    if (idx >= 0) result[column] = idx;
  }
  return result;
}

/** Picks the delimiter used most often outside quotes in a line; comma when none. */
function detectDelimiter(line: string): string {
  const counts: Record<string, number> = { ",": 0, ";": 0, "\t": 0 };
  let inQuotes = false;
  for (const char of line) {
    if (char === '"') inQuotes = !inQuotes;
    else if (!inQuotes && char in counts) counts[char]++;
  }
  const [best, count] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  return count > 0 ? best : ",";
}

/**
 * Minimal RFC-4180-style line splitter: handles double-quoted fields with
 * embedded delimiters and `""`-escaped quotes within a quoted field. This is
 * intentionally NOT a full CSV/MT940 parser — MT940 is a fixed-width-ish
 * SWIFT statement format, structurally unrelated to CSV, and out of scope
 * for this MVP (see README) even though `bank_statement_imports.source`
 * already has an `mt940` enum value reserved for it.
 */
function splitCsvLine(line: string, delimiter = ","): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];

    if (inQuotes) {
      if (char === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        current += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === delimiter) {
      cells.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  cells.push(current);
  return cells;
}
