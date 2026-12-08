import { buildRow, SKIP, type CellLookup, type FintechFormat, type FintechRowResult } from "./fintech-csv";
import { negateAmount, parseAmount } from "./csv-values";

/**
 * CSV exports of foreign banks whose column names, sign or date format the
 * generic parser in `csv-parser.ts` cannot read: N26, bunq, ING (NL, DE),
 * Deutsche Bank, Sparkasse, Commerzbank, Erste George (AT), mBank (PL),
 * Monzo, Starling, Chase and Bank of America. They are recognised by their
 * header row like the Wise / Revolut / Stripe exports and share their row
 * builder, so a row has the same shape whichever way it came in.
 *
 * Every layout here is built from the bank's documented or published
 * column names; `docs/imports/import-sources-research.md` lists the banks
 * that still need a sample export. Like every CSV upload, outgoing rows are
 * kept (as negative amounts); only the bank's own non-movement rows
 * (balances, pending bookings) are dropped.
 */

/** Day-first ("03/11/2026", "03.11.26") or month-first ("11/03/2026") slash dates, and "20261103". */
function isoDate(raw: string, order: "dmy" | "mdy" | "ymd"): string {
  const value = raw.trim();
  if (order === "ymd") {
    const m = /^(\d{4})(\d{2})(\d{2})$/.exec(value);
    return m ? `${m[1]}-${m[2]}-${m[3]}` : value;
  }
  const m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{2}|\d{4})(?!\d)/.exec(value);
  if (!m) return value;
  const [first, second, year] = [m[1]!, m[2]!, m[3]!];
  const [day, month] = order === "dmy" ? [first, second] : [second, first];
  // Two-digit years (Sparkasse "03.11.26") are this century: statements are never older.
  const fullYear = year.length === 2 ? `20${year}` : year;
  return `${fullYear}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}

function has(headers: string[], ...names: string[]): boolean {
  return names.every((name) => headers.includes(name));
}

/** The currency in a header like "Amount (EUR)". */
function headerCurrency(headers: string[], pattern: RegExp): string | null {
  for (const header of headers) {
    const m = pattern.exec(header);
    if (m) return m[1]!.toUpperCase();
  }
  return null;
}

interface SimpleRow {
  date: string;
  rawAmount: string;
  amount?: string | null;
  currency: string;
  name?: string;
  account?: string;
  message?: string;
  externalId?: string | null;
}

function row(input: SimpleRow): FintechRowResult {
  return buildRow({
    rawDate: input.date,
    utc: false,
    amount: input.amount === undefined ? parseAmount(input.rawAmount) : input.amount,
    rawAmount: input.rawAmount,
    currency: input.currency,
    counterpartyName: input.name || null,
    counterpartyAccount: input.account || null,
    reference: input.message || null,
    message: input.message || null,
    externalId: input.externalId ?? null,
  });
}

/** A footer or balance line: no date and no amount. */
function blank(cell: CellLookup, date: string, amount: string): boolean {
  return cell(date) === "" && cell(amount) === "";
}

/**
 * N26 (Settings → Statements → CSV). The current export has "Booking Date,
 * Partner Name, Partner Iban, Payment Reference, Amount (EUR)"; older ones
 * were localised (EN Payee / DE Empfänger / FR Bénéficiaire). ISO dates,
 * signed amounts with a decimal point.
 */
const n26: FintechFormat = {
  name: "n26",
  matches: (h) =>
    (h.includes("amount (eur)") && (h.includes("partner name") || h.includes("payee"))) ||
    has(h, "empfanger", "betrag (eur)") ||
    has(h, "beneficiaire", "montant (eur)"),
  parseRow(cell, headers) {
    const amountHeader = ["amount (eur)", "betrag (eur)", "montant (eur)"].find((h) => headers.includes(h))!;
    if (blank(cell, "booking date", amountHeader) && cell("date", "datum") === "") return SKIP;
    return row({
      date: cell("booking date", "date", "datum"),
      rawAmount: cell(amountHeader),
      currency: "EUR",
      name: cell("partner name", "payee", "empfanger", "beneficiaire"),
      account: cell("partner iban", "account number", "kontonummer", "numero de compte"),
      message: cell("payment reference", "verwendungszweck", "reference de paiement"),
    });
  },
};

/**
 * bunq (Export → CSV): "Date, Interest Date, Amount, Account, Counterparty,
 * Name, Description". No currency column; bunq accounts are EUR.
 */
const bunq: FintechFormat = {
  name: "bunq",
  matches: (h) => has(h, "date", "interest date", "amount", "counterparty", "name", "description"),
  parseRow(cell) {
    if (blank(cell, "date", "amount")) return SKIP;
    return row({
      date: cell("date"),
      rawAmount: cell("amount"),
      currency: "EUR",
      name: cell("name"),
      account: cell("counterparty"),
      message: cell("description"),
    });
  },
};

/**
 * ING Netherlands (Mijn ING → Af- en bijschrijvingen downloaden, comma or
 * semicolon CSV): dates as YYYYMMDD, an unsigned "Bedrag (EUR)" with a
 * decimal comma and the direction in "Af Bij" (Af = out).
 */
const ingNl: FintechFormat = {
  name: "ing-nl",
  matches: (h) => has(h, "naam / omschrijving", "af bij", "bedrag (eur)"),
  parseRow(cell) {
    if (blank(cell, "datum", "bedrag (eur)")) return SKIP;
    const rawAmount = cell("bedrag (eur)");
    const amount = parseAmount(rawAmount);
    const direction = cell("af bij").toLowerCase();
    if (direction !== "af" && direction !== "bij") return { error: `unknown "Af Bij" value "${cell("af bij")}"` };
    return row({
      date: isoDate(cell("datum"), "ymd"),
      rawAmount,
      amount: amount && direction === "af" ? negateAmount(amount) : amount,
      currency: "EUR",
      name: cell("naam / omschrijving"),
      account: cell("tegenrekening"),
      message: cell("mededelingen"),
    });
  },
};

/**
 * ING Germany (Umsatzanzeige → CSV-Export): a preamble, then "Buchung;
 * Valuta / Wertstellung; Auftraggeber/Empfänger; Buchungstext;
 * Verwendungszweck; Saldo; Währung; Betrag; Währung". Two "Währung"
 * columns; the account's currency is the same in both.
 */
const ingDe: FintechFormat = {
  name: "ing-de",
  matches: (h) => has(h, "buchung", "auftraggeber/empfanger", "verwendungszweck", "betrag"),
  parseRow(cell) {
    if (blank(cell, "buchung", "betrag")) return SKIP;
    return row({
      date: cell("buchung"),
      rawAmount: cell("betrag"),
      currency: cell("wahrung") || "EUR",
      name: cell("auftraggeber/empfanger"),
      message: cell("verwendungszweck"),
    });
  },
};

/**
 * Deutsche Bank (Umsätze → CSV). German: "Buchungstag, Begünstigter /
 * Auftraggeber, Verwendungszweck, IBAN, Soll, Haben, Währung". English:
 * "Booking date, Beneficiary / Originator, Payment Details, IBAN, Debit,
 * Credit, Currency" with month-first dates. Debits are already negative.
 * The last line is the balance ("Kontostand" / "Account balance").
 */
const deutscheBank: FintechFormat = {
  name: "deutsche-bank",
  matches: (h) => has(h, "begunstigter / auftraggeber", "soll", "haben") || has(h, "beneficiary / originator", "debit", "credit"),
  parseRow(cell, headers) {
    const english = headers.includes("beneficiary / originator");
    const rawDate = cell("buchungstag", "booking date");
    if (rawDate === "" || /kontostand|account balance/i.test(rawDate)) return SKIP;
    const rawAmount = cell("haben", "credit") || cell("soll", "debit");
    return row({
      date: isoDate(rawDate, english ? "mdy" : "dmy"),
      rawAmount,
      currency: cell("wahrung", "currency") || "EUR",
      name: cell("begunstigter / auftraggeber", "beneficiary / originator"),
      account: cell("iban"),
      message: cell("verwendungszweck", "payment details"),
    });
  },
};

/**
 * Sparkasse "CSV-CAMT" export: "Auftragskonto; Buchungstag (DD.MM.YY);
 * Beguenstigter/Zahlungspflichtiger; Kontonummer/IBAN; Betrag; Waehrung;
 * Info". Rows whose Info says "Umsatz vorgemerkt" are not booked yet.
 */
const sparkasse: FintechFormat = {
  name: "sparkasse",
  matches: (h) => has(h, "auftragskonto", "buchungstag", "beguenstigter/zahlungspflichtiger", "betrag"),
  parseRow(cell) {
    if (blank(cell, "buchungstag", "betrag")) return SKIP;
    if (/vorgemerkt/i.test(cell("info"))) return SKIP;
    return row({
      date: isoDate(cell("buchungstag"), "dmy"),
      rawAmount: cell("betrag"),
      currency: cell("waehrung") || "EUR",
      name: cell("beguenstigter/zahlungspflichtiger"),
      account: cell("kontonummer/iban"),
      message: cell("verwendungszweck"),
    });
  },
};

/**
 * Commerzbank (Umsätze → CSV): "Buchungstag; Wertstellung; Umsatzart;
 * Buchungstext; Betrag; Währung; IBAN Auftraggeberkonto". The payer's name
 * and reference are both inside Buchungstext.
 */
const commerzbank: FintechFormat = {
  name: "commerzbank",
  matches: (h) => has(h, "buchungstag", "umsatzart", "buchungstext", "betrag", "iban auftraggeberkonto"),
  parseRow(cell) {
    if (blank(cell, "buchungstag", "betrag")) return SKIP;
    return row({
      date: isoDate(cell("buchungstag"), "dmy"),
      rawAmount: cell("betrag"),
      currency: cell("wahrung") || "EUR",
      message: cell("buchungstext"),
    });
  },
};

/**
 * Erste Bank / Sparkassen Austria "George" (Export → CSV, UTF-16):
 * "Buchungsdatum; Partnername; Partner IBAN; Betrag; Währung;
 * Zahlungsreferenz; Buchungs-Details".
 */
const georgeAt: FintechFormat = {
  name: "george-at",
  matches: (h) => has(h, "buchungsdatum", "partnername", "betrag"),
  parseRow(cell) {
    if (blank(cell, "buchungsdatum", "betrag")) return SKIP;
    return row({
      date: isoDate(cell("buchungsdatum"), "dmy"),
      rawAmount: cell("betrag"),
      currency: cell("wahrung") || "EUR",
      name: cell("partnername"),
      account: cell("partner iban"),
      message: cell("zahlungsreferenz", "buchungs-details"),
    });
  },
};

/**
 * mBank (Historia → Eksportuj → CSV): a long preamble, then "#Data
 * operacji; #Opis operacji; #Rachunek; #Kategoria; #Kwota". The current
 * export writes the currency after the amount ("-46,34 PLN"); the older
 * one has "#Tytuł, #Nadawca/Odbiorca, #Numer konta" and plain amounts.
 */
const mbank: FintechFormat = {
  name: "mbank",
  matches: (h) => has(h, "#data operacji", "#kwota"),
  parseRow(cell) {
    if (blank(cell, "#data operacji", "#kwota")) return SKIP;
    const rawAmount = cell("#kwota");
    const currency = /([A-Za-z]{3})\s*$/.exec(rawAmount)?.[1] ?? "PLN";
    return row({
      date: isoDate(cell("#data operacji"), "dmy"),
      rawAmount,
      currency,
      name: cell("#nadawca/odbiorca"),
      account: cell("#numer konta"),
      message: [cell("#opis operacji"), cell("#tytuł")].filter(Boolean).join(" "),
    });
  },
};

/**
 * Monzo (Export → CSV): "Transaction ID, Date (DD/MM/YYYY), Time, Type,
 * Name, Amount, Currency, Notes and #tags, Description". Each row has its
 * own id, so it becomes the external id like in the Wise and Revolut exports.
 */
const monzo: FintechFormat = {
  name: "monzo",
  matches: (h) => has(h, "transaction id", "date", "amount", "currency", "notes and #tags"),
  parseRow(cell) {
    if (blank(cell, "date", "amount")) return SKIP;
    const id = cell("transaction id");
    return row({
      date: isoDate(cell("date"), "dmy"),
      rawAmount: cell("amount"),
      currency: cell("currency"),
      name: cell("name"),
      message: cell("notes and #tags", "description"),
      externalId: id ? `monzo:${id}` : null,
    });
  },
};

/** Starling (Statements → CSV): "Date (DD/MM/YYYY), Counter Party, Reference, Type, Amount (GBP)". */
const starling: FintechFormat = {
  name: "starling",
  matches: (h) => h.includes("counter party") && h.includes("reference") && h.some((x) => /^amount \([a-z]{3}\)$/.test(x)),
  parseRow(cell, headers) {
    const amountHeader = headers.find((x) => /^amount \([a-z]{3}\)$/.test(x))!;
    if (blank(cell, "date", amountHeader)) return SKIP;
    return row({
      date: isoDate(cell("date"), "dmy"),
      rawAmount: cell(amountHeader),
      currency: headerCurrency(headers, /^amount \(([a-z]{3})\)$/) ?? "GBP",
      name: cell("counter party"),
      message: cell("reference"),
    });
  },
};

/** Chase checking (Download account activity → CSV): "Details, Posting Date (MM/DD/YYYY), Description, Amount, Type, Balance, Check or Slip #". */
const chase: FintechFormat = {
  name: "chase",
  matches: (h) => has(h, "details", "posting date", "description", "amount", "check or slip #"),
  parseRow(cell) {
    if (blank(cell, "posting date", "amount")) return SKIP;
    return row({
      date: isoDate(cell("posting date"), "mdy"),
      rawAmount: cell("amount"),
      currency: "USD",
      message: cell("description"),
    });
  },
};

/**
 * Bank of America checking (Download transactions → Microsoft Excel
 * format): a summary block, then "Date (MM/DD/YYYY), Description, Amount,
 * Running Bal.". The "Beginning balance" row has no amount.
 */
const bankOfAmerica: FintechFormat = {
  name: "bank-of-america",
  matches: (h) => has(h, "date", "description", "amount", "running bal."),
  parseRow(cell) {
    if (cell("amount") === "") return SKIP;
    return row({
      date: isoDate(cell("date"), "mdy"),
      rawAmount: cell("amount"),
      currency: "USD",
      message: cell("description"),
    });
  },
};

const LAYOUTS: FintechFormat[] = [n26, bunq, ingNl, ingDe, deutscheBank, sparkasse, commerzbank, georgeAt, mbank, monzo, starling, chase, bankOfAmerica];

export function detectBankLayout(headers: string[]): FintechFormat | null {
  return LAYOUTS.find((layout) => layout.matches(headers)) ?? null;
}
