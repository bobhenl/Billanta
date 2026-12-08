import { Injectable } from "@nestjs/common";
import { and, eq, inArray, isNotNull, isNull, notInArray, or, sql } from "drizzle-orm";
import * as schema from "../../drizzle/schema";
import { getHomeRate } from "../exports/home-rates";
import { amountsSealed } from "../vault/sealed-amounts";
import { AccountingService, type TenantDb } from "./accounting.service";
import { assertBalanced, fingerprint, reversalOf, type DraftEntry, type DraftLine, type VatStatus } from "./posting-rules";
import { collectDrafts, type InvoiceRow, type RateFn, type Skipped } from "./posting-sources";
import { planSync, sourceKey, type LiveEntry } from "./sync-plan";

export interface SyncSummary {
  posted: number;
  reversed: number;
  unchanged: number;
  skipped: Skipped[];
}

const cnbRate: RateFn = (currency, day) => getHomeRate("CZK", currency, new Date(`${day}T12:00:00Z`));

/**
 * Brings the ledger in line with the documents: posts what is new, books a
 * storno plus a new entry for what changed, a storno for what no longer
 * posts. Reads invoices, expenses and bank transactions and never writes to
 * them. Runs in the request's RLS transaction, so a failure leaves nothing
 * half-posted.
 */
@Injectable()
export class PostingService {
  constructor(private readonly accounting: AccountingService) {}

