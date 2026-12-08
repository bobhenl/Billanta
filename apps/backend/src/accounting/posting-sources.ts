import { pragueDay } from "../bank-reconciliation/csv-values";
import { computeVatBreakdown } from "../invoices/invoice-total.util";
import {
  postBankPayment,
  postCashPayment,
  postExpense,
  postIssuedInvoice,
  type DraftEntry,
  type SourceType,
  type VatStatus,
} from "./posting-rules";

/*
 * From the rows the service read to the postings they should produce. Kept
 * apart from the service so the choices (what posts, what waits, at which
 * rate) are tested without a database (posting-sources.spec.ts).
 *
 * Rates: a document is booked at the rate stored on it, which is the rate it
 * was issued or recorded with (§ 24 ZoÚ allows the daily or a fixed rate);
 * only a document without one looks up the ČNB rate of its day. A payment is
 * valued at the ČNB rate of the payment day.
 */

export interface InvoiceRow {
  id: string;
  number: string | null;
  documentType: "invoice" | "proforma" | "credit_note" | "quote";
  status: "draft" | "pending_review" | "issued" | "paid" | "cancelled";
  currency: string;
  exchangeRate: string | null;
  issueDate: Date | null;
  taxableSupplyDate: Date | null;
  reverseCharge: boolean;
  paymentMethod: string;
  amountPaid: string;
  paidAt: Date | null;
  sealed: boolean;
  items: { quantity: string; unitPrice: string; vatRate: string | null; discountPercent?: string | null }[];
}

export interface ExpenseRow {
  id: string;
  description: string;
  documentNumber: string | null;
  amount: string;
  vatRate: string;
  currency: string;
  exchangeRate: string | null;
  expenseDate: Date;
  category: string | null;
  reverseCharge: boolean;
  needsReview: boolean;
}

export interface PaymentRow {
  id: string;
  transactionDate: Date;
  amount: string;
  currency: string;
  variableSymbol: string | null;
  invoiceId: string | null;
  expenseId: string | null;
}

export type HoldReason = "amounts_sealed" | "rate_unavailable" | "needs_review" | "currency_mismatch" | "unsupported_document" | "missing_date";

export interface Skipped {
  sourceType: SourceType;
  sourceId: string;
  documentRef: string | null;
  reason: HoldReason;
}

/** CZK per unit of `currency` on `day` (YYYY-MM-DD); null when there is no rate. */
export type RateFn = (currency: string, day: string) => Promise<number | null>;

export interface SourceSet {
  vatStatus: VatStatus;
  /** Issued invoices and credit notes that count (numbered, not drafts, not cancelled). */
  invoices: InvoiceRow[];
  /** Every document a payment points at, whatever its type or state. */
  paymentTargets: Map<string, InvoiceRow>;
  expenses: ExpenseRow[];
  /** Matched bank transactions (not transfers). */
  payments: PaymentRow[];
}

export const dayOf = (instant: Date) => pragueDay(instant).toISOString().slice(0, 10);

async function bookingRate(doc: { currency: string; exchangeRate: string | null }, day: string, rate: RateFn): Promise<number | null> {
  if (doc.currency === "CZK") return 1;
  if (doc.exchangeRate != null && Number(doc.exchangeRate) > 0) return Number(doc.exchangeRate);
  return rate(doc.currency, day);
}

const invoiceDay = (inv: InvoiceRow) => {
  const instant = inv.taxableSupplyDate ?? inv.issueDate;
  return instant ? dayOf(instant) : null;
};

