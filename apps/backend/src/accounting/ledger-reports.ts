import type { LedgerAccountKind } from "../../drizzle/schema";
import { syntheticOf } from "./chart-of-accounts";

/*
 * Obratová předvaha and hlavní kniha from per-account sums. The SQL does the
 * summing (accounting.service.ts); these functions add the synthetic
 * subtotals, the running balance and the totals, in haléře so the two sides
 * compare exactly. A balance is debit minus credit: positive is a debit
 * balance, negative a credit one.
 */

export interface AccountSums {
  code: string;
  name: string;
  kind: LedgerAccountKind;
  /** Sums before the range: from the beginning for balance sheet accounts, from 1 January of the range's year for costs and revenues. */
  openingDebit: number;
  openingCredit: number;
  debit: number;
  credit: number;
}

export interface TrialBalanceRow {
  code: string;
  name: string;
  kind: LedgerAccountKind;
  level: "synthetic" | "analytic";
  opening: number;
  debit: number;
  credit: number;
  closing: number;
}

export interface TrialBalance {
  rows: TrialBalanceRow[];
  totals: { opening: number; debit: number; credit: number; closing: number };
  /** Turnover on the debit side equals the credit side. */
  balanced: boolean;
}

const hal = (v: number) => Math.round(v * 100);
const czk = (h: number) => h / 100;

/** Costs and revenues start every year from zero until the year-end closing exists (phase 2). */
export const isResultAccount = (kind: LedgerAccountKind) => kind === "N" || kind === "V";

export function buildTrialBalance(accounts: AccountSums[]): TrialBalance {
  const byCode = new Map(accounts.map((a) => [a.code, a]));
  type Acc = { opening: number; debit: number; credit: number };
  const add = (into: Acc, a: AccountSums) => {
    into.opening += hal(a.openingDebit) - hal(a.openingCredit);
    into.debit += hal(a.debit);
    into.credit += hal(a.credit);
  };
  const synthetics = new Map<string, Acc>();
  const analytics: { a: AccountSums; acc: Acc }[] = [];
  for (const a of accounts) {
    const syn = syntheticOf(a.code);
    if (!synthetics.has(syn)) synthetics.set(syn, { opening: 0, debit: 0, credit: 0 });
    add(synthetics.get(syn)!, a);
    if (a.code !== syn) {
      const acc = { opening: 0, debit: 0, credit: 0 };
      add(acc, a);
      analytics.push({ a, acc });
    }
  }
  const moved = (acc: Acc) => acc.opening !== 0 || acc.debit !== 0 || acc.credit !== 0;
  const row = (code: string, name: string, kind: LedgerAccountKind, level: TrialBalanceRow["level"], acc: Acc): TrialBalanceRow => ({
    code,
    name,
    kind,
    level,
    opening: czk(acc.opening),
    debit: czk(acc.debit),
    credit: czk(acc.credit),
    closing: czk(acc.opening + acc.debit - acc.credit),
  });
  const rows: TrialBalanceRow[] = [];
  const total = { opening: 0, debit: 0, credit: 0 };
  for (const syn of [...synthetics.keys()].sort()) {
    const acc = synthetics.get(syn)!;
    if (!moved(acc)) continue;
    const head = byCode.get(syn);
    const anyChild = accounts.find((a) => syntheticOf(a.code) === syn);
    rows.push(row(syn, head?.name ?? anyChild!.name, head?.kind ?? anyChild!.kind, "synthetic", acc));
    for (const { a, acc: child } of analytics.filter((x) => syntheticOf(x.a.code) === syn).sort((x, y) => x.a.code.localeCompare(y.a.code))) {
      if (moved(child)) rows.push(row(a.code, a.name, a.kind, "analytic", child));
    }
    total.opening += acc.opening;
    total.debit += acc.debit;
    total.credit += acc.credit;
  }
  const closing = total.opening + total.debit - total.credit;
  return {
    rows,
    totals: { opening: czk(total.opening), debit: czk(total.debit), credit: czk(total.credit), closing: czk(closing) },
    // Openings need not sum to zero across a year boundary: last year's result
    // is only moved to 431 by the year-end closing, which is phase 2.
    balanced: total.debit === total.credit,
  };
}

export interface LedgerLine {
  entryDate: string;
  number: number;
  description: string;
  documentRef: string | null;
  side: "D" | "C";
  amount: number;
}

export interface LedgerRow extends LedgerLine {
  debit: number;
  credit: number;
  balance: number;
}

/** Hlavní kniha of one account: the opening balance, each line with its running balance, and the turnovers. */
export function buildAccountLedger(opening: number, lines: LedgerLine[]) {
  let balance = hal(opening);
  let debit = 0;
  let credit = 0;
  const rows: LedgerRow[] = lines.map((l) => {
    const h = hal(l.amount);
    if (l.side === "D") {
      debit += h;
      balance += h;
    } else {
      credit += h;
      balance -= h;
    }
    return { ...l, debit: l.side === "D" ? czk(h) : 0, credit: l.side === "C" ? czk(h) : 0, balance: czk(balance) };
  });
  return { opening: czk(hal(opening)), rows, debit: czk(debit), credit: czk(credit), closing: czk(balance) };
}
