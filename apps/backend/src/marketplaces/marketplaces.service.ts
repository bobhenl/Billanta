import { randomBytes } from "node:crypto";
import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { and, count, desc, eq, gte, inArray, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "../../drizzle/schema";
import { decryptSecret, encryptSecret } from "../backup-destinations/encryption.util";
import { DbService } from "../db/db.service";
import { drizzleTx } from "../db/drizzle-tx";
import { BuyerDetailsService } from "../invoices/buyer-details.service";
import { InvoicesService } from "../invoices/invoices.service";
import { pragueDayStart } from "../public-profiles/profile-orders.util";
import { tenantCountry } from "../tenants/home-currency";
import { allegroAuthorizeUrl, allegroExchangeCode, allegroLogin, AllegroAdapter } from "./adapters/allegro.adapter";
import { EMAG_REGIONS, EmagAdapter } from "./adapters/emag.adapter";
import { KauflandAdapter } from "./adapters/kaufland.adapter";
import { allegroApp, connectionAvailable, emagEgressIp, MARKETPLACE_NAMES, marketplaceAvailability, publicPdfUrl } from "./marketplace-config";
import { decideAutoIssue, marketplaceInternalNote, planInvoice, type Seller } from "./marketplace-mapping";
import { MarketplaceApiError, type AdapterContext, type FetchedOrder, type MarketplaceAdapter, type MarketplaceId, type MarketplaceOrder } from "./marketplace.types";

type TenantDb = PostgresJsDatabase<typeof schema>;
type Connection = typeof schema.marketplaceConnections.$inferSelect;

const KAUFLAND_STOREFRONTS = ["de", "cz", "sk", "pl", "at", "fr", "it", "es", "nl"];
/** One sync reads at most this many pages of new orders; the next one carries on. */
const MAX_ROUNDS = 5;

function encryptionKey(): string | undefined {
  return process.env.AI_KEY_ENCRYPTION_KEY ?? process.env.BACKUP_CONFIG_ENCRYPTION_KEY;
}

export interface SyncSummary {
  drafted: number;
  issued: number;
  skipped: number;
  failed: number;
  uploaded: number;
}

/** API shape: never the credentials or the OAuth state. */
export function toPublic(c: Connection) {
  return {
    id: c.id,
    marketplace: c.marketplace,
    label: c.label,
    sandbox: c.sandbox,
    region: c.region,
    status: c.status,
    externalAccountId: c.externalAccountId,
    enabled: c.enabled,
    autoIssue: c.autoIssue,
    autoIssueDailyCap: c.autoIssueDailyCap,
    ossEnabled: c.ossEnabled,
    lastSyncedAt: c.lastSyncedAt,
    lastError: c.lastError,
    createdAt: c.createdAt,
  };
}

/**
 * Marketplace connections and the sync that turns their paid orders into
 * invoices. Everything runs inside the caller's RLS transaction (the request
 * or MarketplaceSyncCron's per-tenant one). An order is claimed by inserting
 * its marketplace_orders row first; the unique key makes a second sync of the
 * same order a no-op. Issuing goes through InvoicesService.issue, the same
 * numbering and checks as the Issue button, and only when the owner turned
 * auto-issue on and the order needs no review.
 */
@Injectable()
export class MarketplacesService {
  private readonly logger = new Logger(MarketplacesService.name);
  readonly adapters: Record<MarketplaceId, MarketplaceAdapter> = {
    allegro: new AllegroAdapter(),
    kaufland: new KauflandAdapter(),
    emag: new EmagAdapter(),
  };
  /** Swapped for a recorded fake in tests; never a real marketplace there. */
  fetchFn: typeof fetch = (...args) => fetch(...args);
  now: () => Date = () => new Date();

  constructor(
    private readonly dbService: DbService,
    private readonly invoices: InvoicesService,
    private readonly buyerDetails: BuyerDetailsService,
  ) {}

  // ---------------------------------------------------------------- connections

  async overview(db: TenantDb) {
    const rows = await db.select().from(schema.marketplaceConnections).orderBy(schema.marketplaceConnections.createdAt);
    return { available: marketplaceAvailability(), emagEgressIp: emagEgressIp(), connections: rows.map(toPublic) };
  }

  async recentOrders(db: TenantDb, connectionId: string) {
    await this.requireConnection(db, connectionId);
    const rows = await db
      .select({
        id: schema.marketplaceOrders.id,
        externalOrderId: schema.marketplaceOrders.externalOrderId,
        invoiceId: schema.marketplaceOrders.invoiceId,
        invoiceNumber: schema.invoices.invoiceNumber,
        invoiceStatus: schema.invoices.status,
        outcome: schema.marketplaceOrders.outcome,
        reviewReasons: schema.marketplaceOrders.reviewReasons,
        autoIssueNote: schema.marketplaceOrders.autoIssueNote,
        uploadStatus: schema.marketplaceOrders.uploadStatus,
        uploadError: schema.marketplaceOrders.uploadError,
        orderTotal: schema.marketplaceOrders.orderTotal,
        currency: schema.marketplaceOrders.currency,
        createdAt: schema.marketplaceOrders.createdAt,
      })
      .from(schema.marketplaceOrders)
      .leftJoin(schema.invoices, eq(schema.invoices.id, schema.marketplaceOrders.invoiceId))
      .where(eq(schema.marketplaceOrders.connectionId, connectionId))
      .orderBy(desc(schema.marketplaceOrders.createdAt))
      .limit(50);
    return rows;
  }

  /** The order an invoice was made from, for the invoice detail. Null for any other invoice. */
  async forInvoice(db: TenantDb, invoiceId: string) {
    const [row] = await db
      .select({
        marketplace: schema.marketplaceOrders.marketplace,
        externalOrderId: schema.marketplaceOrders.externalOrderId,
        reviewReasons: schema.marketplaceOrders.reviewReasons,
        autoIssueNote: schema.marketplaceOrders.autoIssueNote,
        uploadStatus: schema.marketplaceOrders.uploadStatus,
        uploadError: schema.marketplaceOrders.uploadError,
        uploadedAt: schema.marketplaceOrders.uploadedAt,
      })
      .from(schema.marketplaceOrders)
      .where(eq(schema.marketplaceOrders.invoiceId, invoiceId))
      .limit(1);
    return row ?? null;
  }

  async startAllegro(db: TenantDb, tenantId: string, input: { sandbox: boolean; label: string | null }) {
    if (!allegroApp(input.sandbox)) throw new ServiceUnavailableException({ error: "marketplace_not_configured" });
    this.requireKey();
    const authState = randomBytes(24).toString("hex");
    await db.insert(schema.marketplaceConnections).values({ tenantId, marketplace: "allegro", sandbox: input.sandbox, label: input.label, status: "pending", authState });
    return { url: allegroAuthorizeUrl(input.sandbox, authState) };
  }

  /**
   * Allegro sent the seller back with a code. The state is looked up under
   * RLS, so a code meant for another company's connection finds nothing.
   */
  async completeAllegro(db: TenantDb, input: { code: string; state: string }) {
    const [conn] = await db
      .select()
      .from(schema.marketplaceConnections)
      .where(and(eq(schema.marketplaceConnections.authState, input.state), eq(schema.marketplaceConnections.marketplace, "allegro")))
      .limit(1);
    if (!conn) throw new BadRequestException({ error: "marketplace_state_invalid" });
    let tokens;
    try {
      tokens = await allegroExchangeCode(this.fetchFn, conn.sandbox, input.code, this.now());
    } catch (error) {
      if (error instanceof MarketplaceApiError && error.code === "marketplace_not_configured") throw new ServiceUnavailableException({ error: error.code });
      throw new BadRequestException({ error: error instanceof MarketplaceApiError && !error.auth ? "marketplace_unreachable" : "marketplace_auth_failed" });
    }
    const ctx = this.context({ ...conn, credentialsEncrypted: null }, tokens);
    // The journal's current end is where this connection starts: older orders are not imported.
    const start = await this.adapters.allegro.fetchOrders(ctx, null).catch(() => {
      throw new BadRequestException({ error: "marketplace_unreachable" });
    });
    const [updated] = await db
      .update(schema.marketplaceConnections)
      .set({
        credentialsEncrypted: encryptSecret(JSON.stringify(ctx.credentials), this.requireKey()),
        authState: null,
        status: "active",
        externalAccountId: allegroLogin(tokens.accessToken),
        cursor: start.cursor,
        lastError: null,
        updatedAt: this.now(),
      })
      .where(eq(schema.marketplaceConnections.id, conn.id))
      .returning();
    return toPublic(updated);
  }

  /** Kaufland and eMAG: keys the seller copies from their seller portal, checked with one call before saving. */
  async connectWithKeys(
    db: TenantDb,
    tenantId: string,
    input: { marketplace: "kaufland" | "emag"; label: string | null; region: string | null; credentials: Record<string, string> },
  ) {
    if (!marketplaceAvailability()[input.marketplace]) throw new ServiceUnavailableException({ error: "marketplace_not_configured" });
    const region = input.region?.toLowerCase() ?? null;
    if (input.marketplace === "emag" && !EMAG_REGIONS.includes(region as never)) throw new BadRequestException({ error: "marketplace_region_invalid" });
    if (input.marketplace === "kaufland" && region && !KAUFLAND_STOREFRONTS.includes(region)) throw new BadRequestException({ error: "marketplace_region_invalid" });
    const credentials: Record<string, string> =
      input.marketplace === "kaufland"
        ? { clientKey: input.credentials.clientKey?.trim() ?? "", secretKey: input.credentials.secretKey?.trim() ?? "" }
        : { username: input.credentials.username?.trim() ?? "", password: input.credentials.password ?? "" };
    if (Object.values(credentials).some((v) => !v)) throw new BadRequestException({ error: "marketplace_credentials_missing" });
    const key = this.requireKey();

    const draft = { marketplace: input.marketplace, sandbox: false, region, credentialsEncrypted: null } as Connection;
    const ctx = this.context(draft, credentials);
    const adapter = this.adapters[input.marketplace] as KauflandAdapter | EmagAdapter;
    try {
      await adapter.verify(ctx);
    } catch (error) {
      throw new BadRequestException({ error: error instanceof MarketplaceApiError && error.auth ? "marketplace_auth_failed" : "marketplace_unreachable" });
    }
    const start = await adapter.fetchOrders(ctx, null);
    const [row] = await db
      .insert(schema.marketplaceConnections)
      .values({
        tenantId,
        marketplace: input.marketplace,
        label: input.label,
        region,
        status: "active",
        credentialsEncrypted: encryptSecret(JSON.stringify(credentials), key),
        cursor: start.cursor,
      })
      .returning();
    return toPublic(row);
  }

  /**
   * Turning auto-issue on records who did it: their account issues the
   * invoices. Only an owner or admin may (RoleAccessGuard keeps the others
   * off this route, and `role` is checked again here).
   */
  async update(
    db: TenantDb,
    id: string,
    user: { id: string; role: string },
    patch: { label?: string | null; enabled?: boolean; autoIssue?: boolean; autoIssueDailyCap?: number; ossEnabled?: boolean },
  ) {
    const conn = await this.requireConnection(db, id);
    if (patch.autoIssue && user.role !== "owner" && user.role !== "admin") throw new BadRequestException({ error: "marketplace_auto_issue_forbidden" });
    const set: Partial<typeof schema.marketplaceConnections.$inferInsert> = { updatedAt: this.now() };
    if (patch.label !== undefined) set.label = patch.label;
    if (patch.enabled !== undefined) set.enabled = patch.enabled;
    if (patch.autoIssueDailyCap !== undefined) set.autoIssueDailyCap = patch.autoIssueDailyCap;
    if (patch.ossEnabled !== undefined) set.ossEnabled = patch.ossEnabled;
    if (patch.autoIssue !== undefined) {
      set.autoIssue = patch.autoIssue;
      set.autoIssueUserId = patch.autoIssue ? (conn.autoIssue && conn.autoIssueUserId ? conn.autoIssueUserId : user.id) : null;
    }
    const [updated] = await db.update(schema.marketplaceConnections).set(set).where(eq(schema.marketplaceConnections.id, id)).returning();
    return toPublic(updated);
  }

  /** Disconnect: the credentials go, the order records stay so a reconnect cannot invoice an order twice. */
  async remove(db: TenantDb, id: string) {
    await this.requireConnection(db, id);
    await db.delete(schema.marketplaceConnections).where(eq(schema.marketplaceConnections.id, id));
  }

  // ---------------------------------------------------------------- sync

  async syncNow(db: TenantDb, tenantId: string, id: string): Promise<SyncSummary & { connection: ReturnType<typeof toPublic> }> {
    const conn = await this.requireConnection(db, id);
    if (conn.status !== "active") throw new ConflictException({ error: "marketplace_not_connected" });
    if (!connectionAvailable(conn)) throw new ServiceUnavailableException({ error: "marketplace_not_configured" });
    const summary = await this.syncConnection(db, tenantId, conn);
    const fresh = await this.requireConnection(db, id);
    return { ...summary, connection: toPublic(fresh) };
  }

  /** Every enabled, active connection of the company (MarketplaceSyncCron). */
  async syncAllForTenant(db: TenantDb, tenantId: string): Promise<number> {
    const rows = await db
      .select()
      .from(schema.marketplaceConnections)
      .where(and(eq(schema.marketplaceConnections.enabled, true), eq(schema.marketplaceConnections.status, "active")));
    let synced = 0;
    for (const conn of rows) {
      if (!connectionAvailable(conn)) continue;
      await this.syncConnection(db, tenantId, conn);
      synced++;
    }
    return synced;
  }

  async syncConnection(db: TenantDb, tenantId: string, conn: Connection): Promise<SyncSummary> {
    // A cron run and a "sync now" click must not read the same cursor at once.
    await db.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`marketplace:${conn.id}`}))`);
    const [current] = await db.select().from(schema.marketplaceConnections).where(eq(schema.marketplaceConnections.id, conn.id));
    if (!current) return { drafted: 0, issued: 0, skipped: 0, failed: 0, uploaded: 0 };
    const summary: SyncSummary = { drafted: 0, issued: 0, skipped: 0, failed: 0, uploaded: 0 };
    let cursor = current.cursor;
    let error: MarketplaceApiError | null = null;
    try {
      const ctx = this.context(current, null, db);
      const seller = await this.seller(db, tenantId, current);
      for (let round = 0; round < MAX_ROUNDS; round++) {
        const result = await this.adapters[current.marketplace].fetchOrders(ctx, cursor);
        for (const fetched of result.orders) {
          const outcome = await this.processOrder(db, tenantId, current, fetched, seller);
          summary[outcome]++;
        }
        cursor = result.cursor;
        if (!result.more) break;
      }
      summary.uploaded = await this.uploadPending(db, tenantId, current, ctx);
    } catch (e) {
      error = e instanceof MarketplaceApiError ? e : new MarketplaceApiError("sync_failed");
      if (!(e instanceof MarketplaceApiError)) this.logger.error(`marketplace sync ${current.id} failed: ${(e as Error).message}`);
    }
    // The cursor moves only past orders already recorded above, also when a later page failed.
    await db
      .update(schema.marketplaceConnections)
      .set({
        cursor,
        lastSyncedAt: this.now(),
        lastError: error?.code ?? null,
        ...(error?.auth ? { status: "error" as const } : {}),
        updatedAt: this.now(),
      })
      .where(eq(schema.marketplaceConnections.id, current.id));
    return summary;
  }

  /**
   * One order: claim it, make the draft, maybe issue it. Runs in a savepoint
   * so a bad order rolls back alone and is recorded as failed, instead of
   * aborting the whole sync.
   */
  async processOrder(db: TenantDb, tenantId: string, conn: Connection, fetched: FetchedOrder, seller: Seller): Promise<"drafted" | "issued" | "skipped" | "failed"> {
    const externalOrderId = fetched.kind === "order" ? fetched.order.externalOrderId : fetched.skipped.externalOrderId;
    const claimed = await db
      .insert(schema.marketplaceOrders)
      .values({
        tenantId,
        connectionId: conn.id,
        marketplace: conn.marketplace,
        externalOrderId: externalOrderId.slice(0, 64),
        outcome: fetched.kind === "skip" ? "skipped" : "failed",
        autoIssueNote: fetched.kind === "skip" ? fetched.skipped.reason : null,
        orderTotal: fetched.kind === "order" && fetched.order.expectedTotal != null ? fetched.order.expectedTotal.toFixed(2) : null,
        currency: fetched.kind === "order" ? fetched.order.currency.slice(0, 3) : null,
        orderedAt: fetched.kind === "order" ? fetched.order.orderedAt : null,
      })
      .onConflictDoNothing()
      .returning({ id: schema.marketplaceOrders.id });
    // Already recorded by an earlier or concurrent sync: never a second invoice.
    if (claimed.length === 0 || fetched.kind === "skip") return "skipped";
    const rowId = claimed[0].id;

    await db.execute(sql.raw("SAVEPOINT marketplace_order"));
    try {
      const result = await this.createInvoice(db, tenantId, conn, fetched.order, seller);
      await db.execute(sql.raw("RELEASE SAVEPOINT marketplace_order"));
      await db
        .update(schema.marketplaceOrders)
        .set({ invoiceId: result.invoiceId, outcome: result.issued ? "issued" : "drafted", reviewReasons: result.reasons, autoIssueNote: result.note, uploadStatus: "pending", updatedAt: this.now() })
        .where(eq(schema.marketplaceOrders.id, rowId));
      return result.issued ? "issued" : "drafted";
    } catch (error) {
      await db.execute(sql.raw("ROLLBACK TO SAVEPOINT marketplace_order"));
      this.logger.warn(`marketplace order ${conn.marketplace}/${externalOrderId} failed: ${(error as Error).message}`);
      await db
        .update(schema.marketplaceOrders)
        .set({ outcome: "failed", autoIssueNote: "draft_failed", updatedAt: this.now() })
        .where(eq(schema.marketplaceOrders.id, rowId));
      return "failed";
    }
  }

  private async createInvoice(db: TenantDb, tenantId: string, conn: Connection, order: MarketplaceOrder, seller: Seller) {
    const today = this.now();
    const plan = planInvoice(order, seller, today);
    const contactId = await this.contactFor(db, tenantId, order);
    const [tenant] = await db.select({ defaultDueDays: schema.tenants.defaultDueDays }).from(schema.tenants).where(eq(schema.tenants.id, tenantId));
    const paid = order.paidAt != null;
    const supplyDate = order.paidAt ?? order.orderedAt ?? today;
    const dueDate = paid ? supplyDate : new Date(today.getTime() + (tenant?.defaultDueDays ?? 14) * 86_400_000);
    const language = plan.buyerCountry === "CZ" ? "cs" : plan.buyerCountry === "SK" ? "sk" : plan.buyerCountry ? "en" : "cs";

    const [invoice] = await db
      .insert(schema.invoices)
      .values({
        tenantId,
        contactId,
        currency: order.currency,
        status: "pending_review",
        source: "marketplace",
        language,
        orderNumber: order.externalOrderId.slice(0, 64),
        taxableSupplyDate: supplyDate,
        dueDate,
        paymentMethod: "other",
        paymentMethodLabel: MARKETPLACE_NAMES[conn.marketplace],
        // Paid through the marketplace: issuing it makes it paid at once.
        amountPaid: paid ? plan.total.toFixed(2) : "0",
        needsAttention: plan.reasons.length > 0,
        internalNote: marketplaceInternalNote({ marketplaceName: MARKETPLACE_NAMES[conn.marketplace], externalOrderId: order.externalOrderId, reasons: plan.reasons, email: order.buyer.email }),
      })
      .returning({ id: schema.invoices.id });
    if (plan.lines.length) {
      await db.insert(schema.invoiceLineItems).values(
        plan.lines.map((line, index) => ({ tenantId, invoiceId: invoice.id, description: line.description, quantity: line.quantity, unitPrice: line.unitPrice, vatRate: line.vatRate, code: line.code, sortOrder: index })),
      );
    }

    const issuer = await this.autoIssuer(db, conn);
    const decision = decideAutoIssue({
      autoIssue: conn.autoIssue,
      issuerId: issuer,
      reasons: plan.reasons,
      issuedToday: conn.autoIssue ? await this.issuedToday(db, conn.id) : 0,
      dailyCap: conn.autoIssueDailyCap,
    });
    if (!decision.issue) return { invoiceId: invoice.id, issued: false, reasons: plan.reasons, note: decision.note === "off" ? null : decision.note };

    // A refused issue (plan limit, missing detail) rolls back its number and leaves the draft.
    await db.execute(sql.raw("SAVEPOINT marketplace_issue"));
    try {
      await this.invoices.issue(db, tenantId, invoice.id, issuer!);
      await db.execute(sql.raw("RELEASE SAVEPOINT marketplace_issue"));
      return { invoiceId: invoice.id, issued: true, reasons: plan.reasons, note: null };
    } catch (error) {
      await db.execute(sql.raw("ROLLBACK TO SAVEPOINT marketplace_issue"));
      this.logger.warn(`auto-issue of marketplace invoice ${invoice.id} failed: ${(error as Error).message}`);
      await db.update(schema.invoices).set({ needsAttention: true }).where(eq(schema.invoices.id, invoice.id));
      return { invoiceId: invoice.id, issued: false, reasons: plan.reasons, note: "issue_failed" };
    }
  }

  /** B2B by IČO/DIČ like the buyer-details form, B2C by e-mail; otherwise a new contact. Existing contacts are never changed. */
  private async contactFor(db: TenantDb, tenantId: string, order: MarketplaceOrder): Promise<string> {
    const b = order.buyer;
    if (b.ico || b.dic) {
      const match = await this.buyerDetails.findByIdentifier(db, b.ico, b.dic);
      if (match) return match.id;
    } else if (b.email) {
      const [match] = await db
        .select({ id: schema.contacts.id })
        .from(schema.contacts)
        .where(and(sql`lower(${schema.contacts.email}) = ${b.email.trim().toLowerCase()}`, sql`${schema.contacts.ico} IS NULL`))
        .limit(1);
      if (match) return match.id;
    }
    return this.buyerDetails.insertContact(db, tenantId, {
      legalName: (b.name || b.email || "Zákazník").slice(0, 200),
      isPerson: !b.companyName,
      email: b.email?.slice(0, 254) ?? null,
      phone: b.phone?.slice(0, 40) ?? null,
      ico: b.ico?.slice(0, 20) ?? null,
      dic: b.dic?.slice(0, 20) ?? null,
      addressStreet: b.street,
      addressCity: b.city,
      addressPostalCode: b.postalCode?.slice(0, 20) ?? null,
      addressCountry: b.country && /^[A-Z]{2}$/.test(b.country) ? b.country : "CZ",
    });
  }

  /** The person who turned auto-issue on, while they are still an owner or admin of this company. */
  private async autoIssuer(db: TenantDb, conn: Connection): Promise<string | null> {
    if (!conn.autoIssue || !conn.autoIssueUserId) return null;
    const [member] = await db
      .select({ userId: schema.tenantMemberships.userId })
      .from(schema.tenantMemberships)
      .where(and(eq(schema.tenantMemberships.userId, conn.autoIssueUserId), inArray(schema.tenantMemberships.role, ["owner", "admin"])))
      .limit(1);
    return member?.userId ?? null;
  }

  private async issuedToday(db: TenantDb, connectionId: string): Promise<number> {
    const [row] = await db
      .select({ n: count() })
      .from(schema.marketplaceOrders)
      .where(and(eq(schema.marketplaceOrders.connectionId, connectionId), eq(schema.marketplaceOrders.outcome, "issued"), gte(schema.marketplaceOrders.createdAt, pragueDayStart(this.now()))));
    return Number(row?.n ?? 0);
  }

  /**
   * Sends the PDF of every issued invoice of this connection that has not
   * reached the marketplace yet, including drafts a person issued later.
   * Errors stay on the order; only a refused login stops the run.
   */
  async uploadPending(db: TenantDb, tenantId: string, conn: Connection, ctx: AdapterContext): Promise<number> {
    const rows = await db
      .select({ id: schema.marketplaceOrders.id, externalOrderId: schema.marketplaceOrders.externalOrderId, invoiceId: schema.invoices.id, invoiceNumber: schema.invoices.invoiceNumber, publicToken: schema.invoices.publicToken })
      .from(schema.marketplaceOrders)
      .innerJoin(schema.invoices, eq(schema.invoices.id, schema.marketplaceOrders.invoiceId))
      .where(and(eq(schema.marketplaceOrders.connectionId, conn.id), eq(schema.marketplaceOrders.uploadStatus, "pending"), inArray(schema.invoices.status, ["issued", "paid"])))
      .limit(50);
    let uploaded = 0;
    for (const row of rows) {
      if (!row.invoiceNumber) continue;
      try {
        const pdf = await this.invoices.generateInvoicePdfFile(db, tenantId, row.invoiceId);
        const result = await this.adapters[conn.marketplace].uploadInvoice(ctx, {
          externalOrderId: row.externalOrderId,
          invoiceNumber: row.invoiceNumber,
          pdf: pdf.content,
          filename: pdf.filename,
          publicPdfUrl: publicPdfUrl(row.publicToken),
        });
        await db
          .update(schema.marketplaceOrders)
          .set({ uploadStatus: "uploaded", externalDocumentId: result.documentId, uploadError: null, uploadedAt: this.now(), updatedAt: this.now() })
          .where(eq(schema.marketplaceOrders.id, row.id));
        uploaded++;
      } catch (error) {
        if (error instanceof MarketplaceApiError && error.auth) throw error;
        const code = error instanceof MarketplaceApiError ? error.code : "upload_failed";
        // Rate limits and outages are retried next sync; a refusal is final.
        const retry = code === "rate_limited" || /^http_5/.test(code) || code === "upload_failed";
        await db
          .update(schema.marketplaceOrders)
          .set({ uploadStatus: retry ? "pending" : "failed", uploadError: code, updatedAt: this.now() })
          .where(eq(schema.marketplaceOrders.id, row.id));
      }
    }
    return uploaded;
  }

  // ---------------------------------------------------------------- helpers

  private async seller(db: TenantDb, tenantId: string, conn: Connection): Promise<Seller> {
    const [tenant] = await db.select({ country: schema.tenants.country, vatStatus: schema.tenants.vatStatus }).from(schema.tenants).where(eq(schema.tenants.id, tenantId));
    return { country: tenantCountry(tenant), vatStatus: tenant?.vatStatus ?? "non_payer", ossEnabled: conn.ossEnabled };
  }

  private requireKey(): string {
    const key = encryptionKey();
    if (!key) throw new ServiceUnavailableException({ error: "marketplace_encryption_not_configured" });
    return key;
  }

  private async requireConnection(db: TenantDb, id: string): Promise<Connection> {
    const [conn] = await db.select().from(schema.marketplaceConnections).where(eq(schema.marketplaceConnections.id, id)).limit(1);
    if (!conn) throw new NotFoundException({ error: "marketplace_connection_not_found" });
    return conn;
  }

  /**
   * Credentials come decrypted from the row unless given. Rotated tokens are
   * written in a separate short transaction of the same company, so they
   * survive even if the sync transaction rolls back later (Allegro's old
   * refresh token stops working a minute after rotation).
   */
  private context(conn: Connection, credentials: Record<string, string> | null, db?: TenantDb): AdapterContext {
    const creds = credentials ?? (conn.credentialsEncrypted ? (JSON.parse(decryptSecret(conn.credentialsEncrypted, this.requireKey())) as Record<string, string>) : {});
    return {
      credentials: creds,
      sandbox: conn.sandbox,
      region: conn.region,
      fetch: this.fetchFn,
      now: this.now,
      saveCredentials: async (next) => {
        if (!conn.id || !conn.tenantId) return;
        const encrypted = encryptSecret(JSON.stringify(next), this.requireKey());
        await this.dbService.sql.begin(async (tx) => {
          await tx`SELECT set_config('app.current_tenant_id', ${conn.tenantId}, true)`;
          await drizzleTx(tx, schema)
            .update(schema.marketplaceConnections)
            .set({ credentialsEncrypted: encrypted, updatedAt: this.now() })
            .where(eq(schema.marketplaceConnections.id, conn.id));
        });
      },
      isKnown: async (externalOrderId) => {
        if (!db) return false;
        const [row] = await db
          .select({ id: schema.marketplaceOrders.id })
          .from(schema.marketplaceOrders)
          .where(and(eq(schema.marketplaceOrders.marketplace, conn.marketplace), eq(schema.marketplaceOrders.externalOrderId, externalOrderId.slice(0, 64))))
          .limit(1);
        return Boolean(row);
      },
    };
  }
}
