import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { and, asc, desc, eq, isNull } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "../../drizzle/schema";
import { usageDay } from "../billing/usage";
import { assertSubscriptionActive } from "../billing/require-active-subscription.guard";
import { computeInvoiceTotal } from "../invoices/invoice-total.util";
import { assertMayDo, type Actor } from "../tenancy/permissions";
import { tenantHomeCurrency } from "../tenants/home-currency";
import { assertSealingAllowed, isSealed } from "../vault/sealed";
import { assertAmountsWrite } from "../vault/sealed-amounts";
import type { CreateRecurringInvoiceDto } from "./dto/create-recurring-invoice.dto";
import type { UpdateRecurringInvoiceDto } from "./dto/update-recurring-invoice.dto";
import { dayToDate, firstRunOnOrAfter, isScheduleEnded, scheduleStatus, startOfUtcDay } from "./schedule";
import { lineItemsFromSnapshot, type LineItemSnapshot } from "./snapshot-items";

type TenantDb = PostgresJsDatabase<typeof schema>;
type Template = typeof schema.recurringInvoiceTemplates.$inferSelect;
export type RecurringActor = Actor & { id: string };

function snapshotOf(items: CreateRecurringInvoiceDto["lineItems"]): LineItemSnapshot[] {
  return items.map((item) => ({
    description: item.description,
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    vatRate: item.vatRate ?? null,
    unit: item.unit?.trim() || null,
    discountPercent: item.discountPercent ?? null,
    encAmounts: item.encAmounts ?? null,
  }));
}

/** The server can read and print every run: nothing encrypted in the items or totals. */
export function snapshotSealed(items: LineItemSnapshot[], encAmounts: string | null | undefined): boolean {
  return isSealed(encAmounts) || items.some((i) => isSealed(i.description) || isSealed(i.encAmounts));
}

/** One run's total with VAT, or null when the amounts are encrypted (only a member's browser can sum them). */
export function snapshotTotal(items: LineItemSnapshot[], encAmounts: string | null | undefined): string | null {
  if (isSealed(encAmounts) || items.some((i) => isSealed(i.encAmounts))) return null;
  return computeInvoiceTotal(lineItemsFromSnapshot(items, "", "")).toFixed(2);
}

/** The company's "today": Prague day, as the UTC midnight the date columns use. */
const today = () => dayToDate(usageDay(new Date()));

@Injectable()
export class RecurringInvoicesService {
  /** Not deleted, soonest run first, with the customer and the computed status. */
  async list(db: TenantDb) {
    // RLS on `recurring_invoice_templates` already restricts this to the
    // current tenant — no manual `WHERE tenant_id = ...` needed.
    const rows = await db
      .select({ template: schema.recurringInvoiceTemplates, contactName: schema.contacts.legalName, contactEmail: schema.contacts.email })
      .from(schema.recurringInvoiceTemplates)
      .leftJoin(schema.contacts, eq(schema.contacts.id, schema.recurringInvoiceTemplates.contactId))
      .where(isNull(schema.recurringInvoiceTemplates.deletedAt))
      .orderBy(asc(schema.recurringInvoiceTemplates.nextRunDate));
    return rows.map((r) => view(r.template, r.contactName, r.contactEmail));
  }

  async findOne(db: TenantDb, id: string) {
    const [row] = await db
      .select({ template: schema.recurringInvoiceTemplates, contactName: schema.contacts.legalName, contactEmail: schema.contacts.email })
      .from(schema.recurringInvoiceTemplates)
      .leftJoin(schema.contacts, eq(schema.contacts.id, schema.recurringInvoiceTemplates.contactId))
      .where(and(eq(schema.recurringInvoiceTemplates.id, id), isNull(schema.recurringInvoiceTemplates.deletedAt)))
      .limit(1);
    if (!row) throw new NotFoundException("recurring_not_found");
    return view(row.template, row.contactName, row.contactEmail);
  }

  /** The invoices this schedule made, newest run first. */
  async history(db: TenantDb, id: string) {
    await this.requireTemplate(db, id);
    return db
      .select({
        id: schema.invoices.id,
        invoiceNumber: schema.invoices.invoiceNumber,
        status: schema.invoices.status,
        runDate: schema.invoices.recurringRunDate,
        issueDate: schema.invoices.issueDate,
        dueDate: schema.invoices.dueDate,
        sentAt: schema.invoices.sentAt,
        needsAttention: schema.invoices.needsAttention,
        currency: schema.invoices.currency,
      })
      .from(schema.invoices)
      .where(eq(schema.invoices.recurringTemplateId, id))
      .orderBy(desc(schema.invoices.recurringRunDate))
      .limit(120);
  }

