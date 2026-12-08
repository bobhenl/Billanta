import {
  BankStatementParseError,
  canonicalBankAccount,
  decimalAmount,
  dropSharedReferences,
  normalizeVariableSymbol,
  nullIfBlank,
  symbolFrom,
  type BankStatementEntry,
  type ParsedBankStatement,
} from './bank-statements.js';
import { normalizeIban } from './bank-account-validator.js';

/**
 * MT940, the SWIFT customer statement. German, Austrian, Dutch, Polish and
 * some Czech banks still offer it next to camt.053 (often as `.sta`).
 *
 * A file holds one or more statements, each a list of `:TAG:value` fields
 * (a value may continue on the following lines). The ones read here:
 *
 * - `:25:` the account (IBAN, or "bank code/account"),
 * - `:60F:` / `:60M:` the opening balance, whose 3 letters after the date
 *   are the account currency,
 * - `:61:` one movement: value date YYMMDD, optional booking date MMDD,
 *   C / D (RC / RD for a reversal), an optional funds code letter, the
 *   amount with a decimal comma, the type code (N + 3 characters), the
 *   customer reference and after `//` the bank's own reference,
 * - `:86:` the details of the movement before it. German banks structure it
 *   as a 3-digit business code followed by `?nn` subfields (?20–?29 and
 *   ?60–?63 the remittance text, ?31 the counterparty IBAN, ?32–?33 its
 *   name); Dutch banks use `/KEY/value/` pairs (NAME, REMI, IBAN, CNTP).
 *   Anything else is kept as the message.
 *
 * Reversals (RC / RD) are skipped, as `RvslInd` in camt.053.
 */

interface Field {
  tag: string;
  value: string;
}

/** Splits a statement block into its fields, joining continuation lines with "\n". */
function fields(block: string): Field[] {
  const out: Field[] = [];
  for (const line of block.split(/\r\n|\r|\n/)) {
    const match = /^:(\d{2}[A-Z]?):(.*)$/.exec(line);
    if (match) out.push({ tag: match[1]!, value: match[2]! });
    else if (out.length > 0 && line.trim() !== '' && line.trim() !== '-') out[out.length - 1]!.value += `\n${line}`;
  }
  return out;
}

const STATEMENT_LINE =
  /^(\d{2})(\d{2})(\d{2})(\d{2})?(\d{2})?(R?[CD])([A-Z])?(\d+(?:,\d*)?)([NSF][A-Z0-9]{3})([^\n]*?)(?:\/\/([^\n]*))?(?:\n([\s\S]*))?$/;