export async function collectDrafts(src: SourceSet, rate: RateFn): Promise<{ drafts: DraftEntry[]; skipped: Skipped[] }> {
  const drafts: DraftEntry[] = [];
  const skipped: Skipped[] = [];
  const skip = (sourceType: SourceType, sourceId: string, documentRef: string | null, reason: HoldReason) =>
    skipped.push({ sourceType, sourceId, documentRef, reason });

  for (const inv of src.invoices) {
    if (inv.documentType !== "invoice" && inv.documentType !== "credit_note") continue;
    const date = invoiceDay(inv);
    if (!date) {
      skip("invoice", inv.id, inv.number, "missing_date");
      continue;
    }
    if (inv.sealed) {
      skip("invoice", inv.id, inv.number, "amounts_sealed");
      continue;
    }
    const r = await bookingRate(inv, date, rate);
    if (r == null) {
      skip("invoice", inv.id, inv.number, "rate_unavailable");
      continue;
    }
    const breakdown = computeVatBreakdown(inv.items, { reverseCharge: inv.reverseCharge });
    drafts.push(
      postIssuedInvoice({
        id: inv.id,
        number: inv.number ?? "",
        documentType: inv.documentType,
        date,
        currency: inv.currency,
        rate: r,
        vatStatus: src.vatStatus,
        buckets: breakdown.byRate.map((b) => ({ ratePercent: b.vatRatePercent, base: b.totalWithoutVat, vat: b.vatAmount })),
      }),
    );
  }

  for (const exp of src.expenses) {
    const date = dayOf(exp.expenseDate);
    if (exp.needsReview) {
      skip("expense", exp.id, exp.documentNumber, "needs_review");
      continue;
    }
    const r = await bookingRate(exp, date, rate);
    if (r == null) {
      skip("expense", exp.id, exp.documentNumber, "rate_unavailable");
      continue;
    }
    drafts.push(
      postExpense({
        id: exp.id,
        documentRef: exp.documentNumber,
        description: exp.description,
        date,
        currency: exp.currency,
        rate: r,
        amount: Number(exp.amount),
        vatRatePercent: Number(exp.vatRate),
        reverseCharge: exp.reverseCharge,
        category: exp.category,
        vatStatus: src.vatStatus,
      }),
    );
  }

  const expenses = new Map(src.expenses.map((e) => [e.id, e]));
  const paidByBank = new Set<string>();
  for (const p of src.payments) {
    const date = dayOf(p.transactionDate);
    const ref = p.variableSymbol;
    const target = p.invoiceId ? src.paymentTargets.get(p.invoiceId) : null;
    const expense = !target && p.expenseId ? expenses.get(p.expenseId) : null;
    if (target) paidByBank.add(target.id);
    // The matched document is gone: no posting (an earlier one gets a storno).
    if (!target && !expense) continue;
    if (expense?.needsReview) {
      // The payable is not booked yet, so neither is its payment.
      skip("bank_transaction", p.id, ref, "needs_review");
      continue;
    }
    const doc = (target ?? expense)!;
    if (doc.currency !== p.currency) {
      skip("bank_transaction", p.id, ref, "currency_mismatch");
      continue;
    }
    if (target && target.documentType === "quote") {
      skip("bank_transaction", p.id, ref, "unsupported_document");
      continue;
    }
    const paymentRate = p.currency === "CZK" ? 1 : await rate(p.currency, date);
    if (paymentRate == null) {
      skip("bank_transaction", p.id, ref, "rate_unavailable");
      continue;
    }
    let kind: "invoice" | "proforma" | "expense";
    let booked: number | null;
    if (target?.documentType === "proforma") {
      kind = "proforma";
      booked = paymentRate;
    } else if (target) {
      kind = "invoice";
      const day = invoiceDay(target);
      booked = day ? await bookingRate(target, day, rate) : null;
    } else {
      kind = "expense";
      booked = await bookingRate(expense!, dayOf(expense!.expenseDate), rate);
    }
    if (booked == null) {
      skip("bank_transaction", p.id, ref, "rate_unavailable");
      continue;
    }
    drafts.push(
      postBankPayment({
        transactionId: p.id,
        date,
        amount: Number(p.amount),
        currency: p.currency,
        paymentRate,
        variableSymbol: p.variableSymbol,
        target: { kind, number: target ? target.number : expense!.documentNumber, bookingRate: booked },
      }),
    );
  }

  // Cash: an invoice marked paid in cash, in CZK, that no bank payment settles.
  for (const inv of src.invoices) {
    if (inv.paymentMethod !== "cash" || inv.status !== "paid" || !inv.paidAt || paidByBank.has(inv.id)) continue;
    if (inv.documentType !== "invoice" && inv.documentType !== "credit_note") continue;
    if (inv.sealed) {
      skip("cash_payment", inv.id, inv.number, "amounts_sealed");
      continue;
    }
    if (inv.currency !== "CZK") {
      skip("cash_payment", inv.id, inv.number, "currency_mismatch");
      continue;
    }
    if (Number(inv.amountPaid) === 0) continue;
    drafts.push(postCashPayment({ invoiceId: inv.id, number: inv.number ?? "", date: dayOf(inv.paidAt), amount: Number(inv.amountPaid) }));
  }

  return { drafts, skipped };
}
