import { BadRequestException, Injectable, Logger, NotFoundException, Optional } from "@nestjs/common";
import { normalizeVariableSymbol } from "@faktur/cz-compliance";
import { and, asc, desc, eq, gte, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "../../drizzle/schema";
import { computeInvoiceTotal, round2 } from "../invoices/invoice-total.util";
import { ExpensesService } from "../expenses/expenses.service";
import { InvoicesService, PAYMENT_DRAFT_PLACEHOLDER } from "../invoices/invoices.service";
import { NotificationsService } from "../notifications/notifications.service";
import { compileRule, decideAfterMatch, type CompiledRule, type PaymentForRules, type RuleAction, type RuleConditions } from "./bank-rules";
import type { ParsedBankTransactionRow } from "./csv-parser";
import { splitDuplicates } from "./dedupe";
import {
  findInvoiceMatch,
  findPaidInvoiceLink,
  PAID_LINK_WINDOW_DAYS,
  type MatchCandidateInvoice,
  type MatchOutcome,
  type PaidLinkCandidate,
} from "./matching";
import { amountsSealed } from "../vault/sealed-amounts";
import { appendNoteLine, paypalPaymentNote } from "./payment-note";
import { convertHeldPayments, type BalanceConversion } from "./paypal-conversions";
import { pairTransfers } from "./transfer-pairing";
import { expenseFromPayment } from "./expense-from-payment";
import { tenantHomeCurrencyOf } from "../tenants/home-currency";

const czNumber = (n: number) => n.toLocaleString("cs-CZ", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
import { payerName } from "./payer-name";
import { parseUploadedStatement } from "./statement-upload";
import { filterUploadedRows } from "./import-filter";

type TenantDb = PostgresJsDatabase<typeof schema>;

export type BankTransactionStatusFilter = "unmatched" | "matched" | "ignored";

type InvoiceLineItemRow = typeof schema.invoiceLineItems.$inferSelect;

/** Newest first: the day, then the moment the provider sent (rows without one last), then when it was stored. */
export function bankTransactionOrder() {
  const t = schema.bankTransactions;
  return [desc(t.transactionDate), sql`${t.occurredAt} DESC NULLS LAST`, desc(t.createdAt)];
}

export type BankImportSource = "csv" | "camt053" | "gpc" | "mt940" | "ofx" | "fio" | "psd2" | "paypal" | "stripe";
type IncomingRow = ParsedBankTransactionRow & {
  externalId?: string | null;
  occurredAt?: Date | null;
  fee?: string | null;
  netAmount?: string | null;
  netCurrency?: string | null;
  payerCountry?: string | null;
};
type StoredRow = typeof schema.bankTransactions.$inferSelect;
interface MatchPools {
  issued: MatchCandidateInvoice[];
  paid: PaidLinkCandidate[];
}
export type StoredRule = Omit<typeof schema.bankRules.$inferSelect, "conditions" | "action"> & { conditions: RuleConditions; action: RuleAction };

export function paymentForRules(tx: StoredRow): PaymentForRules {
  return {
    amount: Number(tx.amount),
    currency: tx.currency,
    counterpartyName: tx.counterpartyName,
    counterpartyAccount: tx.counterpartyAccount,
    message: tx.message,
    variableSymbol: tx.variableSymbol,
  };
}

type AppliedMatch =
  | { type: "matched" | "linked"; invoiceId: string; updated: StoredRow }
  | Extract<MatchOutcome, { type: "unmatched" }>;

/** What a stored payment tells the invoice it pays: amount, fee, PayPal's or Stripe's conversion and the note line. */
function receivedFrom(tx: StoredRow) {
  const fee = tx.fee ? Number(tx.fee) : undefined;
  const net = tx.netAmount && tx.netCurrency ? { amount: Number(tx.netAmount), currency: tx.netCurrency } : null;
  const provider = tx.externalId?.startsWith("paypal:") ? ("PayPal" as const) : tx.externalId?.startsWith("stripe:") ? ("Stripe" as const) : null;
  return {
    provider: provider ?? ("Banka" as const),
    amount: Number(tx.amount),
    currency: tx.currency,
    fee,
    paidAt: tx.transactionDate,
    net,
    note: provider
      ? paypalPaymentNote(
          {
            amount: Number(tx.amount),
            currency: tx.currency,
            fee,
            netAmount: net?.amount,
            netCurrency: net?.currency,
            transactionId: tx.externalId!.slice(tx.externalId!.indexOf(":") + 1),
            // PayPal carries the number of its own invoice; it was read as the variable symbol.
            invoiceNumber: provider === "PayPal" ? tx.variableSymbol : null,
          },
          provider,
        )
      : null,
  };
}
/** A bank row's variable symbol as an invoice can carry it, or null. */
function bankVariableSymbol(raw: string | null): string | null {
  const vs = normalizeVariableSymbol(raw);
  return vs && /^\d{1,10}$/.test(vs) ? vs : null;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const startOfUtcDay = (d: Date) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());

@Injectable()
export class BankReconciliationService {
  private readonly logger = new Logger(BankReconciliationService.name);

  constructor(
    private readonly invoicesService: InvoicesService,
    private readonly expensesService: ExpensesService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  /**
   * Parses + persists every row of an uploaded statement (CSV, camt.053 or
   * GPC, see `statement-upload.ts`), then runs auto-match against issued
   * invoices for each newly-created transaction. Runs inside
   * the single per-request transaction `TenantContextMiddleware` already
   * opened (`db` here is `req.tenantDb`), so a parse/insert failure partway
   * through rolls back the whole import — never a half-imported statement.
   */
  async importStatement(db: TenantDb, tenantId: string, filename: string, file: Buffer, keywords?: string | null) {
    const parsed = parseUploadedStatement(filename, file);
    const { rows, filteredOut } = filterUploadedRows(parsed.rows, keywords);
    if (rows.length === 0 && filteredOut > 0) throw new BadRequestException("bank_statement_nothing_matches_filter");
    const result = { ...(await this.persistAndMatch(db, tenantId, filename, parsed.source, rows)), filteredOut };
    // A credit from PayPal in the statement may be a withdrawal the PayPal sync already knows.
    await this.pairPaypalTransfers(db);
    const { total, matched, unmatched, ruled, duplicates } = result.summary;
    this.notifications?.notify(tenantId, "bank_import", {
      title: `Výpis ${filename} naimportován`,
      body:
        `${total} pohybů, ${matched} spárováno automaticky, ` +
        (ruled > 0 ? `${ruled} vyřídila pravidla, ` : "") +
        `${unmatched} čeká na vás.` +
        (duplicates > 0 ? ` ${duplicates} už v Billantě byly, ty jsme přeskočili.` : ""),
      link: "/bank",
    });
    return result;
  }

  /**
   * A row synced before its source sent a description (PayPal invoice items
   * came later) gets it now. Only an empty message is filled, never replaced,
   * and a draft made from it swaps its placeholder line for the real text
   * while it still waits for review (an issued invoice is never touched).
   * Reads every incoming row: a stored one was split off as a duplicate before.
   */
  async fillLateDescriptions(db: TenantDb, incomingRows: IncomingRow[], inserted: { externalId: string | null }[]) {
    await this.applyFixedDraftLine(db, incomingRows);
    await this.fillLateTimes(db, incomingRows);
    const insertedIds = new Set(inserted.map((t) => t.externalId));
    const late = incomingRows
      .filter((r) => r.externalId && r.message && !insertedIds.has(r.externalId))
      .map((r) => ({ id: r.externalId, message: r.message!.slice(0, 500) }));
    if (late.length === 0) return;
    await db.execute(sql`
      WITH filled AS (
        UPDATE bank_transactions t SET message = v.message
        FROM jsonb_to_recordset(${JSON.stringify(late)}::jsonb) AS v(id text, message text)
        WHERE t.external_id = v.id AND t.message IS NULL
        RETURNING t.matched_invoice_id, t.message
      )
      UPDATE invoice_line_items li SET description = f.message
      FROM filled f JOIN invoices i ON i.id = f.matched_invoice_id
      WHERE li.invoice_id = i.id AND i.status = 'pending_review'
        AND li.description IN (${PAYMENT_DRAFT_PLACEHOLDER}, (SELECT btrim(tn.invoice_form_prefs->>'paymentDraftDescription') FROM tenants tn WHERE tn.id = i.tenant_id))
        AND (SELECT tn.invoice_form_prefs->>'paymentDraftDescriptionAlways' FROM tenants tn WHERE tn.id = i.tenant_id) IS DISTINCT FROM 'true'`);
  }

  /**
   * A payment stored before Billanta kept KS and SS gets them when the same
   * statement is uploaded again, and so does a draft made from it that still
   * waits for review. An issued invoice is not touched.
   */
  private async fillLateSymbols(db: TenantDb, absorbed: { id: string; row: IncomingRow }[]) {
    const late = absorbed
      .filter(({ row }) => row.constantSymbol || row.specificSymbol)
      .map(({ id, row }) => ({ id, ks: row.constantSymbol ?? null, ss: row.specificSymbol ?? null }));
    if (late.length === 0) return;
    await db.execute(sql`
      WITH filled AS (
        UPDATE bank_transactions t
        SET constant_symbol = COALESCE(t.constant_symbol, v.ks), specific_symbol = COALESCE(t.specific_symbol, v.ss)
        FROM jsonb_to_recordset(${JSON.stringify(late)}::jsonb) AS v(id uuid, ks text, ss text)
        WHERE t.id = v.id AND (t.constant_symbol IS NULL OR t.specific_symbol IS NULL)
        RETURNING t.matched_invoice_id, t.constant_symbol, t.specific_symbol
      )
      UPDATE invoices i
      SET constant_symbol = COALESCE(i.constant_symbol, f.constant_symbol), specific_symbol = COALESCE(i.specific_symbol, f.specific_symbol)
      FROM filled f
      WHERE i.id = f.matched_invoice_id AND i.status = 'pending_review' AND i.invoice_number IS NULL`);
  }

  /** A payment stored before Billanta kept the time gets it from the next sync. */
  private async fillLateTimes(db: TenantDb, incomingRows: IncomingRow[]) {
    const timed = incomingRows
      .filter((r) => r.externalId && r.occurredAt)
      .map((r) => ({ id: r.externalId, at: r.occurredAt!.toISOString() }));
    if (timed.length === 0) return;
    await db.execute(sql`
      UPDATE bank_transactions t SET occurred_at = v.at
      FROM jsonb_to_recordset(${JSON.stringify(timed)}::jsonb) AS v(id text, at timestamptz)
      WHERE t.external_id = v.id AND t.occurred_at IS NULL`);
  }

  /**
   * With "always use my line" on, a resync puts that line back on drafts that
   * still carry the payment's own text or the placeholder. A line the owner
   * typed stays, and only drafts waiting for review are touched.
   */
  private async applyFixedDraftLine(db: TenantDb, incomingRows: IncomingRow[]) {
    const ids = incomingRows.map((r) => r.externalId).filter((id): id is string => !!id);
    if (ids.length === 0) return;
    await db.execute(sql`
      UPDATE invoice_line_items li SET description = btrim(tn.invoice_form_prefs->>'paymentDraftDescription')
      FROM bank_transactions t
        JOIN invoices i ON i.id = t.matched_invoice_id
        JOIN tenants tn ON tn.id = i.tenant_id
      WHERE li.invoice_id = i.id AND i.status = 'pending_review'
        AND t.external_id IN (SELECT jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb))
        AND tn.invoice_form_prefs->>'paymentDraftDescriptionAlways' = 'true'
        AND coalesce(btrim(tn.invoice_form_prefs->>'paymentDraftDescription'), '') <> ''
        AND li.description IN (${PAYMENT_DRAFT_PLACEHOLDER}, left(coalesce(t.message, ''), 500))`);
  }

  /**
   * Shared by the statement upload and the bank API sync: drops movements
   * we already have (`dedupe.ts`: the same bank id, or the same payment
   * seen from another source), records one import, inserts the rest and
   * auto-matches them against issued invoices. With `skipEmpty` (the API
   * sync) nothing is recorded when every movement was known, so a quiet
   * hour leaves no empty import behind. The unique index on external_id
   * stays as the last guard against a concurrent sync.
   */
  async persistAndMatch(
    db: TenantDb,
    tenantId: string,
    filename: string,
    source: BankImportSource,
    incomingRows: IncomingRow[],
    options: {
      skipEmpty?: boolean;
      /** PayPal: an unmatched payment from this moment on becomes an invoice draft. */
      autoDraftFrom?: Date | null;
      /** false for a history backfill: bank rules may ignore payments but not draft from them. */
      ruleDrafts?: boolean;
    } = {},
  ) {
    const { fresh: parsedRows, duplicates, claims, absorbed } = splitDuplicates(incomingRows, await this.storedAround(db, incomingRows));
    await this.fillLateSymbols(db, absorbed);
    for (const claim of claims) {
      await db
        .update(schema.bankTransactions)
        .set({ externalId: claim.externalId })
        .where(and(eq(schema.bankTransactions.id, claim.id), isNull(schema.bankTransactions.externalId)));
    }
    if (parsedRows.length === 0 && options.skipEmpty) {
      // Nothing new, but a known row may now come with the description it lacked.
      await this.fillLateDescriptions(db, incomingRows, []);
      return { import: null, transactions: [], summary: { total: 0, matched: 0, unmatched: 0, drafted: 0, ruled: 0, duplicates } };
    }

    const [importRow] = await db
      .insert(schema.bankStatementImports)
      .values({ tenantId, filename, source })
      .returning();

    const insertedTransactions =
      parsedRows.length === 0
        ? []
        : await db
            .insert(schema.bankTransactions)
            .values(
              parsedRows.map((row) => ({
                tenantId,
                importId: importRow.id,
                transactionDate: row.transactionDate,
                occurredAt: row.occurredAt ?? null,
                amount: row.amount,
                currency: row.currency,
                // "0002026001" and "2026001" are one symbol; a non-numeric one is kept as typed.
                variableSymbol: normalizeVariableSymbol(row.variableSymbol) ?? row.variableSymbol,
                counterpartyAccount: row.counterpartyAccount,
                counterpartyName: payerName(row.counterpartyName, row.message ?? null),
                externalId: row.externalId ?? null,
                fee: row.fee ?? null,
                netAmount: row.netAmount ?? null,
                netCurrency: row.netCurrency ?? null,
                message: row.message ? row.message.slice(0, 500) : null,
                constantSymbol: row.constantSymbol ?? null,
                specificSymbol: row.specificSymbol ?? null,
                status: "unmatched" as const,
              })),
            )
            .onConflictDoNothing()
            .returning();

    await this.fillLateDescriptions(db, incomingRows, insertedTransactions);

    const pools = await this.loadPools(db, insertedTransactions);
    // Rules run on new payments only. Older unmatched ones (e.g. a payment a
    // member restored from "ignored") are left alone, or every sync would
    // ignore them again; "Použít na existující" applies a rule to those.
    const rules = insertedTransactions.length > 0 ? await this.loadCompiledRules(db) : [];

    const finalTransactions: (typeof insertedTransactions)[number][] = [];
    let matchedCount = 0;
    let drafted = 0;
    let ruled = 0;
    const payerCountries = new Map(parsedRows.map((r) => [r.externalId ?? "", r.payerCountry ?? null]));

    for (const tx of insertedTransactions) {
      const outcome = await this.applyMatch(db, tenantId, tx, pools);
      const decision = decideAfterMatch(outcome.type !== "unmatched", paymentForRules(tx), rules, {
        drafts: options.ruleDrafts !== false,
        autoDraft:
          outcome.type === "unmatched" &&
          outcome.reason === "no_candidate" &&
          Boolean(options.autoDraftFrom) &&
          // Payment days are UTC midnights: a payment on the connection's first day counts.
          tx.transactionDate.getTime() >= startOfUtcDay(options.autoDraftFrom!),
      });

      if (outcome.type !== "unmatched") {
        finalTransactions.push(outcome.updated);
        matchedCount++;
      } else if (decision.kind === "rule") {
        finalTransactions.push(await this.applyRuleAction(db, tenantId, tx, decision.rule));
        ruled++;
      } else if (decision.kind === "auto_draft") {
        const { transaction: updated } = await this.draftAndLink(db, tenantId, tx, payerCountries.get(tx.externalId ?? "") ?? null);
        finalTransactions.push(updated);
        drafted++;
      } else {
        if (outcome.reason === "ambiguous") {
          // Correctness over completeness (see matching.ts doc comment):
          // logged, not guessed — left `unmatched` for a human to resolve
          // via the manual match endpoint.
          this.logger.warn(
            `Bank transaction ${tx.id} (import ${importRow.id}, tenant ${tenantId}) has multiple ` +
              "equally-good invoice match candidates – left unmatched for manual review.",
          );
        } else if (outcome.reason === "sealed_amount") {
          this.logger.log(
            `Bank transaction ${tx.id} (tenant ${tenantId}) carries the VS of invoice ${outcome.invoiceId}, ` +
              "whose amounts are encrypted – left for manual review.",
          );
        } else if (outcome.reason === "amount_mismatch") {
          this.logger.log(
            `Bank transaction ${tx.id} (tenant ${tenantId}) carries the VS of invoice ${outcome.invoiceId} ` +
              "but not the amount due (partial payment, overpayment or other currency) – left for manual review.",
          );
        }
        finalTransactions.push(tx);
      }
    }

    return {
      import: importRow,
      transactions: finalTransactions,
      summary: {
        total: finalTransactions.length,
        matched: matchedCount,
        unmatched: finalTransactions.length - matchedCount - drafted - ruled,
        drafted,
        ruled,
        duplicates,
      },
    };
  }

  /** Stored movements on the days the incoming ones cover (RLS keeps them to this tenant). */
  private async storedAround(db: TenantDb, rows: IncomingRow[]) {
    if (rows.length === 0) return [];
    const days = rows.map((r) =>
      Date.UTC(r.transactionDate.getUTCFullYear(), r.transactionDate.getUTCMonth(), r.transactionDate.getUTCDate()),
    );
    const t = schema.bankTransactions;
    return db
      .select({
        id: t.id,
        externalId: t.externalId,
        transactionDate: t.transactionDate,
        amount: t.amount,
        currency: t.currency,
        variableSymbol: t.variableSymbol,
        counterpartyAccount: t.counterpartyAccount,
      })
      .from(t)
      .where(and(gte(t.transactionDate, new Date(Math.min(...days))), lt(t.transactionDate, new Date(Math.max(...days) + DAY_MS))));
  }

  /**
   * PayPal withdrawals and balance conversions: the company's own money
   * moving, kept for the record and for pairing but never income, so they
   * are stored as ignored and skip matching and rules.
   */
  async storeOwnMovements(db: TenantDb, tenantId: string, title: string, source: BankImportSource, rows: (IncomingRow & { externalId: string })[]) {
    if (rows.length === 0) return [];
    const [importRow] = await db.insert(schema.bankStatementImports).values({ tenantId, filename: title, source }).returning();
    return db
      .insert(schema.bankTransactions)
      .values(
        rows.map((row) => ({
          tenantId,
          importId: importRow.id,
          transactionDate: row.transactionDate,
          occurredAt: row.occurredAt ?? null,
          amount: row.amount,
          currency: row.currency,
          externalId: row.externalId,
          message: row.message ? row.message.slice(0, 500) : null,
          status: "ignored" as const,
        })),
      )
      .onConflictDoNothing()
      .returning();
  }

  /**
   * Ties each PayPal withdrawal to the bank credit it became (transfer-pairing.ts).
   * The credit is then ignored: the payments it consists of were counted on
   * PayPal already. A credit someone matched to an invoice by hand stays as it is.
   */
  async pairPaypalTransfers(db: TenantDb): Promise<number> {
    const t = schema.bankTransactions;
    const withdrawals = await db
      .select({ id: t.id, transactionDate: t.transactionDate, amount: t.amount, currency: t.currency })
      .from(t)
      .where(and(sql`${t.externalId} LIKE 'paypal:%'`, lt(t.amount, "0"), isNull(t.transferPairId)));
    if (withdrawals.length === 0) return 0;
    const credits = await db
      .select({
        id: t.id,
        transactionDate: t.transactionDate,
        amount: t.amount,
        currency: t.currency,
        counterpartyName: t.counterpartyName,
        counterpartyAccount: t.counterpartyAccount,
      })
      .from(t)
      .where(
        and(
          or(isNull(t.externalId), sql`${t.externalId} NOT LIKE 'paypal:%' AND ${t.externalId} NOT LIKE 'stripe:%'`),
          gte(t.amount, "0.01"),
          isNull(t.transferPairId),
          isNull(t.matchedInvoiceId),
          isNull(t.matchedExpenseId),
          ne(t.status, "matched"),
        ),
      );
    const pairs = pairTransfers(withdrawals, credits);
    for (const pair of pairs) {
      await db.update(t).set({ transferPairId: pair.creditId }).where(eq(t.id, pair.withdrawalId));
      await db.update(t).set({ transferPairId: pair.withdrawalId, status: "ignored" }).where(eq(t.id, pair.creditId));
    }
    return pairs.length;
  }

  /**
   * Gives PayPal payments held in a foreign currency the value PayPal's own
   * conversion gave them (paypal-conversions.ts), and their invoices what
   * really arrived in the home currency, with a line in the internal note.
   */
  async applyPaypalConversions(db: TenantDb, tenantId: string, conversions: BalanceConversion[]): Promise<number> {
    if (conversions.length === 0) return 0;
    const [tenant] = await db.select().from(schema.tenants).where(eq(schema.tenants.id, tenantId)).limit(1);
    const home = tenantHomeCurrencyOf(tenant);
    const t = schema.bankTransactions;
    const held = await db
      .select({ id: t.id, at: sql<Date>`coalesce(${t.occurredAt}, ${t.transactionDate})`.mapWith((v) => new Date(v)), amount: t.amount, currency: t.currency, fee: t.fee })
      .from(t)
      .where(and(sql`${t.externalId} LIKE 'paypal:%'`, gte(t.amount, "0.01"), ne(t.currency, home), isNull(t.netAmount), ne(t.status, "ignored")));
    const converted = convertHeldPayments(conversions, held, home);
    const invoices = new Map<string, string[]>();
    for (const c of converted) {
      const [row] = await db
        .update(t)
        .set({ netAmount: c.netAmount, netCurrency: c.netCurrency, netAt: c.convertedAt })
        .where(and(eq(t.id, c.id), isNull(t.netAmount)))
        .returning({ invoiceId: t.matchedInvoiceId, amount: t.amount, currency: t.currency, fee: t.fee });
      if (!row?.invoiceId) continue;
      const net = round2(Number(row.amount) - Math.abs(Number(row.fee ?? 0)));
      const line = `PayPal převedl ${czNumber(net)} ${row.currency} na ${czNumber(Number(c.netAmount))} ${c.netCurrency} (kurz ${c.rate.toFixed(4).replace(".", ",")}) ${c.convertedAt.toLocaleDateString("cs-CZ", { timeZone: "Europe/Prague" })}`;
      invoices.set(row.invoiceId, [...(invoices.get(row.invoiceId) ?? []), line]);
    }
    for (const [invoiceId, lines] of invoices) await this.refreshReceived(db, invoiceId, home, lines);
    return converted.length;
  }

  /**
   * A payment stored earlier that a later read gave its home value (PayPal
   * converted it after the invoice was already paid): its invoice's
   * `receivedCzk` would otherwise keep showing the estimate at the invoice rate.
   */
  async refreshReceivedOf(db: TenantDb, tenantId: string, transactionIds: string[]): Promise<number> {
    if (transactionIds.length === 0) return 0;
    const rows = await db
      .select({ invoiceId: schema.bankTransactions.matchedInvoiceId })
      .from(schema.bankTransactions)
      .where(inArray(schema.bankTransactions.id, transactionIds));
    const invoiceIds = [...new Set(rows.map((r) => r.invoiceId).filter((id): id is string => Boolean(id)))];
    if (invoiceIds.length === 0) return 0;
    const [tenant] = await db.select().from(schema.tenants).where(eq(schema.tenants.id, tenantId)).limit(1);
    const home = tenantHomeCurrencyOf(tenant);
    for (const invoiceId of invoiceIds) await this.refreshReceived(db, invoiceId, home, []);
    return invoiceIds.length;
  }

  /**
   * What reached the company in its home currency for a foreign-currency
   * invoice: the sum over its payments, once each of them has a home value.
   */
  private async refreshReceived(db: TenantDb, invoiceId: string, home: string, noteLines: string[]) {
    const [invoice] = await db
      .select({ currency: schema.invoices.currency, internalNote: schema.invoices.internalNote })
      .from(schema.invoices)
      .where(eq(schema.invoices.id, invoiceId))
      .limit(1);
    if (!invoice || invoice.currency === home) return;
    const payments = await db
      .select({ amount: schema.bankTransactions.amount, currency: schema.bankTransactions.currency, netAmount: schema.bankTransactions.netAmount, netCurrency: schema.bankTransactions.netCurrency })
      .from(schema.bankTransactions)
      .where(eq(schema.bankTransactions.matchedInvoiceId, invoiceId));
    const values = payments.map((p) => (p.netAmount && p.netCurrency === home ? Number(p.netAmount) : p.currency === home ? Number(p.amount) : null));
    const complete = values.length > 0 && values.every((v) => v !== null);
    const note = noteLines.reduce<string | null>((acc, line) => appendNoteLine(acc, line), invoice.internalNote);
    await db
      .update(schema.invoices)
      .set({
        ...(complete ? { receivedCzk: round2(values.reduce<number>((s, v) => s + (v ?? 0), 0)).toFixed(2) } : {}),
        internalNote: note,
        updatedAt: new Date(),
      })
      .where(eq(schema.invoices.id, invoiceId));
  }

  async list(db: TenantDb, status?: BankTransactionStatusFilter, invoiceId?: string) {
    // RLS on `bank_transactions` already restricts this to the current
    // tenant — no manual `WHERE tenant_id = ...` needed (same pattern as
    // ContactsService.list / InvoicesService.list).
    // The import's source and filename let /bank filter by connection (an
    // import has no connection id; the sync names it after the account).
    const order = bankTransactionOrder();
    const rows = await db
      .select({
        transaction: schema.bankTransactions,
        importSource: schema.bankStatementImports.source,
        importFilename: schema.bankStatementImports.filename,
      })
      .from(schema.bankTransactions)
      .innerJoin(schema.bankStatementImports, eq(schema.bankStatementImports.id, schema.bankTransactions.importId))
      .where(
        and(
          status ? eq(schema.bankTransactions.status, status) : undefined,
          invoiceId ? eq(schema.bankTransactions.matchedInvoiceId, invoiceId) : undefined,
        ),
      )
      .orderBy(...order);
    return rows.map((r) => ({ ...r.transaction, importSource: r.importSource, importFilename: r.importFilename }));
  }

  /** One transaction plus the statement import it came from. */
  async findOne(db: TenantDb, transactionId: string) {
    const [row] = await db
      .select({ transaction: schema.bankTransactions, import: schema.bankStatementImports })
      .from(schema.bankTransactions)
      .innerJoin(schema.bankStatementImports, eq(schema.bankStatementImports.id, schema.bankTransactions.importId))
      .where(eq(schema.bankTransactions.id, transactionId))
      .limit(1);
    if (!row) {
      throw new NotFoundException("Bank transaction not found");
    }
    return { ...row.transaction, import: row.import };
  }

  /** Undo "ignore": put an ignored transaction back into the to-review pile. */
  async restore(db: TenantDb, transactionId: string) {
    const [current] = await db
      .select({ status: schema.bankTransactions.status })
      .from(schema.bankTransactions)
      .where(eq(schema.bankTransactions.id, transactionId))
      .limit(1);
    if (!current) {
      throw new NotFoundException("Bank transaction not found");
    }
    if (current.status !== "ignored") {
      throw new BadRequestException("Only ignored transactions can be restored");
    }
    const [updated] = await db
      .update(schema.bankTransactions)
      // A restored PayPal transfer credit drops its side of the pair only: the
      // withdrawal keeps pointing at it, so the next sync does not pair it again.
      .set({ status: "unmatched", appliedRuleId: null, transferPairId: null })
      .where(eq(schema.bankTransactions.id, transactionId))
      .returning();
    return updated;
  }

  /**
   * "Spárovat znovu" and the tail of every bank sync: runs auto-match again
   * over every unmatched transaction, since an invoice issued (or imported)
   * after the payment arrived only shows up now. Issued invoices are marked
   * paid as on import; paid ones are only linked. Never drafts invoices.
   */
  async rematchUnmatched(db: TenantDb, tenantId: string) {
    const unmatched = await db.select().from(schema.bankTransactions).where(eq(schema.bankTransactions.status, "unmatched"));
    if (unmatched.length === 0) return { checked: 0, matched: 0, linked: 0 };
    const pools = await this.loadPools(db, unmatched);
    let matched = 0;
    let linked = 0;
    for (const tx of unmatched) {
      const outcome = await this.applyMatch(db, tenantId, tx, pools);
      if (outcome.type === "matched") matched++;
      else if (outcome.type === "linked") linked++;
    }
    return { checked: unmatched.length, matched, linked };
  }

  /**
   * "Vytvořit fakturu z platby": an incoming payment no invoice covers
   * becomes a pending_review draft (as the PayPal sync's auto-draft does),
   * linked to the payment. A member still reviews and issues it.
   */
  async createDraftFromPayment(db: TenantDb, tenantId: string, transactionId: string) {
    const [tx] = await db.select().from(schema.bankTransactions).where(eq(schema.bankTransactions.id, transactionId)).limit(1);
    if (!tx) throw new NotFoundException("Bank transaction not found");
    if (tx.status !== "unmatched") throw new BadRequestException("transaction_not_unmatched");
    if (!(Number(tx.amount) > 0)) throw new BadRequestException("transaction_not_incoming");
    const { transaction, invoice } = await this.draftAndLink(db, tenantId, tx, null);
    return { transaction, invoiceId: invoice.id };
  }

  /**
   * "Vytvořit výdaj z platby": an unmatched outgoing payment becomes an
   * expense linked to it, copied from the newest expense an earlier payment
   * to the same counterparty was matched to (a monthly bill), else a bare
   * draft. It waits for review either way.
   */
  async createExpenseFromPayment(db: TenantDb, tenantId: string, transactionId: string) {
    const t = schema.bankTransactions;
    const e = schema.expenses;
    const [tx] = await db.select().from(t).where(eq(t.id, transactionId)).limit(1);
    if (!tx) throw new NotFoundException("Bank transaction not found");
    if (tx.status !== "unmatched") throw new BadRequestException("transaction_not_unmatched");
    if (!(Number(tx.amount) < 0)) throw new BadRequestException("transaction_not_outgoing");
    const sameParty = tx.counterpartyName
      ? eq(t.counterpartyName, tx.counterpartyName)
      : tx.message
        ? and(isNull(t.counterpartyName), eq(t.message, tx.message))
        : null;
    const [template] = sameParty
      ? await db
          .select({
            paymentDate: t.transactionDate,
            supplierNameRaw: e.supplierNameRaw,
            supplierContactId: e.supplierContactId,
            supplierIco: e.supplierIco,
            supplierDic: e.supplierDic,
            description: e.description,
            vatRate: e.vatRate,
            category: e.category,
            expenseDate: e.expenseDate,
            reverseCharge: e.reverseCharge,
            reverseChargeCode: e.reverseChargeCode,
            note: e.note,
          })
          .from(t)
          .innerJoin(e, eq(e.id, t.matchedExpenseId))
          .where(and(sameParty, lt(t.amount, "0"), ne(t.id, tx.id)))
          .orderBy(desc(t.transactionDate))
          .limit(1)
      : [];
    const expense = await this.expensesService.create(db, tenantId, expenseFromPayment(tx, template ?? null), { needsReview: true });
    const [transaction] = await db
      .update(t)
      .set({ matchedExpenseId: expense!.id, status: "matched" })
      .where(and(eq(t.id, tx.id), eq(t.status, "unmatched")))
      .returning();
    if (!transaction) throw new BadRequestException("transaction_not_unmatched");
    return { transaction, expenseId: expense!.id, fromTemplate: Boolean(template) };
  }

  private async draftAndLink(
    db: TenantDb,
    tenantId: string,
    tx: StoredRow,
    payerCountry: string | null,
    rule: { id: string; contactId: string | null } | null = null,
  ) {
    const received = receivedFrom(tx);
    const invoice = await this.invoicesService.createPaymentDraft(db, tenantId, {
      amount: received.amount,
      currency: received.currency,
      paidAt: received.paidAt,
      payerName: tx.counterpartyName,
      // A bank row carries an IBAN here, not an e-mail.
      payerEmail: tx.counterpartyAccount?.includes("@") ? tx.counterpartyAccount : null,
      payerCountry,
      description: tx.message,
      fee: received.fee ?? null,
      net: received.net,
      note: received.note ?? paypalPaymentNote(received, "Banka"),
      contactId: rule?.contactId ?? null,
      provider: received.provider,
      // The symbol the payer sent ties the invoice to its payment. PayPal's
      // "variable symbol" is the number of its own invoice, so it stays out.
      variableSymbol: received.provider === "Banka" ? bankVariableSymbol(tx.variableSymbol) : null,
      constantSymbol: received.provider === "Banka" ? tx.constantSymbol : null,
      specificSymbol: received.provider === "Banka" ? tx.specificSymbol : null,
    });
    const [transaction] = await db
      .update(schema.bankTransactions)
      .set({ matchedInvoiceId: invoice.id, status: "matched", ...(rule && { appliedRuleId: rule.id }) })
      .where(eq(schema.bankTransactions.id, tx.id))
      .returning();
    return { transaction: transaction!, invoice };
  }

  /** Enabled rules in the order they run (RLS keeps them to this tenant). import_only rules ran before the store, in the sync. */
  async loadCompiledRules(db: TenantDb): Promise<CompiledRule<StoredRule>[]> {
    const rows = await db
      .select()
      .from(schema.bankRules)
      .where(and(eq(schema.bankRules.enabled, true), ne(schema.bankRules.action, "import_only")))
      .orderBy(asc(schema.bankRules.position), asc(schema.bankRules.createdAt));
    return (rows as StoredRule[]).map((rule) => compileRule(rule));
  }

  /**
   * Runs one rule's action on an unmatched payment and records the rule on
   * it. Drafts only: an expense flagged needs_review, or a pending_review
   * invoice that a member still issues by hand.
   */
  async applyRuleAction(db: TenantDb, tenantId: string, tx: StoredRow, rule: StoredRule): Promise<StoredRow> {
    if (rule.action === "draft_invoice") {
      return (await this.draftAndLink(db, tenantId, tx, null, { id: rule.id, contactId: rule.contactId })).transaction;
    }
    if (rule.action === "draft_expense") {
      const vs = normalizeVariableSymbol(tx.variableSymbol);
      const expense = await this.expensesService.create(
        db,
        tenantId,
        {
          supplierNameRaw: tx.counterpartyName?.slice(0, 200) || null,
          description: (tx.message || tx.counterpartyName || rule.name).slice(0, 500),
          // The payment is the gross amount; the VAT rate is unknown until a person checks the receipt.
          amount: Math.abs(Number(tx.amount)),
          vatRate: 0,
          currency: tx.currency,
          expenseDate: tx.transactionDate,
          category: rule.expenseCategory ?? null,
          variableSymbol: vs && /^\d{1,10}$/.test(vs) ? vs : null,
          paidAt: tx.transactionDate,
          note: `Z bankovní platby, pravidlo „${rule.name}“.`,
        },
        { needsReview: true },
      );
      const [updated] = await db
        .update(schema.bankTransactions)
        .set({ matchedExpenseId: expense!.id, status: "matched", appliedRuleId: rule.id })
        .where(eq(schema.bankTransactions.id, tx.id))
        .returning();
      return updated!;
    }
    const [updated] = await db
      .update(schema.bankTransactions)
      .set({ status: "ignored", appliedRuleId: rule.id })
      .where(eq(schema.bankTransactions.id, tx.id))
      .returning();
    return updated!;
  }

  /** Issued invoices to settle and paid ones to link, for a set of transactions. */
  private async loadPools(db: TenantDb, transactions: StoredRow[]): Promise<MatchPools> {
    if (transactions.length === 0) return { issued: [], paid: [] };
    const times = transactions.map((t) => t.transactionDate.getTime());
    const pad = (PAID_LINK_WINDOW_DAYS + 1) * DAY_MS;
    const [issued, paid] = await Promise.all([
      this.loadMatchCandidates(db),
      this.loadPaidLinkCandidates(db, new Date(Math.min(...times) - pad), new Date(Math.max(...times) + pad)),
    ]);
    return { issued, paid };
  }

  /**
   * One transaction against the pools. Issued invoices first (marked paid,
   * as always); only when none fits at all, an already paid invoice is
   * linked. Linking writes the bank row only: the invoice is never touched.
   * The pools are updated so a later payment in the same run can't use the
   * same invoice again.
   */
  private async applyMatch(db: TenantDb, tenantId: string, tx: StoredRow, pools: MatchPools): Promise<AppliedMatch> {
    const outcome = findInvoiceMatch(
      { variableSymbol: tx.variableSymbol, amount: Number(tx.amount), currency: tx.currency, transactionDate: tx.transactionDate },
      pools.issued,
    );
    if (outcome.type === "matched") {
      const [updated] = await db
        .update(schema.bankTransactions)
        .set({ matchedInvoiceId: outcome.invoiceId, status: "matched" })
        .where(eq(schema.bankTransactions.id, tx.id))
        .returning();
      await this.invoicesService.markPaidFromReconciliation(db, outcome.invoiceId, tenantId, receivedFrom(tx));
      pools.issued = pools.issued.filter((c) => c.id !== outcome.invoiceId);
      return { type: "matched", invoiceId: outcome.invoiceId, updated: updated! };
    }
    if (outcome.reason !== "no_candidate") return outcome;

    const link = findPaidInvoiceLink(
      {
        amount: Number(tx.amount),
        currency: tx.currency,
        transactionDate: tx.transactionDate,
        counterpartyAccount: tx.counterpartyAccount,
        counterpartyName: tx.counterpartyName,
      },
      pools.paid,
    );
    if (link.type === "unmatched") return link;
    const [updated] = await db
      .update(schema.bankTransactions)
      .set({ matchedInvoiceId: link.invoiceId, status: "matched" })
      .where(eq(schema.bankTransactions.id, tx.id))
      .returning();
    pools.paid = pools.paid.map((c) => (c.id === link.invoiceId ? { ...c, alreadyLinked: true } : c));
    return { type: "linked", invoiceId: link.invoiceId, updated: updated! };
  }

  /**
   * Paid invoices (not quotes) dated around the payments, by issue date or
   * paid_at, with their contact's e-mail and name, the total from the line
   * items and whether some bank transaction already points at them.
   */
  private async loadPaidLinkCandidates(db: TenantDb, from: Date, to: Date): Promise<PaidLinkCandidate[]> {
    const inv = schema.invoices;
    const rows = await db
      .select({
        id: inv.id,
        currency: inv.currency,
        issueDate: inv.issueDate,
        paidAt: inv.paidAt,
        reverseCharge: inv.reverseCharge,
        contactEmail: schema.contacts.email,
        contactName: schema.contacts.legalName,
      })
      .from(inv)
      .leftJoin(schema.contacts, eq(schema.contacts.id, inv.contactId))
      .where(
        and(
          eq(inv.status, "paid"),
          ne(inv.documentType, "quote"),
          or(and(gte(inv.issueDate, from), lt(inv.issueDate, to)), and(gte(inv.paidAt, from), lt(inv.paidAt, to))),
        ),
      );
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);
    const [lineItems, links] = await Promise.all([
      db.select().from(schema.invoiceLineItems).where(inArray(schema.invoiceLineItems.invoiceId, ids)),
      db
        .select({ invoiceId: schema.bankTransactions.matchedInvoiceId })
        .from(schema.bankTransactions)
        .where(inArray(schema.bankTransactions.matchedInvoiceId, ids)),
    ]);
    const linked = new Set(links.map((l) => l.invoiceId));
    const itemsByInvoice = new Map<string, InvoiceLineItemRow[]>();
    for (const item of lineItems) itemsByInvoice.set(item.invoiceId, [...(itemsByInvoice.get(item.invoiceId) ?? []), item]);
    return rows.map((r) => ({
      id: r.id,
      currency: r.currency,
      total: round2(computeInvoiceTotal(itemsByInvoice.get(r.id) ?? [], { reverseCharge: r.reverseCharge })),
      issueDate: r.issueDate,
      paidAt: r.paidAt,
      contactEmail: r.contactEmail,
      contactName: r.contactName,
      alreadyLinked: linked.has(r.id),
    }));
  }

  /** Manual override for the leftovers auto-match couldn't (or shouldn't)
   * resolve on its own. An issued invoice is marked paid, as auto-match
   * does. A paid one (e.g. imported history) is only linked and stays as it
   * is, and only while no other payment links to it. Drafts and cancelled
   * invoices are refused. */
  async manualMatch(db: TenantDb, tenantId: string, transactionId: string, invoiceId: string) {
    const [transaction] = await db
      .select()
      .from(schema.bankTransactions)
      .where(eq(schema.bankTransactions.id, transactionId))
      .limit(1);
    if (!transaction) {
      throw new NotFoundException("Bank transaction not found");
    }

    const [invoice] = await db.select().from(schema.invoices).where(eq(schema.invoices.id, invoiceId)).limit(1);
    if (!invoice) {
      throw new NotFoundException("Invoice not found");
    }
    if (invoice.status !== "issued" && invoice.status !== "paid") {
      throw new BadRequestException(
        `Invoice ${invoiceId} is not in "issued" or "paid" status (currently "${invoice.status}") – only those ` +
          "can be reconciled against a payment.",
      );
    }
    if (invoice.status === "paid") {
      const [other] = await db
        .select({ id: schema.bankTransactions.id })
        .from(schema.bankTransactions)
        .where(and(eq(schema.bankTransactions.matchedInvoiceId, invoiceId), ne(schema.bankTransactions.id, transactionId)))
        .limit(1);
      if (other) throw new BadRequestException("invoice_already_linked");
    }

    const [updated] = await db
      .update(schema.bankTransactions)
      .set({ matchedInvoiceId: invoiceId, status: "matched", appliedRuleId: null, matchedExpenseId: null })
      .where(eq(schema.bankTransactions.id, transactionId))
      .returning();

    // A paid invoice already has its payment recorded; linking must not change it.
    if (invoice.status === "issued") {
      await this.invoicesService.markPaidFromReconciliation(db, invoiceId, tenantId, receivedFrom(transaction));
    }

    return updated;
  }

  async ignore(db: TenantDb, transactionId: string) {
    const [updated] = await db
      .update(schema.bankTransactions)
      .set({ status: "ignored" })
      .where(eq(schema.bankTransactions.id, transactionId))
      .returning();
    if (!updated) {
      throw new NotFoundException("Bank transaction not found");
    }
    return updated;
  }

  /**
   * Builds the candidate list `findInvoiceMatch` scores against: every
   * `status = 'issued'` invoice for the tenant (RLS-scoped via `db`) except
   * quotes, with what is still due (total from `invoice_line_items` minus
   * `amount_paid`). One query for invoices +
   * one query for all their line items (grouped in memory), rather than an
   * N+1 per-invoice query.
   */
  private async loadMatchCandidates(db: TenantDb): Promise<MatchCandidateInvoice[]> {
    // A quote can be "issued" (sent to the customer) but is never paid.
    const issuedInvoices = await db
      .select()
      .from(schema.invoices)
      .where(and(eq(schema.invoices.status, "issued"), ne(schema.invoices.documentType, "quote")));

    if (issuedInvoices.length === 0) {
      return [];
    }

    const invoiceIds = issuedInvoices.map((invoice) => invoice.id);
    const lineItems = await db
      .select()
      .from(schema.invoiceLineItems)
      .where(inArray(schema.invoiceLineItems.invoiceId, invoiceIds));

    const lineItemsByInvoice = new Map<string, InvoiceLineItemRow[]>();
    for (const item of lineItems) {
      const list = lineItemsByInvoice.get(item.invoiceId) ?? [];
      list.push(item);
      lineItemsByInvoice.set(item.invoiceId, list);
    }

    return issuedInvoices.map((invoice) => ({
      id: invoice.id,
      variableSymbol: invoice.variableSymbol,
      currency: invoice.currency,
      dueDate: invoice.dueDate,
      amountDue: round2(
        computeInvoiceTotal(lineItemsByInvoice.get(invoice.id) ?? [], { reverseCharge: invoice.reverseCharge }) -
          Number(invoice.amountPaid),
      ),
      amountsSealed: amountsSealed(invoice),
    }));
  }
}