  async create(db: TenantDb, tenantId: string, actor: RecurringActor, dto: CreateRecurringInvoiceDto) {
    // Encrypted descriptions are copied into every draft as they are; storing new ones needs the plan.
    await assertSealingAllowed(db, tenantId, dto.lineItems.map((i) => i.description));
    await assertAmountsWrite(db, tenantId, { encAmounts: dto.encAmounts, items: dto.lineItems }, null);
    await this.requireContact(db, dto.contactId);
    const lineItemsSnapshot = snapshotOf(dto.lineItems);

    const start = startOfUtcDay(dto.startDate ?? dto.nextRunDate ?? today());
    if (start < today()) throw new BadRequestException("start_in_past");
    const endDate = dto.endDate ? startOfUtcDay(dto.endDate) : null;
    if (endDate && endDate < start) throw new BadRequestException("end_before_start");
    const mode = dto.mode ?? "draft";
    if (mode === "auto") await this.assertAutoAllowed(db, tenantId, actor, lineItemsSnapshot, dto.encAmounts);

    const [template] = await db
      .insert(schema.recurringInvoiceTemplates)
      .values({
        tenantId,
        contactId: dto.contactId,
        frequency: dto.frequency,
        intervalCount: dto.intervalCount,
        startDate: start,
        nextRunDate: start,
        endDate,
        maxRuns: dto.maxRuns ?? null,
        dueInDays: dto.dueInDays ?? null,
        mode,
        autoIssueUserId: mode === "auto" ? actor.id : null,
        currency: dto.currency ?? (await tenantHomeCurrency(db, tenantId)),
        lineItemsSnapshot,
        encAmounts: dto.encAmounts ?? null,
      })
      .returning();

    return this.findOne(db, template.id);
  }

  async update(db: TenantDb, tenantId: string, actor: RecurringActor, id: string, dto: UpdateRecurringInvoiceDto) {
    const stored = await this.requireTemplate(db, id);
    const storedItems = (stored.lineItemsSnapshot ?? []) as LineItemSnapshot[];
    if (dto.lineItems) {
      // Keeping envelopes the template already had is fine after a downgrade, adding new ones is not.
      await assertSealingAllowed(db, tenantId, dto.lineItems.map((i) => i.description), async () => storedItems.map((i) => i.description));
    }
    const items = dto.lineItems ? snapshotOf(dto.lineItems) : storedItems;
    const encAmounts = dto.encAmounts !== undefined ? (dto.encAmounts ?? null) : stored.encAmounts;
    if (dto.lineItems || dto.encAmounts !== undefined) {
      // Items and totals are sealed together, so a change of either is checked as one write.
      await assertAmountsWrite(db, tenantId, { encAmounts, items }, stored);
    }
    if (dto.contactId !== undefined) await this.requireContact(db, dto.contactId);

    const patch: Partial<typeof schema.recurringInvoiceTemplates.$inferInsert> = { updatedAt: new Date() };
    const newStart = dto.startDate ?? dto.nextRunDate;
    let start = stored.startDate;
    if (newStart !== undefined && startOfUtcDay(newStart).getTime() !== startOfUtcDay(stored.startDate).getTime()) {
      start = startOfUtcDay(newStart);
      if (start < today()) throw new BadRequestException("start_in_past");
      patch.startDate = start;
      patch.nextRunDate = start;
    }
    const endDate = dto.endDate !== undefined ? (dto.endDate ? startOfUtcDay(dto.endDate) : null) : stored.endDate;
    if (endDate && endDate < startOfUtcDay(start)) throw new BadRequestException("end_before_start");

    // Whoever saves an automatic schedule answers for what it sends next:
    // they need the issue and send rights now, and the runs use theirs.
    const mode = dto.mode ?? stored.mode;
    if (mode === "auto") {
      await this.assertAutoAllowed(db, tenantId, actor, items, encAmounts);
      patch.autoIssueUserId = actor.id;
    } else {
      patch.autoIssueUserId = null;
    }
    patch.mode = mode;

    if (dto.contactId !== undefined) patch.contactId = dto.contactId;
    if (dto.frequency !== undefined) patch.frequency = dto.frequency;
    if (dto.intervalCount !== undefined) patch.intervalCount = dto.intervalCount;
    if (dto.endDate !== undefined) patch.endDate = endDate;
    if (dto.maxRuns !== undefined) patch.maxRuns = dto.maxRuns ?? null;
    if (dto.dueInDays !== undefined) patch.dueInDays = dto.dueInDays ?? null;
    if (dto.currency !== undefined) patch.currency = dto.currency;
    if (dto.lineItems !== undefined) patch.lineItemsSnapshot = items;
    if (dto.encAmounts !== undefined) patch.encAmounts = encAmounts;

    await db.update(schema.recurringInvoiceTemplates).set(patch).where(eq(schema.recurringInvoiceTemplates.id, id));
    return this.findOne(db, id);
  }

