import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { and, asc, eq, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { z } from "zod";
import * as schema from "../../drizzle/schema";
import { ANALYTIC_CODE, CZ_CHART, syntheticOf } from "./chart-of-accounts";
import { buildAccountLedger, buildTrialBalance, type AccountSums, type LedgerLine } from "./ledger-reports";

export type TenantDb = PostgresJsDatabase<typeof schema>;

const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().startsWith(d), "invalid_date");

export const rangeSchema = z
  .object({ from: isoDay, to: isoDay })
  .refine((r) => r.from <= r.to, { message: "invalid_range" });
export const ledgerQuerySchema = z.object({ from: isoDay, to: isoDay, account: z.string().regex(/^[0-9]{3}(\.[0-9A-Za-z]{1,12})?$/) });
export const journalQuerySchema = z.object({ from: isoDay, to: isoDay, page: z.coerce.number().int().min(1).max(10_000).default(1) });
export const lockSchema = z.object({ lockedThrough: isoDay });
export const addAccountSchema = z.object({
  code: z.string().regex(ANALYTIC_CODE, "invalid_account_code"),
  name: z.string().trim().min(1).max(120),
});
export const updateAccountSchema = z.object({ name: z.string().trim().min(1).max(120).optional(), active: z.boolean().optional() });

/**
 * Who may turn accounting on: it is not released yet, so only the companies
 * this deployment lists (ACCOUNTING_PREVIEW = comma-separated tenant ids, or
 * `all`), and only Czech companies keeping their books in CZK.
 */
