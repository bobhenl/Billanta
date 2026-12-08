import { createHash } from "node:crypto";
import { expenseVatParts } from "../expenses/expense-vat";
import { bankAccountFor, costAccountFor, POSTING_ACCOUNTS, vatAccountFor } from "./chart-of-accounts";

/*
 * Posting rules: what each source document puts into the deník. Pure
 * functions over plain inputs, so every rule is tested without a database
 * (posting-rules.spec.ts). Amounts are summed in whole haléře to keep the
 * CZK sides exactly equal; a line carries the document's own currency and
 * rate when it is not CZK.
 *
 * Signs: a credit note has negative amounts and is posted on the same sides
 * as an invoice (červený storno), which is how Czech practice books
 * corrections. The DB allows any non-zero amount on either side.
 */

export type SourceType = "invoice" | "expense" | "bank_transaction" | "cash_payment";

export interface DraftLine {
  account: string;
  side: "D" | "C";
  /** CZK, two decimals. */
  amount: number;
  currency?: string;
  foreignAmount?: number;
  rate?: number;
}

export interface DraftEntry {
  sourceType: SourceType;
  sourceId: string;
  /** YYYY-MM-DD, the day of the účetní případ. */
  date: string;
  description: string;
  documentRef: string | null;
  lines: DraftLine[];
}

/** Whole haléře, half away from zero, so a storno (negated) rounds exactly like its original. */
const hal = (value: number) => {
  const h = Math.round(Math.abs(value) * 100 + 1e-7);
  return value < 0 ? -h : h;
};
const czk = (h: number) => h / 100;

/** Converts a document-currency amount to CZK haléře at `rate` (CZK per unit). */
const toHal = (amount: number, rate: number) => hal(amount * rate);

function line(account: string, side: "D" | "C", amountHal: number, fx?: { currency: string; foreignAmount: number; rate: number }): DraftLine {
  const l: DraftLine = { account, side, amount: czk(amountHal) };
  if (fx && fx.currency !== "CZK") {
    l.currency = fx.currency;
    l.foreignAmount = Math.round(fx.foreignAmount * 100) / 100;
    l.rate = fx.rate;
  }
  return l;
}

/** Same account and side merged into one line, zero lines dropped, first-seen order kept. */
export function mergeLines(lines: DraftLine[]): DraftLine[] {
  const merged = new Map<string, DraftLine>();
  for (const l of lines) {
    const key = `${l.side}:${l.account}`;
    const existing = merged.get(key);
    if (!existing) {
      merged.set(key, { ...l });
      continue;
    }
    existing.amount = czk(hal(existing.amount) + hal(l.amount));
    if (existing.foreignAmount != null && l.foreignAmount != null) existing.foreignAmount = Math.round((existing.foreignAmount + l.foreignAmount) * 100) / 100;
  }
  return [...merged.values()].filter((l) => hal(l.amount) !== 0);
}

/** Debit minus credit, in haléře. Zero for a balanced entry. */
export function imbalance(lines: DraftLine[]): number {
  return lines.reduce((sum, l) => sum + (l.side === "D" ? hal(l.amount) : -hal(l.amount)), 0);
}

export function assertBalanced(entry: Pick<DraftEntry, "lines" | "sourceType" | "sourceId">): void {
  const diff = imbalance(entry.lines);
  if (diff !== 0 || entry.lines.length < 2) {
    throw new Error(`journal_entry_unbalanced: ${entry.sourceType}:${entry.sourceId} off by ${czk(diff)} CZK over ${entry.lines.length} lines`);
  }
}

/**
 * What the posting says, independent of wording: the day and the lines. A
 * different fingerprint for the same source means the source changed and the
 * old entry gets a storno. Description and document reference are left out,
 * so rewording a label never re-posts a whole ledger.
 */
export function fingerprint(entry: Pick<DraftEntry, "date" | "lines">): string {
  const lines = entry.lines
    .map((l) => [l.account, l.side, hal(l.amount), l.currency ?? null, l.foreignAmount ?? null, l.rate ?? null])
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  return createHash("sha256").update(JSON.stringify([entry.date, lines])).digest("hex");
}

export type VatStatus = "payer" | "identified" | "non_payer";

export interface IssuedInvoiceInput {
  id: string;
  number: string;
  documentType: "invoice" | "credit_note";
  /** DUZP, or the issue day when there is none. */
  date: string;
  currency: string;
  /** CZK per 1 unit of `currency`; 1 for CZK. */
  rate: number;
  vatStatus: VatStatus;
  /** Per VAT rate, in the document currency (computeVatBreakdown). Reverse charge: one 0 % bucket. */
  buckets: { ratePercent: number; base: number; vat: number }[];
}