  async sync(db: TenantDb, tenantId: string, userId: string | null, rate: RateFn = cnbRate): Promise<SyncSummary> {
    // One run at a time per company: numbering and the live-entry check depend on it.
    await db.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`ledger:${tenantId}`}))`);
    const settings = await this.accounting.requireEnabled(db, tenantId);
    await this.accounting.seedChart(db, tenantId);

    const [tenant] = await db.select({ vatStatus: schema.tenants.vatStatus }).from(schema.tenants).where(eq(schema.tenants.id, tenantId));
    const sources = await this.loadSources(db, (tenant?.vatStatus ?? "non_payer") as VatStatus);
    const { drafts, skipped } = await collectDrafts(sources, rate);
    for (const d of drafts) assertBalanced(d);

    const live: LiveEntry[] = await db
      .select({
        id: schema.journalEntries.id,
        sourceType: schema.journalEntries.sourceType,
        sourceId: schema.journalEntries.sourceId,
        fingerprint: schema.journalEntries.fingerprint,
        entryDate: schema.journalEntries.entryDate,
      })
      .from(schema.journalEntries)
      .where(and(isNull(schema.journalEntries.reversesEntryId), isNull(schema.journalEntries.reversedByEntryId)));

    const hold = new Set(skipped.map(sourceKey));
    const plan = planSync(drafts, live, hold, settings.lockedThrough);

    const accounts = new Map(
      (await db.select({ id: schema.ledgerAccounts.id, code: schema.ledgerAccounts.code }).from(schema.ledgerAccounts)).map((a) => [a.code, a.id]),
    );
    const [{ max }] = await db.select({ max: sql<number>`coalesce(max(${schema.journalEntries.number}), 0)::int` }).from(schema.journalEntries);
    let number = max;

    const insert = async (draft: DraftEntry, date: string, fp: string, reverses: string | null) => {
      number += 1;
      const [entry] = await db
        .insert(schema.journalEntries)
        .values({
          tenantId,
          number,
          entryDate: date,
          period: Number(date.slice(0, 4)) * 100 + Number(date.slice(5, 7)),
          description: draft.description,
          documentRef: draft.documentRef,
          sourceType: draft.sourceType,
          sourceId: draft.sourceId,
          fingerprint: fp,
          reversesEntryId: reverses,
          createdBy: userId,
        })
        .returning({ id: schema.journalEntries.id });
      await db.insert(schema.journalLines).values(
        draft.lines.map((l, i) => {
          const accountId = accounts.get(l.account);
          if (!accountId) throw new Error(`ledger_account_missing: ${l.account}`);
          return {
            tenantId,
            entryId: entry!.id,
            accountId,
            side: l.side,
            amount: l.amount.toFixed(2),
            currency: l.currency ?? null,
            foreignAmount: l.foreignAmount != null ? l.foreignAmount.toFixed(2) : null,
            rate: l.rate != null ? String(l.rate) : null,
            sortOrder: i,
          };
        }),
      );
      return entry!.id;
    };

    if (plan.reverse.length) {
      const ids = plan.reverse.map((r) => r.entry.id);
      const heads = new Map((await db.select().from(schema.journalEntries).where(inArray(schema.journalEntries.id, ids))).map((e) => [e.id, e]));
      const lines = await db
        .select({
          entryId: schema.journalLines.entryId,
          side: schema.journalLines.side,
          amount: schema.journalLines.amount,
          currency: schema.journalLines.currency,
          foreignAmount: schema.journalLines.foreignAmount,
          rate: schema.journalLines.rate,
          code: schema.ledgerAccounts.code,
          sortOrder: schema.journalLines.sortOrder,
        })
        .from(schema.journalLines)
        .innerJoin(schema.ledgerAccounts, eq(schema.ledgerAccounts.id, schema.journalLines.accountId))
        .where(inArray(schema.journalLines.entryId, ids))
        .orderBy(schema.journalLines.sortOrder);
      for (const { entry, date } of plan.reverse) {
        const head = heads.get(entry.id)!;
        const original: DraftEntry = {
          sourceType: head.sourceType,
          sourceId: head.sourceId,
          date: head.entryDate,
          description: head.description,
          documentRef: head.documentRef,
          lines: lines
            .filter((l) => l.entryId === entry.id)
            .map((l): DraftLine => ({
              account: l.code,
              side: l.side,
              amount: Number(l.amount),
              ...(l.currency ? { currency: l.currency, foreignAmount: Number(l.foreignAmount), rate: Number(l.rate) } : {}),
            })),
        };
        const storno = reversalOf(original, date);
        const stornoId = await insert(storno, date, fingerprint({ ...storno, date }), entry.id);
        await db.update(schema.journalEntries).set({ reversedByEntryId: stornoId }).where(eq(schema.journalEntries.id, entry.id));
      }
    }
    for (const { draft, date, fingerprint: fp } of plan.post) await insert(draft, date, fp, null);

    // The balance triggers are deferred to commit, which happens after the
    // response is sent; checking now turns a bad entry into a 500 for this request.
    await db.execute(sql`SET CONSTRAINTS journal_entries_balanced, journal_lines_balanced IMMEDIATE`);

    return { posted: plan.post.length, reversed: plan.reverse.length, unchanged: drafts.length - plan.post.length, skipped };
  }

  /** Read-only: the documents that can post, with their items. */
  private async loadSources(db: TenantDb, vatStatus: VatStatus) {
    const invoiceCols = {
      id: schema.invoices.id,
      number: schema.invoices.invoiceNumber,
      documentType: schema.invoices.documentType,
      status: schema.invoices.status,
      currency: schema.invoices.currency,
      exchangeRate: schema.invoices.exchangeRate,
      issueDate: schema.invoices.issueDate,
      taxableSupplyDate: schema.invoices.taxableSupplyDate,
      reverseCharge: schema.invoices.reverseCharge,
      paymentMethod: schema.invoices.paymentMethod,
      amountPaid: schema.invoices.amountPaid,
      paidAt: schema.invoices.paidAt,
      encAmounts: schema.invoices.encAmounts,
    };
    const invoiceRows = await db
      .select(invoiceCols)
      .from(schema.invoices)
      .where(
        and(
          isNotNull(schema.invoices.invoiceNumber),
          inArray(schema.invoices.documentType, ["invoice", "credit_note"]),
          notInArray(schema.invoices.status, ["draft", "pending_review", "cancelled"]),
        ),
      );
    const payments = await db
      .select({
        id: schema.bankTransactions.id,
        transactionDate: schema.bankTransactions.transactionDate,
        amount: schema.bankTransactions.amount,
        currency: schema.bankTransactions.currency,
        variableSymbol: schema.bankTransactions.variableSymbol,
        invoiceId: schema.bankTransactions.matchedInvoiceId,
        expenseId: schema.bankTransactions.matchedExpenseId,
      })
      .from(schema.bankTransactions)
      .where(
        and(
          eq(schema.bankTransactions.status, "matched"),
          isNull(schema.bankTransactions.transferPairId),
          or(isNotNull(schema.bankTransactions.matchedInvoiceId), isNotNull(schema.bankTransactions.matchedExpenseId)),
        ),
      );
    const loaded = new Set(invoiceRows.map((r) => r.id));
    const extraIds = [...new Set(payments.map((p) => p.invoiceId).filter((id): id is string => !!id && !loaded.has(id)))];
    const extraRows = extraIds.length ? await db.select(invoiceCols).from(schema.invoices).where(inArray(schema.invoices.id, extraIds)) : [];

    const allIds = [...invoiceRows, ...extraRows].map((r) => r.id);
    const items = allIds.length
      ? await db
          .select({
            invoiceId: schema.invoiceLineItems.invoiceId,
            quantity: schema.invoiceLineItems.quantity,
            unitPrice: schema.invoiceLineItems.unitPrice,
            vatRate: schema.invoiceLineItems.vatRate,
            discountPercent: schema.invoiceLineItems.discountPercent,
          })
          .from(schema.invoiceLineItems)
          .where(inArray(schema.invoiceLineItems.invoiceId, allIds))
      : [];
    const toRow = (r: (typeof invoiceRows)[number]): InvoiceRow => ({
      ...r,
      sealed: amountsSealed(r),
      items: items.filter((i) => i.invoiceId === r.id),
    });
    const invoices = invoiceRows.map(toRow);
    const paymentTargets = new Map([...invoices, ...extraRows.map(toRow)].map((r) => [r.id, r]));

    const expenses = await db
      .select({
        id: schema.expenses.id,
        description: schema.expenses.description,
        documentNumber: schema.expenses.documentNumber,
        amount: schema.expenses.amount,
        vatRate: schema.expenses.vatRate,
        currency: schema.expenses.currency,
        exchangeRate: schema.expenses.exchangeRate,
        expenseDate: schema.expenses.expenseDate,
        category: schema.expenses.category,
        reverseCharge: schema.expenses.reverseCharge,
        needsReview: schema.expenses.needsReview,
      })
      .from(schema.expenses);

    return { vatStatus, invoices, paymentTargets, expenses, payments };
  }
}