export function accountingAvailable(tenant: { id: string; country: string | null; homeCurrency: string | null }, env = process.env.ACCOUNTING_PREVIEW): boolean {
  if (tenant.country !== "CZ" || tenant.homeCurrency !== "CZK") return false;
  const list = (env ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  return list.includes("all") || list.includes(tenant.id.toLowerCase());
}

const PAGE_SIZE = 200;

/** Settings (the flag and the period lock), the chart of accounts and the reports. Every query runs on the request's RLS transaction. */
@Injectable()
export class AccountingService {
  async status(db: TenantDb, tenantId: string) {
    const [tenant] = await db
      .select({ id: schema.tenants.id, country: schema.tenants.country, homeCurrency: schema.tenants.homeCurrency })
      .from(schema.tenants)
      .where(eq(schema.tenants.id, tenantId));
    const [settings] = await db.select().from(schema.ledgerSettings).where(eq(schema.ledgerSettings.tenantId, tenantId));
    const available = tenant ? accountingAvailable(tenant) : false;
    return {
      available,
      // Taking a company off ACCOUNTING_PREVIEW closes it again; the switch alone is not enough.
      enabled: available && Boolean(settings?.enabledAt),
      enabledAt: settings?.enabledAt ?? null,
      lockedThrough: settings?.lockedThrough ?? null,
    };
  }

  /** The settings row of a company with accounting on, or 404 `accounting_disabled`. */
  async requireEnabled(db: TenantDb, tenantId: string) {
    const [settings] = await db.select().from(schema.ledgerSettings).where(eq(schema.ledgerSettings.tenantId, tenantId));
    if (!settings?.enabledAt) throw new NotFoundException("accounting_disabled");
    const [tenant] = await db
      .select({ id: schema.tenants.id, country: schema.tenants.country, homeCurrency: schema.tenants.homeCurrency })
      .from(schema.tenants)
      .where(eq(schema.tenants.id, tenantId));
    if (!tenant || !accountingAvailable(tenant)) throw new NotFoundException("accounting_disabled");
    return settings;
  }

  async enable(db: TenantDb, tenantId: string, userId: string | null) {
    const status = await this.status(db, tenantId);
    if (!status.available) throw new NotFoundException("accounting_unavailable");
    await db
      .insert(schema.ledgerSettings)
      .values({ tenantId, enabledAt: new Date(), enabledBy: userId })
      .onConflictDoUpdate({ target: schema.ledgerSettings.tenantId, set: { enabledAt: new Date(), enabledBy: userId, updatedAt: new Date() } });
    await this.seedChart(db, tenantId);
    return this.status(db, tenantId);
  }

  /** Hides the pages again; the ledger itself stays as it is. */
  async disable(db: TenantDb, tenantId: string) {
    await db.update(schema.ledgerSettings).set({ enabledAt: null, updatedAt: new Date() }).where(eq(schema.ledgerSettings.tenantId, tenantId));
    return this.status(db, tenantId);
  }

  /** Adds the chart's accounts the company does not have yet (a later release may add some); never touches existing ones. */
  async seedChart(db: TenantDb, tenantId: string) {
    await db
      .insert(schema.ledgerAccounts)
      .values(CZ_CHART.map((a) => ({ tenantId, code: a.code, synthetic: syntheticOf(a.code), name: a.name, kind: a.kind, isSystem: true })))
      .onConflictDoNothing({ target: [schema.ledgerAccounts.tenantId, schema.ledgerAccounts.code] });
  }

  async lock(db: TenantDb, tenantId: string, lockedThrough: string) {
    const settings = await this.requireEnabled(db, tenantId);
    if (settings.lockedThrough && lockedThrough < settings.lockedThrough) throw new BadRequestException("period_lock_backwards");
    if (lockedThrough >= new Date().toISOString().slice(0, 10)) throw new BadRequestException("period_lock_future");
    await db.update(schema.ledgerSettings).set({ lockedThrough, updatedAt: new Date() }).where(eq(schema.ledgerSettings.tenantId, tenantId));
    return this.status(db, tenantId);
  }

  async accounts(db: TenantDb, tenantId: string) {
    await this.requireEnabled(db, tenantId);
    return db.select().from(schema.ledgerAccounts).orderBy(asc(schema.ledgerAccounts.code));
  }

  /** A company's own analytic under one of its synthetic accounts; it inherits the synthetic's kind. */
  async addAccount(db: TenantDb, tenantId: string, input: z.infer<typeof addAccountSchema>) {
    await this.requireEnabled(db, tenantId);
    const synthetic = syntheticOf(input.code);
    const [parent] = await db.select().from(schema.ledgerAccounts).where(eq(schema.ledgerAccounts.code, synthetic));
    if (!parent) throw new BadRequestException("unknown_synthetic_account");
    const [created] = await db
      .insert(schema.ledgerAccounts)
      .values({ tenantId, code: input.code, synthetic, name: input.name, kind: parent.kind, isSystem: false })
      .onConflictDoNothing({ target: [schema.ledgerAccounts.tenantId, schema.ledgerAccounts.code] })
      .returning();
    if (!created) throw new ConflictException("account_code_taken");
    return created;
  }

  /** Renames or (de)activates an account the company added. Seeded accounts keep their legal names. */
  async updateAccount(db: TenantDb, tenantId: string, id: string, input: z.infer<typeof updateAccountSchema>) {
    await this.requireEnabled(db, tenantId);
    const [account] = await db.select().from(schema.ledgerAccounts).where(eq(schema.ledgerAccounts.id, id));
    if (!account) throw new NotFoundException("account_not_found");
    if (account.isSystem) throw new BadRequestException("system_account_readonly");
    const [updated] = await db
      .update(schema.ledgerAccounts)
      .set({ ...(input.name !== undefined ? { name: input.name } : {}), ...(input.active !== undefined ? { active: input.active } : {}) })
      .where(eq(schema.ledgerAccounts.id, id))
      .returning();
    return updated;
  }

  /** Deník: entries of the range in date and number order, each with its lines, one page at a time. */
  async journal(db: TenantDb, tenantId: string, q: z.infer<typeof journalQuerySchema>) {
    await this.requireEnabled(db, tenantId);
    const where = and(sql`${schema.journalEntries.entryDate} >= ${q.from}`, sql`${schema.journalEntries.entryDate} <= ${q.to}`);
    const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(schema.journalEntries).where(where);
    const entries = await db
      .select()
      .from(schema.journalEntries)
      .where(where)
      .orderBy(asc(schema.journalEntries.entryDate), asc(schema.journalEntries.number))
      .limit(PAGE_SIZE)
      .offset((q.page - 1) * PAGE_SIZE);
    const ids = entries.map((e) => e.id);
    const lines = ids.length
      ? await db
          .select({
            entryId: schema.journalLines.entryId,
            side: schema.journalLines.side,
            amount: schema.journalLines.amount,
            currency: schema.journalLines.currency,
            foreignAmount: schema.journalLines.foreignAmount,
            rate: schema.journalLines.rate,
            sortOrder: schema.journalLines.sortOrder,
            code: schema.ledgerAccounts.code,
            name: schema.ledgerAccounts.name,
          })
          .from(schema.journalLines)
          .innerJoin(schema.ledgerAccounts, eq(schema.ledgerAccounts.id, schema.journalLines.accountId))
          .where(sql`${schema.journalLines.entryId} IN ${ids}`)
          .orderBy(asc(schema.journalLines.sortOrder))
      : [];
    return {
      page: q.page,
      pageSize: PAGE_SIZE,
      total: count,
      entries: entries.map((e) => ({
        id: e.id,
        number: e.number,
        entryDate: e.entryDate,
        description: e.description,
        documentRef: e.documentRef,
        sourceType: e.sourceType,
        sourceId: e.sourceId,
        reversesEntryId: e.reversesEntryId,
        reversedByEntryId: e.reversedByEntryId,
        lines: lines
          .filter((l) => l.entryId === e.id)
          .map((l) => ({
            account: l.code,
            accountName: l.name,
            side: l.side,
            amount: Number(l.amount),
            currency: l.currency,
            foreignAmount: l.foreignAmount != null ? Number(l.foreignAmount) : null,
            rate: l.rate != null ? Number(l.rate) : null,
          })),
      })),
    };
  }

  /** Obratová předvaha for the range. */
  async trialBalance(db: TenantDb, tenantId: string, q: z.infer<typeof rangeSchema>) {
    await this.requireEnabled(db, tenantId);
    const yearStart = `${q.from.slice(0, 4)}-01-01`;
    // Costs and revenues open from 1 January of the range's year; balance sheet accounts from the beginning.
    const openingFilter = sql`e.entry_date < ${q.from} AND (a.kind NOT IN ('N', 'V') OR e.entry_date >= ${yearStart})`;
    const rows = await db.execute<{ code: string; name: string; kind: schema.LedgerAccountKind; od: string; oc: string; d: string; c: string }>(sql`
      SELECT a.code, a.name, a.kind,
        coalesce(sum(l.amount) FILTER (WHERE l.side = 'D' AND ${openingFilter}), 0) AS od,
        coalesce(sum(l.amount) FILTER (WHERE l.side = 'C' AND ${openingFilter}), 0) AS oc,
        coalesce(sum(l.amount) FILTER (WHERE l.side = 'D' AND e.entry_date >= ${q.from}), 0) AS d,
        coalesce(sum(l.amount) FILTER (WHERE l.side = 'C' AND e.entry_date >= ${q.from}), 0) AS c
      FROM ledger_accounts a
      LEFT JOIN journal_lines l ON l.account_id = a.id
      LEFT JOIN journal_entries e ON e.id = l.entry_id AND e.entry_date <= ${q.to}
      GROUP BY a.id, a.code, a.name, a.kind
      ORDER BY a.code
    `);
    const sums: AccountSums[] = [...rows].map((r) => ({
      code: r.code,
      name: r.name,
      kind: r.kind,
      openingDebit: Number(r.od),
      openingCredit: Number(r.oc),
      debit: Number(r.d),
      credit: Number(r.c),
    }));
    return { from: q.from, to: q.to, ...buildTrialBalance(sums) };
  }

  /** Hlavní kniha of one account (a synthetic one takes in its analytics) for the range. */
  async generalLedger(db: TenantDb, tenantId: string, q: z.infer<typeof ledgerQuerySchema>) {
    await this.requireEnabled(db, tenantId);
    const matching = await db
      .select()
      .from(schema.ledgerAccounts)
      .where(q.account.includes(".") ? eq(schema.ledgerAccounts.code, q.account) : eq(schema.ledgerAccounts.synthetic, q.account));
    if (!matching.length) throw new NotFoundException("account_not_found");
    const head = matching.find((a) => a.code === q.account) ?? matching[0]!;
    const ids = matching.map((a) => a.id);
    const result = head.kind === "N" || head.kind === "V";
    const yearStart = `${q.from.slice(0, 4)}-01-01`;
    const [opening] = await db.execute<{ balance: string }>(sql`
      SELECT coalesce(sum(CASE WHEN l.side = 'D' THEN l.amount ELSE -l.amount END), 0) AS balance
      FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id
      WHERE l.account_id IN ${ids} AND e.entry_date < ${q.from} ${result ? sql`AND e.entry_date >= ${yearStart}` : sql``}
    `);
    const lines = await db.execute<{ entry_date: string; number: number; description: string; document_ref: string | null; side: "D" | "C"; amount: string; code: string }>(sql`
      SELECT e.entry_date::text AS entry_date, e.number, e.description, e.document_ref, l.side, l.amount, a.code
      FROM journal_lines l
      JOIN journal_entries e ON e.id = l.entry_id
      JOIN ledger_accounts a ON a.id = l.account_id
      WHERE l.account_id IN ${ids} AND e.entry_date >= ${q.from} AND e.entry_date <= ${q.to}
      ORDER BY e.entry_date, e.number, l.sort_order
    `);
    const ledger = buildAccountLedger(
      Number(opening?.balance ?? 0),
      [...lines].map(
        (l): LedgerLine & { account: string } => ({
          entryDate: l.entry_date,
          number: Number(l.number),
          description: l.description,
          documentRef: l.document_ref,
          side: l.side,
          amount: Number(l.amount),
          account: l.code,
        }),
      ),
    );
    return { from: q.from, to: q.to, account: { code: q.account, name: head.code === q.account ? head.name : (CZ_CHART.find((c) => c.code === q.account)?.name ?? head.name), kind: head.kind }, ...ledger };
  }
}