/**
 * Vydaná faktura: 311 / 602 for the base, 311 / 343 (DPH na výstupu, by
 * rate) for the VAT. A company that is not a VAT payer charges no VAT, so
 * anything on the document goes to the revenue. Reverse charge has no VAT
 * buckets at all (the customer self-assesses).
 */
export function postIssuedInvoice(inv: IssuedInvoiceInput): DraftEntry {
  const fx = (foreignAmount: number) => ({ currency: inv.currency, foreignAmount, rate: inv.rate });
  const credits: DraftLine[] = [];
  let receivableHal = 0;
  let receivableForeign = 0;
  for (const b of inv.buckets) {
    const charged = inv.vatStatus === "payer" && b.vat !== 0;
    const baseHal = toHal(charged ? b.base : b.base + b.vat, inv.rate);
    credits.push(line(POSTING_ACCOUNTS.revenueServices, "C", baseHal, fx(charged ? b.base : b.base + b.vat)));
    receivableHal += baseHal;
    if (charged) {
      const vatHal = toHal(b.vat, inv.rate);
      credits.push(line(vatAccountFor("output", b.ratePercent), "C", vatHal, fx(b.vat)));
      receivableHal += vatHal;
    }
    receivableForeign += b.base + b.vat;
  }
  const label = inv.documentType === "credit_note" ? "Opravný daňový doklad" : "Vydaná faktura";
  return {
    sourceType: "invoice",
    sourceId: inv.id,
    date: inv.date,
    description: `${label} ${inv.number}`,
    documentRef: inv.number,
    lines: mergeLines([line(POSTING_ACCOUNTS.receivables, "D", receivableHal, fx(receivableForeign)), ...credits]),
  };
}

export interface ExpenseInput {
  id: string;
  documentRef: string | null;
  description: string;
  date: string;
  currency: string;
  rate: number;
  /** As stored: gross, or the base under reverse charge. */
  amount: number;
  vatRatePercent: number;
  reverseCharge: boolean;
  category: string | null;
  vatStatus: VatStatus;
}

/**
 * Přijatá faktura / výdaj: the cost account by category against 321.
 *   - VAT payer: the base is the cost, the VAT goes to 343 (na vstupu).
 *   - Reverse charge: the supplier charged no VAT; the company self-assesses
 *     it (343 výstup) and, as a payer, claims it back (343 vstup), so the
 *     cost stays the base. An identified person pays it without the
 *     deduction, so for them the VAT is part of the cost.
 *   - Not a payer: the whole amount is the cost.
 */
export function postExpense(exp: ExpenseInput): DraftEntry {
  const fx = (foreignAmount: number) => ({ currency: exp.currency, foreignAmount, rate: exp.rate });
  const cost = costAccountFor(exp.category);
  const rate = exp.vatRatePercent;
  const lines: DraftLine[] = [];
  if (exp.reverseCharge && rate > 0 && exp.vatStatus !== "non_payer") {
    const baseHal = toHal(exp.amount, exp.rate);
    const vat = (exp.amount * rate) / 100;
    const vatHal = toHal(vat, exp.rate);
    if (exp.vatStatus === "payer") {
      lines.push(line(cost, "D", baseHal, fx(exp.amount)), line(vatAccountFor("input", rate), "D", vatHal, fx(vat)));
    } else {
      lines.push(line(cost, "D", baseHal + vatHal, fx(exp.amount + vat)));
    }
    lines.push(line(POSTING_ACCOUNTS.payables, "C", baseHal, fx(exp.amount)), line(vatAccountFor("output", rate), "C", vatHal, fx(vat)));
  } else if (exp.vatStatus === "payer" && rate > 0) {
    const { base, vat } = expenseVatParts(exp.amount, rate, false);
    const totalHal = toHal(exp.amount, exp.rate);
    const vatHal = toHal(vat, exp.rate);
    lines.push(
      line(cost, "D", totalHal - vatHal, fx(base)),
      line(vatAccountFor("input", rate), "D", vatHal, fx(vat)),
      line(POSTING_ACCOUNTS.payables, "C", totalHal, fx(exp.amount)),
    );
  } else {
    const totalHal = toHal(exp.amount, exp.rate);
    lines.push(line(cost, "D", totalHal, fx(exp.amount)), line(POSTING_ACCOUNTS.payables, "C", totalHal, fx(exp.amount)));
  }
  return {
    sourceType: "expense",
    sourceId: exp.id,
    date: exp.date,
    description: `Přijatý doklad: ${exp.description}`.slice(0, 200),
    documentRef: exp.documentRef,
    lines: mergeLines(lines),
  };
}