/** YYMMDD (value date) plus an optional MMDD booking date; the booking date wins, in the right year. */
function bookingDay(yy: string, mm: string, dd: string, bookMm?: string, bookDd?: string): string | null {
  let year = 2000 + Number(yy);
  let month = Number(mm);
  let day = Number(dd);
  if (bookMm && bookDd) {
    const bm = Number(bookMm);
    // A movement valued on 31 Dec and booked on 2 Jan (or the other way round) crosses the year.
    if (month === 12 && bm === 1) year += 1;
    else if (month === 1 && bm === 12) year -= 1;
    month = bm;
    day = Number(bookDd);
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date.toISOString().slice(0, 10);
}

interface Details {
  name: string | null;
  account: string | null;
  message: string | null;
}

/** German `?nn` subfields (DFÜ-Abkommen Anlage 3). */
function germanDetails(text: string): Details {
  const flat = text.replace(/\n/g, '');
  const parts = new Map<string, string>();
  for (const m of flat.matchAll(/\?(\d{2})([^?]*)/g)) {
    parts.set(m[1]!, (parts.get(m[1]!) ?? '') + m[2]!);
  }
  const join = (keys: string[]) => keys.map((k) => parts.get(k) ?? '').join('');
  let message = join(['20', '21', '22', '23', '24', '25', '26', '27', '28', '29', '60', '61', '62', '63']);
  // SEPA remittance: "EREF+…SVWZ+text" – the purpose after SVWZ+ is what the payer wrote.
  const svwz = /SVWZ\+(.*?)(?=(?:ABWA|ABWE|IBAN|BIC|EREF|KREF|MREF|CRED|DEBT)\+|$)/.exec(message);
  if (svwz) message = svwz[1]!;
  return {
    name: nullIfBlank(join(['32', '33'])),
    account: nullIfBlank(parts.get('31') ?? null),
    message: nullIfBlank(message),
  };
}

/** Dutch `/KEY/value/` details (ING, ABN AMRO, Rabobank). */
function slashDetails(text: string): Details | null {
  const flat = text.replace(/\n/g, '');
  if (!/^\/[A-Z]{2,4}\//.test(flat)) return null;
  const tokens = flat.split('/');
  const keys = new Set(['TRTP', 'IBAN', 'BIC', 'NAME', 'REMI', 'EREF', 'MARF', 'CSID', 'CNTP', 'ORDP', 'BENM', 'ID', 'ADDR', 'PURP', 'RTRN', 'ULTC', 'ULTD', 'USTD', 'STRD', 'ISSR', 'CUR', 'CD']);
  const values = new Map<string, string[]>();
  let current: string | null = null;
  for (const token of tokens.slice(1)) {
    if (keys.has(token) && (current === null || (values.get(current)?.length ?? 0) > 0 || current === 'REMI' || current === 'CNTP' || current === 'USTD')) {
      current = token;
      values.set(current, []);
    } else if (current) {
      values.get(current)!.push(token);
    }
  }
  const first = (key: string) => nullIfBlank(values.get(key)?.filter(Boolean).join('/') ?? null);
  // /CNTP/<iban>/<bic>/<name>/<city>/ (Rabobank) holds account and name together.
  const cntp = values.get('CNTP');
  const remi = values.get('USTD') ?? values.get('REMI');
  return {
    name: first('NAME') ?? nullIfBlank(cntp?.[2] ?? null),
    account: first('IBAN') ?? nullIfBlank(cntp?.[0] ?? null),
    message: nullIfBlank(remi?.filter(Boolean).join(' ') ?? null),
  };
}

function details(text: string | undefined): Details {
  if (!text) return { name: null, account: null, message: null };
  if (/^\d{3}\?/.test(text.replace(/\n/g, ''))) return germanDetails(text);
  return slashDetails(text) ?? { name: null, account: null, message: nullIfBlank(text.replace(/\n/g, ' ')) };
}

/** Parses an MT940 file. Throws `BankStatementParseError` with every bad line. */
export function parseMt940(content: string): ParsedBankStatement {
  const text = (content.charCodeAt(0) === 0xfeff ? content.slice(1) : content)
    // The SWIFT envelope: "{1:…}{2:…}{4:" before the fields, "-}" after them.
    .replace(/\{[1-3]:[^}]*\}/g, '')
    .replace(/\{4:/g, '\n')
    .replace(/^-\}?\s*$/gm, '\n');
  const all = fields(text);
  if (!all.some((f) => f.tag === '61') && !all.some((f) => f.tag === '20')) {
    throw new BankStatementParseError('Not an MT940 statement (no :20: or :61: field)');
  }

  let accountNumber: string | null = null;
  let currency: string | null = null;
  const entries: BankStatementEntry[] = [];
  const errors: string[] = [];
  let index = 0;
  for (let i = 0; i < all.length; i++) {
    const { tag, value } = all[i]!;
    if (tag === '20') currency = null;
    if (tag === '25') {
      const raw = value.trim();
      const iban = normalizeIban(raw.split('/').pop() ?? raw);
      accountNumber ??= /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban) ? iban : raw;
    }
    if (tag === '60F' || tag === '60M') {
      currency = /^[CD]\d{6}([A-Z]{3})/.exec(value.trim())?.[1] ?? currency;
    }
    if (tag !== '61') continue;
    index++;
    const where = `Movement ${index}`;
    const match = STATEMENT_LINE.exec(value.trim());
    if (!match) {
      errors.push(`${where}: unreadable :61: line "${value.split('\n')[0]!.slice(0, 40)}"`);
      continue;
    }
    const [, yy, mm, dd, bookMm, bookDd, mark, , rawAmount, , , bankRef] = match;
    if (mark === 'RC' || mark === 'RD') continue;
    const bookingDate = bookingDay(yy!, mm!, dd!, bookMm, bookDd);
    const amount = decimalAmount(rawAmount!.replace(',', '.').replace(/\.$/, ''));
    if (!bookingDate) {
      errors.push(`${where}: invalid date`);
      continue;
    }
    if (!amount || !currency) {
      errors.push(`${where}: invalid amount or no currency (:60F:)`);
      continue;
    }
    const next = all[i + 1];
    const info = details(next?.tag === '86' ? next.value : undefined);
    entries.push({
      bookingDate,
      amount,
      direction: mark === 'C' ? 'credit' : 'debit',
      currency,
      variableSymbol: normalizeVariableSymbol(symbolFrom(info.message, 'VS')),
      constantSymbol: symbolFrom(info.message, 'KS'),
      specificSymbol: symbolFrom(info.message, 'SS'),
      counterpartyAccount: canonicalBankAccount(info.account),
      counterpartyName: info.name,
      message: info.message,
      bankReference: nullIfBlank(bankRef ?? null),
    });
  }

  if (errors.length > 0) throw new BankStatementParseError('The MT940 file has invalid movements', errors);
  return { format: 'mt940', accountNumber, entries: dropSharedReferences(entries) };
}
