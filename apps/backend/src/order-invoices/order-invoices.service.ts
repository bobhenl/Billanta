import { ConflictException, ForbiddenException, Injectable, Logger, Optional } from "@nestjs/common";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "../../drizzle/schema";
import { AuditService } from "../audit/audit.service";
import { getHomeRate } from "../exports/home-rates";
import { BuyerDetailsService } from "../invoices/buyer-details.service";
import type { CreateInvoiceDto } from "../invoices/dto/create-invoice.dto";
import { computeInvoiceTotal, round2 } from "../invoices/invoice-total.util";
import { InvoicesService } from "../invoices/invoices.service";
import type { AuthenticatedUser } from "../tenancy/tenant-context.middleware";
import { tenantHomeCurrencyOf } from "../tenants/home-currency";
import type { FromOrderBody } from "./dto/from-order.dto";
import { type DraftReason, effectiveMaxAmount, orderCredential, orderIssueDecision } from "./order-issuing";
import { issuedOrderInvoicesToday } from "./order-issuing-settings.service";

type TenantDb = PostgresJsDatabase<typeof schema>;
type InvoiceRow = typeof schema.invoices.$inferSelect;

export interface OrderInvoiceResult {
  order_id: string;
  issued: boolean;
  /** Why it stayed a draft (order-issuing.ts), null when issued. */
  draft_reason: DraftReason | null;
  /** True when this order was sent before and the first invoice comes back. */
  replayed: boolean;
  invoice: InvoiceRow;
}

const DAY_MS = 86_400_000;

/**
 * "Create the invoice for this order" for platforms (POST
 * /v1/invoices/from-order). Runs in the request's RLS transaction like any
 * other API-key call; issuing, when everything allows it, goes through
 * `InvoicesService.issue` like the dashboard button, so numbering, snapshots
 * and limits are the same.
 */
@Injectable()
export class OrderInvoicesService {
  private readonly logger = new Logger(OrderInvoicesService.name);

  constructor(
    private readonly invoices: InvoicesService,
    private readonly buyerDetails: BuyerDetailsService,
    @Optional() private readonly audit?: AuditService,
  ) {}

