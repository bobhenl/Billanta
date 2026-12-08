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

/**
 * OFX / QFX (Open Financial Exchange), the "Money / Quicken" download of US,
 * UK and some EU banks. Version 1.x is SGML (closing tags of leaf elements
 * are optional), 2.x is XML; reading every leaf as `<TAG>value` up to the
 * next `<` handles both.
 *
 * - `STMTRS` (bank) or `CCSTMTRS` (card) holds `CURDEF` and the account
 *   (`BANKACCTFROM/ACCTID` or `CCACCTFROM/ACCTID`),
 * - each `STMTTRN` is one movement: `DTPOSTED` (YYYYMMDD…), signed `TRNAMT`,
 *   `FITID` (the bank's unique id), `NAME` or `PAYEE/NAME`, `MEMO`, an
 *   optional `CURRENCY/CURSYM` (or `ORIGCURRENCY`) and `BANKACCTTO/ACCTID`.
 */

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decode(value: string): string {
  return value.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, name: string) => {
    if (name.startsWith('#x') || name.startsWith('#X')) return String.fromCodePoint(parseInt(name.slice(2), 16));
    if (name.startsWith('#')) return String.fromCodePoint(Number(name.slice(1)));
    return ENTITIES[name.toLowerCase()] ?? whole;
  });
}

/** The first `<TAG>value` inside `block`, trimmed and decoded. */
function leaf(block: string, tag: string): string | null {
  const match = new RegExp(`<${tag}>([^<\\r\\n]*)`, 'i').exec(block);
  return match ? nullIfBlank(decode(match[1]!.trim())) : null;
}

/** All `<TAG>…</TAG>` aggregates; aggregates always have a closing tag, also in OFX 1.x. */
function blocks(text: string, tag: string): string[] {
  return [...text.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'gi'))].map((m) => m[1]!);
}

function ofxDate(raw: string | null): string | null {
  const match = /^(\d{4})(\d{2})(\d{2})/.exec(raw ?? '');
  if (!match) return null;
  const [, y, m, d] = match;
  const date = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  if (date.getUTCMonth() !== Number(m) - 1 || date.getUTCDate() !== Number(d)) return null;
  return `${y}-${m}-${d}`;
}

/** Parses an OFX / QFX file. Throws `BankStatementParseError` with every bad movement. */
export function parseOfx(content: string): ParsedBankStatement {
  const text = content.charCodeAt(0) === 0xfeff ? content.slice(1) : content;
  const statements = [...blocks(text, 'STMTRS'), ...blocks(text, 'CCSTMTRS')];
  if (statements.length === 0) {
    throw new BankStatementParseError('Not an OFX bank or card statement (no STMTRS)');
  }

  let accountNumber: string | null = null;
  const entries: BankStatementEntry[] = [];
  const errors: string[] = [];
  let index = 0;
  for (const statement of statements) {
    const currency = leaf(statement, 'CURDEF')?.toUpperCase() ?? null;
    const from = blocks(statement, 'BANKACCTFROM')[0] ?? blocks(statement, 'CCACCTFROM')[0] ?? '';
    accountNumber ??= leaf(from, 'ACCTID');
    for (const trn of blocks(statement, 'STMTTRN')) {
      index++;
      const where = `Movement ${index}`;
      const bookingDate = ofxDate(leaf(trn, 'DTPOSTED'));
      // Some European banks write the amount with a decimal comma.
      const signed = leaf(trn, 'TRNAMT')?.replace(/\s/g, '').replace(',', '.') ?? null;
      const amount = decimalAmount(signed?.replace(/^[+-]/, '') ?? null);
      const own = blocks(trn, 'CURRENCY')[0] ?? blocks(trn, 'ORIGCURRENCY')[0];
      const entryCurrency = (own ? leaf(own, 'CURSYM') : null)?.toUpperCase() ?? currency;
      if (!bookingDate) {
        errors.push(`${where}: invalid DTPOSTED`);
        continue;
      }
      if (!amount || !signed || !entryCurrency) {
        errors.push(`${where}: invalid TRNAMT or no currency (CURDEF)`);
        continue;
      }
      if (Number(amount) === 0) continue;
      const message = leaf(trn, 'MEMO');
      const payee = blocks(trn, 'PAYEE')[0];
      const to = blocks(trn, 'BANKACCTTO')[0] ?? blocks(trn, 'CCACCTTO')[0];
      entries.push({
        bookingDate,
        amount,
        direction: signed.startsWith('-') ? 'debit' : 'credit',
        currency: entryCurrency,
        variableSymbol: normalizeVariableSymbol(symbolFrom(message, 'VS')),
        constantSymbol: symbolFrom(message, 'KS'),
        specificSymbol: symbolFrom(message, 'SS'),
        counterpartyAccount: canonicalBankAccount(to ? leaf(to, 'ACCTID') : null),
        counterpartyName: leaf(trn, 'NAME') ?? (payee ? leaf(payee, 'NAME') : null),
        message,
        bankReference: leaf(trn, 'FITID'),
      });
    }
  }

  if (errors.length > 0) throw new BankStatementParseError('The OFX file has invalid movements', errors);
  return { format: 'ofx', accountNumber, entries: dropSharedReferences(entries) };
}