export interface BankPaymentInput {
  transactionId: string;
  date: string;
  /** Signed as on the statement: + money in, − money out. In the transaction's currency. */
  amount: number;
  currency: string;
  /** CZK per unit on the payment day; 1 for CZK. */
  paymentRate: number;
  variableSymbol: string | null;
  target: {
    kind: "invoice" | "proforma" | "expense";
    number: string | null;
    /** The rate the document was booked at; the difference is a kursový rozdíl. */
    bookingRate: number;
  };
}

/**
 * Bank payment matched to a document. The bank side is valued at the
 * payment day's rate, the receivable or payable it clears at the rate the
 * document was booked at, and the difference is a kursový rozdíl (563 loss,
 * 663 gain). A payment of a proforma is an advance received (324) at the
 * payment day's rate; settling it against the final invoice is phase 2.
 * The caller only passes payments in the document's own currency.
 */
export function postBankPayment(p: BankPaymentInput): DraftEntry {
  const fx = (rate: number) => ({ currency: p.currency, foreignAmount: p.amount, rate });
  const bank = bankAccountFor(p.currency);
  const bankHal = toHal(p.amount, p.paymentRate);
  const lines: DraftLine[] = [];
  let label: string;
  if (p.target.kind === "proforma") {
    lines.push(line(bank, "D", bankHal, fx(p.paymentRate)), line(POSTING_ACCOUNTS.advancesReceived, "C", bankHal, fx(p.paymentRate)));
    label = "Přijatá záloha";
  } else if (p.target.kind === "invoice") {
    const clearedHal = toHal(p.amount, p.target.bookingRate);
    lines.push(line(bank, "D", bankHal, fx(p.paymentRate)), line(POSTING_ACCOUNTS.receivables, "C", clearedHal, fx(p.target.bookingRate)));
    const diff = bankHal - clearedHal;
    if (diff > 0) lines.push(line(POSTING_ACCOUNTS.fxGain, "C", diff));
    if (diff < 0) lines.push(line(POSTING_ACCOUNTS.fxLoss, "D", -diff));
    label = "Úhrada faktury";
  } else {
    // Money out is negative on the statement; the payable it clears is positive.
    const outHal = -bankHal;
    const clearedHal = toHal(-p.amount, p.target.bookingRate);
    lines.push(
      line(POSTING_ACCOUNTS.payables, "D", clearedHal, { currency: p.currency, foreignAmount: -p.amount, rate: p.target.bookingRate }),
      line(bank, "C", outHal, { currency: p.currency, foreignAmount: -p.amount, rate: p.paymentRate }),
    );
    const diff = clearedHal - outHal;
    if (diff > 0) lines.push(line(POSTING_ACCOUNTS.fxGain, "C", diff));
    if (diff < 0) lines.push(line(POSTING_ACCOUNTS.fxLoss, "D", -diff));
    label = "Úhrada přijatého dokladu";
  }
  const ref = p.target.number ?? p.variableSymbol;
  return {
    sourceType: "bank_transaction",
    sourceId: p.transactionId,
    date: p.date,
    description: ref ? `${label} ${ref}` : label,
    documentRef: p.variableSymbol ?? p.target.number,
    lines: mergeLines(lines),
  };
}

export interface CashPaymentInput {
  invoiceId: string;
  number: string;
  date: string;
  /** CZK received. */
  amount: number;
}

/** Hotovostní úhrada vydané faktury v CZK: 211 / 311. */
export function postCashPayment(p: CashPaymentInput): DraftEntry {
  const h = hal(p.amount);
  return {
    sourceType: "cash_payment",
    sourceId: p.invoiceId,
    date: p.date,
    description: `Úhrada faktury ${p.number} v hotovosti`,
    documentRef: p.number,
    lines: mergeLines([line(POSTING_ACCOUNTS.cash, "D", h), line(POSTING_ACCOUNTS.receivables, "C", h)]),
  };
}

/** Storno of a posted entry: the same lines with the opposite sign (červený storno), on `date`. */
export function reversalOf(original: Pick<DraftEntry, "sourceType" | "sourceId" | "description" | "documentRef" | "lines">, date: string): DraftEntry {
  return {
    sourceType: original.sourceType,
    sourceId: original.sourceId,
    date,
    description: `Storno: ${original.description}`.slice(0, 220),
    documentRef: original.documentRef,
    lines: original.lines.map((l) => ({
      ...l,
      amount: czk(-hal(l.amount)),
      ...(l.foreignAmount != null ? { foreignAmount: -l.foreignAmount } : {}),
    })),
  };
}