  async createFromOrder(db: TenantDb, user: AuthenticatedUser, body: FromOrderBody): Promise<OrderInvoiceResult> {
    // Only a key or a connected app: never a dashboard session, never the AI service.
    if (!user.apiKey) throw new ForbiddenException({ error: "api_key_required" });
    const tenantId = user.tenantId;
    const credential = orderCredential(user);
    const orderId = body.order.id;

    // The order row goes in first: a retried webhook waits on its primary
    // key until this transaction ends, then gets the first invoice back.
    const [claimed] = await db
      .insert(schema.orderInvoices)
      .values({ tenantId, credential, orderId })
      .onConflictDoNothing()
      .returning({ orderId: schema.orderInvoices.orderId });
    if (!claimed) return this.replay(db, tenantId, credential, orderId);

    // One order at a time per company, so the daily cap can't be raced past.
    await db.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`order_issuing:${tenantId}`}))`);
    const [tenant] = await db
      .select({
        country: schema.tenants.country,
        defaultDueDays: schema.tenants.defaultDueDays,
        enabledAt: schema.tenants.orderIssuingEnabledAt,
        enabledBy: schema.tenants.orderIssuingEnabledBy,
        dailyLimit: schema.tenants.orderIssuingDailyLimit,
        maxAmount: schema.tenants.orderIssuingMaxAmount,
      })
      .from(schema.tenants)
      .where(eq(schema.tenants.id, tenantId))
      .limit(1);
    const home = tenantHomeCurrencyOf(tenant);

    const contactId = body.contact_id ?? (await this.contactFor(db, tenantId, body.customer!));
    const issueDate = body.issue_date ?? new Date();
    const lineItems = body.line_items.map((item) => ({
      quantity: String(item.quantity),
      unitPrice: String(item.unit_price),
      vatRate: item.vat_rate == null ? null : String(item.vat_rate),
      discountPercent: String(item.discount_percent ?? 0),
    }));
    const total = round2(computeInvoiceTotal(lineItems, { reverseCharge: body.reverse_charge }));

    const { order, customer: _customer, issue, ...fields } = body;
    const dto = {
      ...fields,
      document_type: "invoice",
      contact_id: contactId,
      order_number: fields.order_number ?? orderId.slice(0, 64),
      issue_date: issueDate,
      // Paid at checkout: due the same day. Otherwise the company's usual term.
      due_date: fields.due_date ?? (order.paid ? issueDate : new Date(issueDate.getTime() + (tenant?.defaultDueDays ?? 14) * DAY_MS)),
      amount_paid: order.paid ? total : null,
      source_ai: false,
    } as CreateInvoiceDto;

    const decision = orderIssueDecision({
      issueRequested: issue,
      scopes: user.apiKeyScopes ?? [],
      enabledAt: tenant?.enabledAt ?? null,
      issuerActive: tenant?.enabledBy ? await this.isOwnerOrAdmin(db, tenant.enabledBy) : false,
      issuedToday: issue ? await issuedOrderInvoicesToday(db) : 0,
      dailyLimit: tenant?.dailyLimit ?? 0,
      // The rate lookup only matters when issuing is on the table.
      totalHome: issue ? await this.homeAmount(total, body.currency ?? home, home, body.taxable_supply_date ?? issueDate) : 0,
      maxAmount: effectiveMaxAmount(tenant?.maxAmount, home),
    });

    let invoice: InvoiceRow;
    let draftReason: DraftReason | null = null;
    if (decision.issue) {
      invoice = await this.invoices.create(db, tenantId, dto, "api");
      const issued = await this.tryIssue(db, tenantId, invoice.id, tenant!.enabledBy!);
      if (issued) invoice = issued;
      else {
        draftReason = "issue_failed";
        [invoice] = await db.update(schema.invoices).set({ status: "pending_review", updatedAt: new Date() }).where(eq(schema.invoices.id, invoice.id)).returning();
      }
    } else {
      draftReason = decision.reason;
      invoice = await this.invoices.create(db, tenantId, dto, "api", null, { review: "order" });
    }

    const issued = draftReason === null;
    await db
      .update(schema.orderInvoices)
      .set({ invoiceId: invoice.id, issued, draftReason })
      .where(and(eq(schema.orderInvoices.credential, credential), eq(schema.orderInvoices.orderId, orderId)));
    await this.audit?.record(db, tenantId, {
      entityType: "invoice",
      entityId: invoice.id,
      entityLabel: invoice.invoiceNumber ?? null,
      action: "order_invoice",
      changes: [
        { field: "orderId", from: null, to: orderId },
        ...(user.oauthClientId ? [{ field: "oauthClientId", from: null, to: user.oauthClientId }] : []),
        ...(draftReason ? [{ field: "draftReason", from: null, to: draftReason }] : []),
      ],
    });
    return { order_id: orderId, issued, draft_reason: draftReason, replayed: false, invoice };
  }

  /** The invoice of an order this credential already sent. */
  private async replay(db: TenantDb, tenantId: string, credential: string, orderId: string): Promise<OrderInvoiceResult> {
    const [row] = await db
      .select()
      .from(schema.orderInvoices)
      .where(and(eq(schema.orderInvoices.tenantId, tenantId), eq(schema.orderInvoices.credential, credential), eq(schema.orderInvoices.orderId, orderId)))
      .limit(1);
    const [invoice] = row?.invoiceId ? await db.select().from(schema.invoices).where(eq(schema.invoices.id, row.invoiceId)).limit(1) : [];
    // Deleted in the dashboard since: the platform must not create it again on its own.
    if (!row || !invoice) throw new ConflictException({ error: "order_invoice_deleted", order_id: orderId });
    const issued = invoice.status === "issued" || invoice.status === "paid";
    return { order_id: orderId, issued, draft_reason: issued ? null : ((row.draftReason as DraftReason | null) ?? null), replayed: true, invoice };
  }

  /** Issued in a savepoint: a refusal (plan quota, missing data) leaves the draft for a person, not a 4xx. */
  private async tryIssue(db: TenantDb, tenantId: string, invoiceId: string, issuerUserId: string): Promise<InvoiceRow | null> {
    const savepoint = `order_issue_${Math.random().toString(36).slice(2, 10)}`;
    await db.execute(sql.raw(`SAVEPOINT ${savepoint}`));
    try {
      const issued = await this.invoices.issue(db, tenantId, invoiceId, issuerUserId);
      await db.execute(sql.raw(`RELEASE SAVEPOINT ${savepoint}`));
      return issued;
    } catch (error) {
      await db.execute(sql.raw(`ROLLBACK TO SAVEPOINT ${savepoint}`));
      this.logger.warn(`Order invoice ${invoiceId} stays a draft: ${error instanceof Error ? error.message : String(error)}`);
      return null;
    }
  }

  /** Match by IČO, then DIČ, then e-mail, so a returning buyer keeps one contact. */
  private async contactFor(db: TenantDb, tenantId: string, customer: NonNullable<FromOrderBody["customer"]>): Promise<string> {
    const dic = customer.dic ? customer.dic.replace(/[\s.-]/g, "").toUpperCase() : null;
    const match = await this.buyerDetails.findByIdentifier(db, customer.ico ?? null, dic);
    if (match) return match.id;
    if (customer.email && !customer.ico && !dic) {
      const [byEmail] = await db
        .select({ id: schema.contacts.id })
        .from(schema.contacts)
        .where(sql`lower(${schema.contacts.email}) = ${customer.email.toLowerCase()}`)
        .orderBy(schema.contacts.createdAt)
        .limit(1);
      if (byEmail) return byEmail.id;
    }
    const isPerson = !customer.ico && !dic;
    const id = await this.buyerDetails.insertContact(db, tenantId, {
      legalName: customer.name,
      isPerson,
      email: customer.email ?? null,
      phone: null,
      ico: customer.ico ?? null,
      dic,
      addressStreet: customer.street ?? null,
      addressCity: customer.city ?? null,
      addressPostalCode: customer.postal_code ?? null,
      addressCountry: customer.country,
    });
    await this.audit?.record(db, tenantId, { entityType: "contact", entityId: id, entityLabel: customer.name, action: "created" });
    return id;
  }

  private async isOwnerOrAdmin(db: TenantDb, userId: string): Promise<boolean> {
    const [row] = await db
      .select({ id: schema.tenantMemberships.id })
      .from(schema.tenantMemberships)
      .where(and(eq(schema.tenantMemberships.userId, userId), inArray(schema.tenantMemberships.role, ["owner", "admin"])))
      .limit(1);
    return !!row;
  }

  private async homeAmount(total: number, currency: string, home: string, day: Date): Promise<number | null> {
    const rate = await getHomeRate(home, currency, day);
    return rate === null ? null : round2(total * rate);
  }
}
