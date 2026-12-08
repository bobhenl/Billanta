import { BadRequestException } from "@nestjs/common";
import {
  BankStatementParseError,
  detectBankStatementFormat,
  parseCamt053,
  parseGpc,
  parseMt940,
  parseOfx,
  type BankStatementFormat,
  type ParsedBankStatement,
} from "@faktur/cz-compliance";
import { decodeBankStatement, parseBankStatementCsv, paymentSymbol, type ParsedBankTransactionRow } from "./csv-parser";

// .txt: MT940 often comes as plain text; the content decides (see detectBankStatementFormat).
export const STATEMENT_EXTENSIONS = [".csv", ".xml", ".gpc", ".abo", ".sta", ".mt940", ".940", ".txt", ".ofx", ".qfx"] as const;

export interface UploadedStatementRow extends ParsedBankTransactionRow {
  externalId: string | null;
  /** Fee kept by a payment provider (Wise, Revolut, Stripe CSV), in `currency`. */
  fee?: string | null;
}

/** bank_transactions.external_id is varchar(300). */
const EXTERNAL_ID_MAX = 300;

export function hasStatementExtension(filename: string): boolean {
  const name = filename.toLowerCase();
  return STATEMENT_EXTENSIONS.some((ext) => name.endsWith(ext));
}

/**
 * Incoming payments of a parsed camt / GPC / MT940 / OFX statement as rows for
 * `persistAndMatch`. Outgoing ones are left out, as in the Fio sync: they
 * never pay an invoice. The id is namespaced by format and account, so the
 * same bank reference in another account's statement stays distinct.
 * camt.052 and camt.054 share the camt053 prefix: the bank's reference of a
 * movement is the same in its intraday report, its notification and the
 * day's statement, so uploading two of them does not book it twice.
 */
export function statementToRows(statement: ParsedBankStatement): UploadedStatementRow[] {
  const prefix = sourceOf(statement.format);
  return statement.entries
    .filter((entry) => entry.direction === "credit")
    .map((entry) => {
      const [y, m, d] = entry.bookingDate.split("-").map(Number);
      return {
        transactionDate: new Date(Date.UTC(y, m - 1, d)),
        amount: entry.amount,
        currency: entry.currency,
        variableSymbol: entry.variableSymbol,
        counterpartyAccount: entry.counterpartyAccount,
        counterpartyName: entry.counterpartyName,
        message: entry.message,
        constantSymbol: paymentSymbol(entry.constantSymbol, 4),
        specificSymbol: paymentSymbol(entry.specificSymbol, 10),
        externalId: entry.bankReference
          ? `${prefix}:${statement.accountNumber ?? ""}:${entry.bankReference}`.slice(0, EXTERNAL_ID_MAX)
          : null,
      };
    });
}

type StatementSource = "camt053" | "gpc" | "mt940" | "ofx";

/** The `bank_statement_source` value of a parsed format. */
function sourceOf(format: BankStatementFormat): StatementSource {
  return format === "camt052" || format === "camt054" ? "camt053" : format;
}

const PARSERS: Record<BankStatementFormat, (content: string) => ParsedBankStatement> = {
  camt052: parseCamt053,
  camt053: parseCamt053,
  camt054: parseCamt053,
  gpc: parseGpc,
  mt940: parseMt940,
  ofx: parseOfx,
};

/**
 * Detects the format of an uploaded statement and parses it. Parse errors
 * become a 400 with the stable code `bank_statement_invalid` and the
 * row-level problems, like the CSV parser's errors.
 */
export function parseUploadedStatement(
  filename: string,
  file: Buffer,
): { source: "csv" | StatementSource; rows: UploadedStatementRow[] } {
  // GPC is CP1250, camt is UTF-8 by its XML declaration, CSV either; the decoder tries UTF-8 first.
  const content = decodeBankStatement(file);
  const format = detectBankStatementFormat(filename, content);
  if (format === null) throw new BadRequestException("bank_statement_unknown_format");
  if (format === "csv") {
    // Wise, Revolut and Stripe exports carry their own transaction id and fee; bank CSVs have neither.
    return {
      source: "csv",
      rows: parseBankStatementCsv(content).map((row) => ({ ...row, externalId: row.externalId ?? null, fee: row.fee ?? null })),
    };
  }
  try {
    const statement = PARSERS[format](content);
    return { source: sourceOf(format), rows: statementToRows(statement) };
  } catch (error) {
    if (error instanceof BankStatementParseError) {
      throw new BadRequestException({ message: "bank_statement_invalid", detail: error.message, errors: error.errors });
    }
    throw error;
  }
}
