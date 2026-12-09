import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { eq, sql, type SQL } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "../../drizzle/schema";
import { DbService } from "../db/db.service";
import { EmailService } from "../email/email.service";
import { siteUrl } from "../invoices/brand-credit";
import { filterListings, listingEligible, listingForCountry, toPublicListing, type ListingValues, type PublicListing, type PublicListingRow } from "./listing";
import { reviewMail, reviewMailLanguage, type ReviewSubject } from "./review-mail";

type TenantDb = PostgresJsDatabase<typeof schema>;

const LISTING_COLUMNS = {
  displayName: schema.accountantListings.displayName,
  bio: schema.accountantListings.bio,
  regions: schema.accountantListings.regions,
  remote: schema.accountantListings.remote,
  services: schema.accountantListings.services,
  languages: schema.accountantListings.languages,
  priceHint: schema.accountantListings.priceHint,
  contactEmail: schema.accountantListings.contactEmail,
  website: schema.accountantListings.website,
  status: schema.accountantListings.status,
  reviewNote: schema.accountantListings.reviewNote,
  reviewedAt: schema.accountantListings.reviewedAt,
  updatedAt: schema.accountantListings.updatedAt,
};

/**
 * The accountant directory (/accountants). A company's own listing is read
 * and written under RLS through `tenantDb`; RLS itself refuses any status
 * but 'pending' or 'withdrawn', so saving always sends the listing back to
 * review. The public page and the admin queue go through the SECURITY
 * DEFINER functions of migration 0050, never through the pool directly.
 */
@Injectable()
export class AccountantDirectoryService {
  private readonly logger = new Logger(AccountantDirectoryService.name);
  private cache: { at: number; rows: PublicListing[] } | null = null;

  constructor(
    private readonly dbService: DbService,
    private readonly email: EmailService,
  ) {}

  async own(db: TenantDb, tenantId: string) {
    const [tenant] = await db.select({ ico: schema.tenants.ico, country: schema.tenants.country }).from(schema.tenants).where(eq(schema.tenants.id, tenantId));
    const [listing] = await db.select(LISTING_COLUMNS).from(schema.accountantListings).where(eq(schema.accountantListings.tenantId, tenantId));
    const [partner] = await db
      .select({ status: schema.accountantPartnerRequests.status, reviewNote: schema.accountantPartnerRequests.reviewNote })
      .from(schema.accountantPartnerRequests)
      .where(eq(schema.accountantPartnerRequests.tenantId, tenantId));
    return {
      eligible: listingEligible({ country: tenant?.country ?? null, ico: tenant?.ico ?? null }),
      country: tenant?.country ?? null,
      listing: listing ?? null,
      partnerStatus: (partner?.status ?? "none") as "none" | "pending" | "approved" | "rejected",
      partnerNote: partner?.status === "rejected" ? (partner.reviewNote ?? null) : null,
    };
  }

  async save(db: TenantDb, tenantId: string, values: ListingValues) {
    const [tenant] = await db
      .select({ ico: schema.tenants.ico, country: schema.tenants.country })
      .from(schema.tenants)
      .where(eq(schema.tenants.id, tenantId));
    // The directory lists businesses, and every listing is reviewed by staff,
    // so a Czech or Slovak IČO (nothing more abroad) is all it takes to submit
    // one. The partner tier is separate and needs an approved listing
    // (review_accountant_partner, 0079).
    const checked = listingForCountry(values, { country: tenant?.country ?? null, ico: tenant?.ico ?? null });
    if (!checked.ok) throw new BadRequestException(checked.error);
    const row = { ...checked.values, status: "pending" as const, reviewNote: null, reviewedAt: null, updatedAt: new Date() };
    const [saved] = await db
      .insert(schema.accountantListings)
      .values({ tenantId, ...row })
      .onConflictDoUpdate({ target: schema.accountantListings.tenantId, set: row })
      .returning(LISTING_COLUMNS);
    this.cache = null;
    return saved;
  }

