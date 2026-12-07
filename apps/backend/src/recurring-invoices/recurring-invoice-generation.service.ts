import { Injectable, Logger } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "../../drizzle/schema";
import { usageDay } from "../billing/usage";
import { DbService } from "../db/db.service";
import { drizzleTx } from "../db/drizzle-tx";
import { InvoicesService } from "../invoices/invoices.service";
import { NotificationsService } from "../notifications/notifications.service";
import { effectiveActions } from "../tenancy/permissions";
import { tenantDocumentLanguage } from "../tenants/home-currency";
import { runDueTemplates, type RecurringNotice, type RecurringRunResult, type RecurringRunStore } from "./recurring-run";
import { dayToDate } from "./schedule";

type TenantDb = PostgresJsDatabase<typeof schema>;

/**
 * Daily job that turns due `recurring_invoice_templates` into invoices:
 * drafts to review, or (mode "auto") issued and e-mailed invoices. The
 * rules of one run live in `recurring-run.ts`; this file gives them the
 * real tables and the transaction.
 *
 * ============================================================================
 * WHY `list_tenant_ids()` — the same cross-tenant chicken-and-egg problem
 * `TenantBillingRepository` already solves, applied to a new caller.
 * ============================================================================
 * `tenants` has `FORCE ROW LEVEL SECURITY` (drizzle/rls-policies.sql), so a
 * plain pooled `SELECT id FROM tenants` via `DbService.db` returns ZERO rows
 * against a real RLS-enabled Postgres instance — there is no
 * `app.current_tenant_id` set yet, and this job's whole job is to iterate
 * every tenant, not act within one that's already known.
 *
 * Rather than bypassing RLS wholesale, `list_tenant_ids()` is a narrow
 * `SECURITY DEFINER` function that returns ONLY the `id` column of every
 * tenant and is granted to `faktur_app` alone. Once a tenant id is in hand,
 * every query for that tenant goes through the normal `sql.begin()` +
 * `set_config('app.current_tenant_id', ...)` transaction, so RLS is fully
 * in force for the template and invoice reads and writes below.
 */
@Injectable()
export class RecurringInvoiceGenerationService {
  private readonly logger = new Logger(RecurringInvoiceGenerationService.name);

  constructor(
    private readonly dbService: DbService,
    private readonly invoices: InvoicesService,
    private readonly notifications: NotificationsService,
  ) {}

  // Morning in Prague, so "today" is the company's day and the e-mails
  // reach customers at a normal hour, not at midnight.
  @Cron("0 6 * * *", { timeZone: "Europe/Prague" })
  async run(): Promise<void> {
    const asOf = dayToDate(usageDay(new Date()));
    const tenantIds = await this.listTenantIds();

    let totalGenerated = 0;
    for (const tenantId of tenantIds) {
      try {
        totalGenerated += await this.generateForTenant(tenantId, asOf);
      } catch (err) {
        // One tenant's failure must never abort the whole run.
        this.logger.error(
          `recurring-invoice generation failed for tenant ${tenantId}: ${(err as Error).message}`,
          (err as Error).stack,
        );
      }
    }

    this.logger.log(
      `recurring-invoice generation: ${totalGenerated} invoice(s) created across ${tenantIds.length} tenant(s)`,
    );
  }

  private async listTenantIds(): Promise<string[]> {
    const rows = await this.dbService.db.execute<{ tenant_id: string }>(
      sql`SELECT * FROM list_tenant_ids() AS t(tenant_id)`,
    );
    return rows.map((r) => r.tenant_id);
  }