  /** Stops the runs; nothing generated so far changes. */
  async pause(db: TenantDb, id: string) {
    await this.requireTemplate(db, id);
    await db
      .update(schema.recurringInvoiceTemplates)
      .set({ isActive: false, updatedAt: new Date() })
      .where(eq(schema.recurringInvoiceTemplates.id, id));
    return this.findOne(db, id);
  }

  /**
   * Runs again from the next date on or after today: the periods missed
   * while paused are not made up, so nobody gets a pile of invoices at once.
   */
  async resume(db: TenantDb, tenantId: string, actor: RecurringActor, id: string) {
    const stored = await this.requireTemplate(db, id);
    const { date } = firstRunOnOrAfter(stored.nextRunDate, today(), stored.frequency, stored.intervalCount, stored.startDate.getUTCDate());
    if (isScheduleEnded({ ...stored, nextRunDate: date })) throw new BadRequestException("schedule_ended");
    const patch: Partial<typeof schema.recurringInvoiceTemplates.$inferInsert> = { isActive: true, nextRunDate: date, updatedAt: new Date() };
    if (stored.mode === "auto") {
      await this.assertAutoAllowed(db, tenantId, actor, (stored.lineItemsSnapshot ?? []) as LineItemSnapshot[], stored.encAmounts);
      patch.autoIssueUserId = actor.id;
    }
    await db.update(schema.recurringInvoiceTemplates).set(patch).where(eq(schema.recurringInvoiceTemplates.id, id));
    return this.findOne(db, id);
  }

  /**
   * Soft delete: the schedule disappears from the list and never runs
   * again. The invoices it made stay as they are (they are accounting
   * records) and keep pointing at it.
   */
  async remove(db: TenantDb, id: string) {
    await this.requireTemplate(db, id);
    await db
      .update(schema.recurringInvoiceTemplates)
      .set({ isActive: false, deletedAt: new Date(), updatedAt: new Date() })
      .where(eq(schema.recurringInvoiceTemplates.id, id));
    return { id, deleted: true };
  }

  private async requireTemplate(db: TenantDb, id: string): Promise<Template> {
    const [template] = await db
      .select()
      .from(schema.recurringInvoiceTemplates)
      .where(and(eq(schema.recurringInvoiceTemplates.id, id), isNull(schema.recurringInvoiceTemplates.deletedAt)))
      .limit(1);
    if (!template) throw new NotFoundException("recurring_not_found");
    return template;
  }

  private async requireContact(db: TenantDb, id: string) {
    const [contact] = await db.select({ id: schema.contacts.id }).from(schema.contacts).where(eq(schema.contacts.id, id)).limit(1);
    if (!contact) throw new BadRequestException("contact_not_found");
  }

  /**
   * "Issue and e-mail automatically" is the Issue and Send buttons on a
   * timer, so it needs what they need: both rights, an active subscription
   * (`RequireActiveSubscription`), and a document the server can print.
   */
  private async assertAutoAllowed(db: TenantDb, tenantId: string, actor: RecurringActor, items: LineItemSnapshot[], encAmounts: string | null | undefined) {
    assertMayDo(actor, "invoices.issue");
    assertMayDo(actor, "invoices.send");
    if (snapshotSealed(items, encAmounts)) throw new BadRequestException("recurring_auto_sealed");
    try {
      await assertSubscriptionActive(db, tenantId);
    } catch {
      throw new ForbiddenException("subscription_inactive");
    }
  }
}

function view(template: Template, contactName: string | null, contactEmail: string | null) {
  const items = (template.lineItemsSnapshot ?? []) as LineItemSnapshot[];
  return {
    ...template,
    status: scheduleStatus(template),
    contactName,
    contactHasEmail: Boolean(contactEmail?.trim()),
    total: snapshotTotal(items, template.encAmounts),
  };
}