  /** Takes the listing off the page at once; saving again re-submits it. */
  async withdraw(db: TenantDb, tenantId: string) {
    const [saved] = await db
      .update(schema.accountantListings)
      .set({ status: "withdrawn", updatedAt: new Date() })
      .where(eq(schema.accountantListings.tenantId, tenantId))
      .returning(LISTING_COLUMNS);
    if (!saved) throw new NotFoundException("listing_not_found");
    this.cache = null;
    return saved;
  }

  async remove(db: TenantDb, tenantId: string) {
    await db.delete(schema.accountantListings).where(eq(schema.accountantListings.tenantId, tenantId));
    this.cache = null;
    return { ok: true };
  }

  /** Approved listings, filtered. A one-minute memo keeps a crawl of filter links off the database. */
  async listPublic(filter: { region?: string; service?: string; country?: string }): Promise<PublicListing[]> {
    if (!this.cache || Date.now() - this.cache.at > 60_000) {
      const rows = await this.dbService.db.execute<PublicListingRow>(sql`SELECT * FROM public_accountant_listings()`);
      this.cache = { at: Date.now(), rows: [...rows].map(toPublicListing) };
    }
    return filterListings(this.cache.rows, filter);
  }

  async listForReview(status?: string) {
    const known = ["pending", "approved", "rejected", "withdrawn"].includes(status ?? "") ? status! : null;
    const rows = await this.dbService.db.execute(sql`SELECT * FROM admin_accountant_listings(${known})`);
    return [...rows];
  }

  /** `partner`: decide the company's pending partner request the same way. `actorId`: the staff user, for the log. */
  async review(id: string, status: "approved" | "rejected", note: string | null | undefined, updatedAt: string, partner = false, actorId = "?") {
    const rows = await this.dbService.db.execute<{ ok: boolean }>(
      sql`SELECT review_accountant_listing(${id}::uuid, ${status}, ${note ?? null}, ${updatedAt}::timestamptz, ${partner}::boolean) AS ok`,
    );
    // False: unknown id, withdrawn meanwhile, or edited since the admin loaded it.
    if (![...rows][0]?.ok) throw new ConflictException("listing_changed");
    this.cache = null;
    // audit_log is per company and staff act outside one, so the decision goes to the app log.
    this.logger.log(`accountant directory: listing ${id} ${status}${partner ? " with partner request" : ""} by user ${actorId}`);
    await this.notify(sql`id = ${id}::uuid`, "listing", status, note);
    return { ok: true };
  }

  /** Approve or reject (or revoke) the partner tier on its own, for a company with a reviewed listing. */
  async reviewPartner(tenantId: string, status: "approved" | "rejected", note: string | null | undefined, actorId = "?") {
    const rows = await this.dbService.db.execute<{ ok: boolean }>(
      sql`SELECT review_accountant_partner(${tenantId}::uuid, ${status}, ${note ?? null}) AS ok`,
    );
    // False: no request from that company, or approving without an approved listing.
    if (![...rows][0]?.ok) throw new ConflictException("partner_not_reviewable");
    this.logger.log(`accountant directory: partner tier of company ${tenantId} ${status} by user ${actorId}`);
    await this.notify(sql`tenant_id = ${tenantId}::uuid`, "partner", status, note);
    return { ok: true };
  }

  /**
   * Tells the applicant at the listing's contact address. The decision is
   * already saved, so a failed e-mail is only logged, never thrown.
   */
  private async notify(where: SQL, subject: ReviewSubject, status: "approved" | "rejected", note: string | null | undefined) {
    try {
      const rows = await this.dbService.db.execute<{ contact_email: string | null; languages: string[] | null }>(
        sql`SELECT contact_email, languages FROM admin_accountant_listings(NULL) WHERE ${where} LIMIT 1`,
      );
      const row = [...rows][0];
      if (!row?.contact_email) return;
      await this.email.sendPlatformEmail({ to: row.contact_email, ...reviewMail(reviewMailLanguage(row.languages), subject, status, note, siteUrl()) });
    } catch (error) {
      this.logger.error(`accountant review e-mail failed: ${(error as Error).message}`);
    }
  }
}