  /**
   * All due schedules of one tenant in one transaction. The template rows
   * are locked, so a second cron instance waits and then sees them already
   * moved on. Notifications go out only after the commit, so nobody hears
   * about an invoice that was rolled back.
   */
  async generateForTenant(tenantId: string, asOf: Date): Promise<number> {
    const notices: RecurringNotice[] = [];
    const results: RecurringRunResult[] = [];

    await this.dbService.sql.begin(async (tx) => {
      await tx`SELECT set_config('app.current_tenant_id', ${tenantId}, true), set_config('app.current_actor', 'system', true)`;
      const db = drizzleTx(tx, schema);

      const templates = await db
        .select()
        .from(schema.recurringInvoiceTemplates)
        .where(and(eq(schema.recurringInvoiceTemplates.isActive, true), isNull(schema.recurringInvoiceTemplates.deletedAt)))
        .for("update");
      const store = drizzleRunStore(db, tenantId);
      const issuer = {
        issue: (invoiceId: string, userId: string) => this.invoices.issue(db, tenantId, invoiceId, userId),
        send: (invoiceId: string, userId: string) => this.invoices.sendInvoice(db, invoiceId, tenantId, userId),
      };

      const run = await runDueTemplates(
        {
          store,
          issuer,
          onError: (template, err) =>
            this.logger.error(`recurring template ${template.id} (tenant ${tenantId}) failed: ${(err as Error).message}`, (err as Error).stack),
        },
        tenantId,
        templates,
        asOf,
      );
      results.push(...run.results);
      notices.push(...run.notices);
    });

    for (const notice of notices) this.notifications.notify(tenantId, notice.kind, notice.payload);
    return results.filter((r) => !r.duplicate).length;
  }
}

/** The run's reads and writes on the tenant's transaction (RLS in force). */
export function drizzleRunStore(db: TenantDb, tenantId: string): RecurringRunStore {
  let savepoints = 0;
  return {
    async tenant() {
      const [tenant] = await db
        .select({
          subscriptionStatus: schema.tenants.subscriptionStatus,
          defaultDueDays: schema.tenants.defaultDueDays,
          country: schema.tenants.country,
          defaultLocale: schema.tenants.defaultLocale,
        })
        .from(schema.tenants)
        .where(eq(schema.tenants.id, tenantId))
        .limit(1);
      return {
        subscriptionStatus: tenant?.subscriptionStatus ?? null,
        defaultDueDays: tenant?.defaultDueDays ?? 14,
        language: tenantDocumentLanguage(tenant),
      };
    },
    async contact(id) {
      const [contact] = await db.select().from(schema.contacts).where(eq(schema.contacts.id, id)).limit(1);
      return contact ?? null;
    },
    async issuerAllowed(userId) {
      const [member] = await db
        .select({ role: schema.tenantMemberships.role, permissions: schema.tenantMemberships.permissions })
        .from(schema.tenantMemberships)
        .where(eq(schema.tenantMemberships.userId, userId))
        .limit(1);
      if (!member) return false;
      const actions = effectiveActions(member.role, member.permissions);
      return actions["invoices.issue"] && actions["invoices.send"];
    },
    async insertInvoice(values) {
      // The unique (recurring_template_id, recurring_run_date) index turns a second run of the same date into no row.
      const [invoice] = await db.insert(schema.invoices).values(values).onConflictDoNothing().returning();
      return invoice ?? null;
    },
    async insertLineItems(items) {
      await db.insert(schema.invoiceLineItems).values(items);
    },
    async markNeedsAttention(invoiceId) {
      await db.update(schema.invoices).set({ needsAttention: true }).where(eq(schema.invoices.id, invoiceId));
    },
    async updateTemplate(id, patch) {
      await db.update(schema.recurringInvoiceTemplates).set(patch).where(eq(schema.recurringInvoiceTemplates.id, id));
    },
    async savepoint(name, fn) {
      const sp = `${name}_${++savepoints}`;
      await db.execute(sql.raw(`SAVEPOINT ${sp}`));
      try {
        const result = await fn();
        await db.execute(sql.raw(`RELEASE SAVEPOINT ${sp}`));
        return result;
      } catch (err) {
        await db.execute(sql.raw(`ROLLBACK TO SAVEPOINT ${sp}`));
        throw err;
      }
    },
  };
}
