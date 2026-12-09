import { randomUUID } from "node:crypto";
import { assertStepUp, stepUpChange } from "../auth/step-up";
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, Optional } from "@nestjs/common";
import { clientPortalLinkOf, newShortKey } from "../public-links/public-link";
import { assertPlanFeature } from "../billing/plan-limits";
import {
  checkVatPayer,
  COUNTRY_REGISTERS,
  searchCountryRegister,
  type CountryRegister,
  type CountryRegisterKeys,
  isEuCountry,
  isLegacyCountry,
  type VatPayerCheck,
  getRpoSubjectByIco,
  getRuzSubjectByIco,
  getSubjectByIco,
  lookupPoland,
  lookupVies,
  parseVatId,
  searchAddresses,
  searchCompaniesHouse,
  searchFrance,
  searchGleif,
  searchNorway,
  searchFinland,
  searchDenmark,
  searchSwitzerland,
  searchRpoSubjects,
  searchSubjectsTypeahead,
  searchWorldAddresses,
  type AresPoolCache,
  type AresSubject,
  type RegistryHit,
} from "@faktur/cz-compliance";
import { and, asc, desc, eq, ilike, inArray, like, or, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "../../drizzle/schema";
import { AuditService } from "../audit/audit.service";
import { withIdempotencyKey } from "../common/idempotency";
import { DbService } from "../db/db.service";
import type { AuthenticatedUser } from "../tenancy/tenant-context.middleware";
import { contactOwnerWidens, lockWidens, mayChangeContactOwner, mayChangeLock, visibilityError } from "../tenancy/visibility";
import { CONTACT_SEALABLE, assertContactWrite, contactIsSealed, contactLabel, redactSealedContact } from "../vault/sealed-contacts";
import { summarizeContactInvoices, type ContactSummaryBucket } from "./contact-summary.util";
import { checkContactIds, mergeEinvoiceIds } from "./contact-ids";
import { tenantTaxCountry } from "../tenants/home-currency";
import { contactsToCsv, mapContactRows, type CsvContact, type CsvSkip } from "./contacts-csv.util";
import { readTableFile, TableFileError } from "../common/table-file";
import {
  mapAresSubjectToContactPrefill,
  mapRegistryHitToContactPrefill,
  mapRpoSubjectToContactPrefill,
  mapRuzSubjectToContactPrefill,
  withRuzDic,
  type AresContactPrefill,
} from "./ares-mapper.util";
import { SkCompaniesService } from "./sk-companies/sk-companies.service";
import type { CreateContactDto } from "./dto/create-contact.dto";
import type { UpdateContactDto } from "./dto/update-contact.dto";

/**
 * Which company register the typeahead asks: "auto" = CZ + SK (plus VIES for
 * prefixed VAT numbers), "none" = own contacts only (the instant first pass),
 * "WORLD" = the global LEI index. DE/AT/IT/US … go to GLEIF filtered by country;
 * the other country packs to their own register (COUNTRY_REGISTERS, see
 * company-registers.ts in cz-compliance), GLEIF where there is none.
 */
export const COMPANY_REGISTRIES = ["auto", "none", "CZ", "SK", "FR", "NO", "PL", "GB", "FI", "DK", "CH", "DE", "AT", "IT", "US", ...COUNTRY_REGISTERS, "EU", "WORLD"] as const;
/** Registers answered by the GLEIF LEI index filtered to that country. */
const GLEIF_COUNTRIES = new Set(["DE", "AT", "IT", "US"]);
export type CompanyRegistry = (typeof COMPANY_REGISTRIES)[number];

/** Keys of the registers that need one (.env.example says where to get each). Without one that country asks GLEIF. */
export function countryRegisterKeys(env: NodeJS.ProcessEnv = process.env): CountryRegisterKeys {
  return {
    abnGuid: env.ABN_LOOKUP_GUID || undefined,
    nzbnKey: env.NZBN_API_KEY || undefined,
    houjinAppId: env.HOUJIN_BANGOU_APP_ID || undefined,
    canadaKey: env.CORPORATIONS_CANADA_API_KEY || undefined,
    croEmail: env.CRO_API_EMAIL || undefined,
    croKey: env.CRO_API_KEY || undefined,
    kvkKey: env.KVK_API_KEY || undefined,
  };
}

/**
 * Which half of a register search to run. A name search in "auto" asks ARES
 * and the Slovak RPO, and RPO takes several seconds where ARES takes a
 * fraction of one. So the
 * typeahead asks for the halves separately and shows the ARES hits at once:
 * "fast" is everything but that RPO name search, "slow" is only it, "all" both.
 */
export const REGISTRY_PARTS = ["all", "fast", "slow"] as const;
export type RegistryPart = (typeof REGISTRY_PARTS)[number];

export function registryPartOf(raw: string | undefined): RegistryPart {
  return (REGISTRY_PARTS as readonly string[]).includes(raw ?? "") ? (raw as RegistryPart) : "all";
}

/**
 * Whether a search has a "slow" half at all, so a caller can answer an empty
 * one without spending a rate-limit token. Mirrors the branches of
 * `registrySearch`: IČOs, foreign registers and prefixed VAT numbers (VIES)
 * never ask RPO by name.
 */
export function hasSlowPart(rawQuery: string, registry: CompanyRegistry): boolean {
  const q = rawQuery.trim().slice(0, 120);
  if (registry !== "auto" || q.length < 3 || /^\d+$/.test(q)) return false;
  const vat = parseVatId(q);
  return !vat || vat.country === "CZ" || vat.country === "SK";
}

type TenantDb = PostgresJsDatabase<typeof schema>;

/**
 * ARES has no documented rate limit (blueprint §1 "Known gaps"), so callers
 * must defensively cache — a 24h freshness window is a reasonable default
 * for public registry data that changes rarely (company name/address/VAT
 * status don't change day-to-day), while still keeping a stale row from
 * living forever.
 */
const ARES_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

const MAX_IMPORT_ROWS = 5000;

const REGISTRY_SEARCH_TTL_MS = 60 * 60 * 1000;
const REGISTRY_SEARCH_MAX = 2000;
/**
 * RPO answers the production VPS in 6.6-8.7 s, by IČO as well as by name, so
 * anything shorter means Slovak companies are never found. Asked live only
 * when the local copy (sk_companies) is not usable and, by IČO, when RÚZ
 * does not know the company either.
 */
const RPO_TIMEOUT_MS = 12_000;
/** RÚZ answers in ~0.1 s per call (two per IČO); past this the company comes without its DIČ. */
const RUZ_TIMEOUT_MS = 3000;
/** RPO by IČO: a found company for as long as ARES rows (24 h), "unknown" for 10 min. */
const RPO_MISS_TTL_MS = 10 * 60 * 1000;
/** ARES "finished words" pools (up to 1000 subjects each, see searchSubjectsTypeahead): a few, briefly. */
const ARES_POOL_TTL_MS = 10 * 60 * 1000;
const ARES_POOL_MAX = 20;
const VAT_CHECK_TTL_MS = 6 * 60 * 60 * 1000;
const VAT_CHECK_RETRY_MS = 10 * 60 * 1000;

/**
 * Which register a country's companies are looked up in. CZ (the default
 * country of every form) stays "auto" so a Slovak company typed into a
 * fresh form is still found; a blank country searches CZ + SK, every country
 * pack its own register, the rest of the EU VIES and the rest of the world
 * the global LEI index.
 */
export function registryForCountry(country: string | null | undefined): CompanyRegistry {
  const c = (country ?? "").trim().toUpperCase();
  if (!c || c === "CZ") return "auto";
  if ((COMPANY_REGISTRIES as readonly string[]).includes(c)) return c as CompanyRegistry;
  return isEuCountry(c) ? "EU" : "WORLD";
}

/**
 * The register a customer search asks when the caller names none (API,
 * MCP): CZ + SK for a Czech or Slovak company, the company's own country's
 * register for everyone else, whose customers ARES and RPO do not know.
 */
export function sellerSearchRegistry(sellerCountry: string): CompanyRegistry {
  return isLegacyCountry(sellerCountry) ? "auto" : registryForCountry(sellerCountry);
}

@Injectable()
export class ContactsService {
  // `ares_cache` is a GLOBAL table (no tenant_id, no RLS — see
  // `drizzle/rls-policies.sql`'s "Deliberately EXCLUDED" section and the
  // doc comment on `aresCache` in `drizzle/schema.ts`), so it's read/written
  // through the shared pool (`DbService.db`), never a tenant-scoped
  // `req.tenantDb` — there is no tenant context to set for it in the first
  // place, and RLS wouldn't apply to it even if one were set.
  constructor(
    private readonly dbService: DbService,
    @Optional() private readonly audit?: AuditService,
    @Optional() private readonly skCompanies?: SkCompaniesService,
  ) {}

  /**
   * Registry answers to typeahead queries, kept in memory for an hour: the
   * typeahead re-asks the same prefixes as people type and delete, and the
   * public registers answer in 0.3-3 s. Registry data is public, so the
   * cache is shared across tenants; per-tenant contacts are never cached.
   */
  private readonly registryHits = new Map<string, { at: number; hits: AresContactPrefill[] }>();
  private readonly vatChecks = new Map<string, { at: number; check: VatPayerCheck | null }>();
  private readonly rpoByIco = new Map<string, { at: number; hit: AresContactPrefill | null }>();
  private readonly aresPools = new Map<string, { at: number; subjects: AresSubject[] }>();
  private readonly aresPool: AresPoolCache = {
    get: (words) => {
      const entry = this.aresPools.get(words);
      return entry && entry.at > Date.now() - ARES_POOL_TTL_MS ? entry.subjects : undefined;
    },
    set: (words, subjects) => {
      if (this.aresPools.size >= ARES_POOL_MAX) {
        const oldest = this.aresPools.keys().next().value;
        if (oldest !== undefined) this.aresPools.delete(oldest);
      }
      // Only what the prefill reads: the raw subjects carry ~4 kB of registration blocks each.
      const slim = subjects.map(({ ico, dic, obchodniJmeno, sidlo, platceDph }) => ({ ico, dic, obchodniJmeno, sidlo, platceDph }));
      this.aresPools.set(words, { at: Date.now(), subjects: slim });
    },
  };

  private rememberRegistryHits(key: string, hits: AresContactPrefill[]) {
    if (this.registryHits.size >= REGISTRY_SEARCH_MAX) {
      // Map keeps insertion order, so the first key is the oldest.
      const oldest = this.registryHits.keys().next().value;
      if (oldest !== undefined) this.registryHits.delete(oldest);
    }
    this.registryHits.set(key, { at: Date.now(), hits });
  }

  list(db: TenantDb) {
    // RLS on `contacts` already restricts this to the current tenant.
    // Starred customers first, then alphabetical.
    return db
      .select()
      .from(schema.contacts)
      .orderBy(desc(schema.contacts.isStarred), asc(schema.contacts.legalName));
  }

  /** Quick picks for a new invoice: the tenant's starred customers. */
  starred(db: TenantDb) {
    return db
      .select()
      .from(schema.contacts)
      .where(eq(schema.contacts.isStarred, true))
      .orderBy(asc(schema.contacts.legalName))
      .limit(8);
  }

  async setStarred(db: TenantDb, id: string, starred: boolean) {
    const [row] = await db
      .update(schema.contacts)
      .set({ isStarred: starred, updatedAt: new Date() })
      .where(eq(schema.contacts.id, id))
      .returning();
    if (!row) throw new NotFoundException("Contact not found");
    return row;
  }

  async findOne(db: TenantDb, id: string) {
    const rows = await db.select().from(schema.contacts).where(eq(schema.contacts.id, id)).limit(1);
    if (!rows[0]?.portalToken) return rows.map((r) => ({ ...r, portalLink: null, portalLinkDefault: null }));
    const tenant = await this.linkTenant(db, rows[0].tenantId);
    // The default form too, so the custom-name editor can preview clearing it.
    return rows.map((r) => ({ ...r, portalLink: clientPortalLinkOf(tenant, r), portalLinkDefault: clientPortalLinkOf(tenant, { ...r, portalSlug: null }) }));
  }

  /** What the readable prefix of a customer's portal link needs (Settings → Faktury). */
  private async linkTenant(db: TenantDb, tenantId: string) {
    const [tenant] = await db
      .select({ invoiceFormPrefs: schema.tenants.invoiceFormPrefs })
      .from(schema.tenants)
      .where(eq(schema.tenants.id, tenantId))
      .limit(1);
    return tenant;
  }

  /**
   * Hover card on the invoice list: contact basics plus invoice aggregates.
   * One aggregate query (line items summed per invoice and VAT rate, served
   * by the contact/invoice indexes); the tenant filter repeats what RLS
   * already enforces. Returns aggregates only, never the invoices.
   */
  async summary(db: TenantDb, tenantId: string, id: string) {
    const [contact] = await db
      .select({
        id: schema.contacts.id,
        legalName: schema.contacts.legalName,
        email: schema.contacts.email,
        ico: schema.contacts.ico,
        country: schema.contacts.addressCountry,
      })
      .from(schema.contacts)
      .where(and(eq(schema.contacts.tenantId, tenantId), eq(schema.contacts.id, id)))
      .limit(1);
    if (!contact) throw new NotFoundException("Contact not found");

    const inv = schema.invoices;
    const li = schema.invoiceLineItems;
    const rows: (ContactSummaryBucket & { amountsSealed: boolean })[] = await db
      .select({
        invoiceId: inv.id,
        currency: inv.currency,
        status: inv.status,
        documentType: inv.documentType,
        dueDate: inv.dueDate,
        issueDate: inv.issueDate,
        amountPaid: inv.amountPaid,
        reverseCharge: inv.reverseCharge,
        vatRate: li.vatRate,
        base: sql<string | null>`sum(${li.quantity} * ${li.unitPrice} * (1 - ${li.discountPercent} / 100))`,
        amountsSealed: sql<boolean>`(${inv.encAmounts} IS NOT NULL)`,
      })
      .from(inv)
      .leftJoin(li, eq(li.invoiceId, inv.id))
      .where(
        and(
          eq(inv.tenantId, tenantId),
          eq(inv.contactId, id),
          inArray(inv.documentType, ["invoice", "credit_note"]),
          inArray(inv.status, ["issued", "paid"]),
        ),
      )
      .groupBy(inv.id, li.vatRate);
    // Sealed amounts would sum as 0; they are left out and listed for the browser instead.
    const buckets = rows.filter((r) => !r.amountsSealed);
    const sealedIds = [...new Set(rows.filter((r) => r.amountsSealed).map((r) => r.invoiceId))];

    return { ...contact, ...summarizeContactInvoices(buckets), sealed: { count: sealedIds.length, ids: sealedIds } };
  }

  /** Turns the customer's portal link on (or issues a new one, revoking the old), or off with `enabled: false`. */
  /**
   * Turning a portal on needs Start; issuing a new link for one that is
   * already on (a leaked link) and turning it off work on every plan.
   */
  async setPortal(db: TenantDb, tenantId: string, id: string, enabled: boolean) {
    if (enabled) {
      const [current] = await db.select({ portalToken: schema.contacts.portalToken }).from(schema.contacts).where(eq(schema.contacts.id, id)).limit(1);
      if (!current) throw new NotFoundException("Contact not found");
      if (!current.portalToken) await assertPlanFeature(db, tenantId, "client_portal");
    }
    const [row] = await db
      .update(schema.contacts)
      // A new key with every new token, so renewing revokes the short link too.
      .set({ portalToken: enabled ? randomUUID() : null, portalKey: enabled ? newShortKey() : null, updatedAt: new Date() })
      .where(eq(schema.contacts.id, id))
      .returning();
    if (!row) throw new NotFoundException("Contact not found");
    return { portalToken: row.portalToken, portalLink: clientPortalLinkOf(await this.linkTenant(db, row.tenantId), row) };
  }

  /**
   * The user's own name in front of the portal key instead of the customer's
   * name (null goes back to the default). Kept when the portal is renewed or
   * turned off: it is decoration, not part of the secret.
   */
  async setPortalSlug(db: TenantDb, id: string, slug: string | null) {
    const [row] = await db
      .update(schema.contacts)
      .set({ portalSlug: slug, updatedAt: new Date() })
      .where(eq(schema.contacts.id, id))
      .returning();
    if (!row) throw new NotFoundException("Contact not found");
    const tenant = await this.linkTenant(db, row.tenantId);
    return { portalSlug: row.portalSlug, portalLink: clientPortalLinkOf(tenant, row), portalLinkDefault: clientPortalLinkOf(tenant, { ...row, portalSlug: null }) };
  }

  async create(db: TenantDb, tenantId: string, dto: CreateContactDto, idempotencyKey: string | null = null) {
    return withIdempotencyKey(
      db,
      tenantId,
      idempotencyKey,
      "contact",
      () => this.insertContact(db, tenantId, dto),
      (rows) => rows[0].id,
      async (id) => {
        const rows = await db.select().from(schema.contacts).where(eq(schema.contacts.id, id)).limit(1);
        if (rows.length === 0) throw new ConflictException({ error: "idempotent_resource_deleted" });
        return rows;
      },
    );
  }

  private async insertContact(db: TenantDb, tenantId: string, input: CreateContactDto) {
    // A customer without a country is taken to be from the company's own one
    // (a German company's customers are German by default, not Czech).
    const addressCountry =
      input.addressCountry?.toUpperCase() ??
      tenantTaxCountry((await db.select({ country: schema.tenants.country }).from(schema.tenants).where(eq(schema.tenants.id, tenantId)))[0]);
    const ids = checkContactIds(addressCountry, input);
    if (!ids.ok) throw new BadRequestException({ error: "invalid_tax_id", field: ids.invalid });
    const dto = { ...input, ico: ids.ico ?? undefined, dic: ids.dic ?? undefined, taxIds: input.taxIds && mergeEinvoiceIds({}, input.taxIds, addressCountry) };
    // tenantId is taken from the verified request context (req.user.tenantId
    // via the controller), never from client-supplied input — the DTO
    // deliberately has no tenantId field.
    //
    // One contact per IČO per tenant: creating a company that is already
    // saved (e.g. picking the same ARES hit twice) returns the existing row.
    if (dto.ico) {
      const existing = await db.select().from(schema.contacts).where(eq(schema.contacts.ico, dto.ico)).limit(1);
      if (existing.length > 0 && dto.onDuplicateIco === "conflict") {
        throw new ConflictException({ error: "ico_taken", contactId: existing[0].id, legalName: existing[0].legalName });
      }
      if (existing.length > 0) return existing;
    }
    await assertContactWrite(db, tenantId, dto, null);
    return db
      .insert(schema.contacts)
      .values({
        tenantId,
        legalName: dto.legalName,
        ico: dto.ico,
        dic: dto.dic,
        email: dto.email,
        phone: dto.phone || null,
        contactPerson: dto.contactPerson || null,
        addressStreet: dto.addressStreet ?? null,
        addressCity: dto.addressCity ?? null,
        addressPostalCode: dto.addressPostalCode ?? null,
        addressCountry,
        isVatPayer: dto.isVatPayer ?? null,
        ...(dto.taxIds && { taxIds: dto.taxIds }),
        isPerson: dto.isPerson ?? false,
        color: dto.color ?? null,
        internalNote: dto.internalNote || null,
        aresVerifiedAt: dto.aresVerified ? new Date() : null,
      })
      .returning();
  }

  async exportCsv(db: TenantDb): Promise<string> {
    // The server cannot open an encrypted contact; its columns export as the
    // placeholder (the browser export has the real values).
    return contactsToCsv((await this.list(db)).map(redactSealedContact));
  }

  /**
   * CSV import (see `contacts-csv.util.ts`). A row updates an existing
   * contact with the same IČO, or — for rows without an IČO — one with the
   * same name (case-insensitive); otherwise it creates a new contact. An
   * update only fills in the columns the file actually has, so importing a
   * sparse spreadsheet never blanks out data already on the contact.
   */
  async importCsv(db: TenantDb, tenantId: string, buffer: Buffer): Promise<{ created: number; updated: number; skipped: CsvSkip[] }> {
    // A row without a country is a customer from the company's own country.
    const [tenant] = await db.select({ country: schema.tenants.country }).from(schema.tenants).where(eq(schema.tenants.id, tenantId));
    let mapped: ReturnType<typeof mapContactRows>;
    try {
      // CSV or an .xlsx address book export.
      mapped = mapContactRows(readTableFile(buffer), tenantTaxCountry(tenant));
    } catch (error) {
      if (error instanceof TableFileError) throw new BadRequestException({ error: error.code });
      throw new BadRequestException({ error: "unknown_columns" });
    }
    if (mapped.contacts.length + mapped.skipped.length > MAX_IMPORT_ROWS) throw new BadRequestException({ error: "too_many_rows" });

    const existing = await db.select({ id: schema.contacts.id, ico: schema.contacts.ico, legalName: schema.contacts.legalName }).from(schema.contacts);
    const byIco = new Map(existing.filter((c) => c.ico).map((c) => [c.ico!, c.id]));
    // A sealed name matches nothing; such a contact is only found by its IČO.
    const byName = new Map(existing.filter((c) => !contactIsSealed(c)).map((c) => [c.legalName.trim().toLowerCase(), c.id]));
    const sealedIds = new Set(existing.filter((c) => contactIsSealed(c)).map((c) => c.id));

    let created = 0;
    let updated = 0;
    const touched = new Set<string>();
    for (const { contact } of mapped.contacts) {
      const id = contact.ico ? byIco.get(contact.ico) : byName.get(contact.legalName.toLowerCase());
      if (id) {
        // Plain text from a spreadsheet must not overwrite an encrypted contact:
        // only its readable columns (IČO, DIČ, country …) are updated.
        const set = Object.fromEntries(
          Object.entries(contact).filter(([k, v]) => v !== null && !(sealedIds.has(id) && (CONTACT_SEALABLE as readonly string[]).includes(k))),
        ) as Partial<CsvContact>;
        await db.update(schema.contacts).set({ ...set, updatedAt: new Date() }).where(eq(schema.contacts.id, id));
        if (!touched.has(id)) updated++;
        touched.add(id);
        continue;
      }
      const [row] = await db.insert(schema.contacts).values({ tenantId, ...contact }).returning({ id: schema.contacts.id });
      created++;
      touched.add(row.id);
      if (contact.ico) byIco.set(contact.ico, row.id);
      byName.set(contact.legalName.toLowerCase(), row.id);
    }
    if (created + updated > 0) {
      const changes = [
        { field: "importedContacts", from: null, to: created },
        { field: "updatedContacts", from: null, to: updated },
        { field: "skippedRows", from: null, to: mapped.skipped.length },
      ].filter((c) => c.to > 0);
      await this.audit?.record(db, tenantId, { entityType: "import", action: "contacts_csv", changes });
    }
    return { created, updated, skipped: mapped.skipped };
  }

  /**
   * Customer typeahead for the invoice form: the tenant's own contacts
   * first (name contains / IČO starts with), then ARES — an exact IČO
   * lookup (cached, via `aresLookup`) when the query is 8 digits, otherwise
   * a name search once the query is long enough to be meaningful. ARES
   * subjects already saved as contacts are dropped from the ARES half, so
   * the same company never appears twice. An ARES outage degrades to
   * "contacts only" rather than failing the whole typeahead.
   */
  async search(
    db: TenantDb,
    rawQuery: string,
    registry: CompanyRegistry | "seller" = "auto",
    part: RegistryPart = "all",
    customerCountry?: string | null,
  ): Promise<{ contacts: (typeof schema.contacts.$inferSelect)[]; ares: AresContactPrefill[] }> {
    const q = rawQuery.trim().slice(0, 120);
    if (q.length < 2) {
      return { contacts: [], ares: [] };
    }
    // LIKE wildcards in user input are matched literally.
    const escaped = q.replace(/[\\%_]/g, (c) => `\\${c}`);

    const contacts = await db
      .select()
      .from(schema.contacts)
      .where(
        or(
          ilike(schema.contacts.legalName, `%${escaped}%`),
          like(schema.contacts.ico, `${escaped}%`),
          ilike(schema.contacts.dic, `${escaped.replace(/\s/g, "")}%`),
        ),
      )
      .orderBy(desc(schema.contacts.isStarred), asc(schema.contacts.legalName))
      .limit(8);

    let picked: CompanyRegistry;
    let country = customerCountry ?? null;
    if (registry === "seller") {
      const [tenant] = await db.select({ country: schema.tenants.country }).from(schema.tenants).limit(1);
      country = tenantTaxCountry(tenant);
      picked = sellerSearchRegistry(country);
    } else {
      picked = registry;
    }
    const ares = picked === "none" ? [] : await this.registrySearch(q, picked, part, country);

    const known = new Set(contacts.flatMap((c) => [c.ico, c.dic]).filter(Boolean));
    return { contacts, ares: ares.filter((a) => !known.has(a.ico || a.dic)) };
  }

  /**
   * Company registers only (no contacts), cached for an hour and shared
   * across tenants because the data is public. Never throws: an outage
   * means no hits. Also behind the public company lookup
   * (`v1/public/company-lookup`), so keep it free of tenant data.
   * `part` splits off the slow RPO name search (see `RegistryPart`).
   * `country` narrows a name typed into "EU" to that country's companies.
   */
  async registrySearch(
    rawQuery: string,
    registry: CompanyRegistry = "auto",
    part: RegistryPart = "all",
    country?: string | null,
  ): Promise<AresContactPrefill[]> {
    const q = rawQuery.trim().slice(0, 120);
    if (q.length < 2 || registry === "none") return [];
    const euCountry = registry === "EU" && country && /^[A-Za-z]{2}$/.test(country) && isEuCountry(country.toUpperCase()) ? country.toUpperCase() : null;
    if (part === "all") {
      const [fast, slow] = await Promise.all([this.registrySearch(q, registry, "fast", euCountry), this.registrySearch(q, registry, "slow", euCountry)]);
      return [...fast, ...slow];
    }
    if (part === "slow" && !hasSlowPart(q, registry)) return [];
    const cacheKey = `${part}:${registry}:${euCountry ?? ""}:${q.toLowerCase()}`;
    const cached = this.registryHits.get(cacheKey);
    if (cached && cached.at > Date.now() - REGISTRY_SEARCH_TTL_MS) return cached.hits;
    try {
      const hits =
        part === "slow"
          ? await this.skNameSearch(q, 3)
          : await this.fastRegistrySearch(q, registry, euCountry);
      // A timeout or outage throws past this line, so it is never cached as "no hits".
      this.rememberRegistryHits(cacheKey, hits);
      return hits;
    } catch {
      return [];
    }
  }

  private async fastRegistrySearch(q: string, registry: CompanyRegistry, euCountry: string | null = null): Promise<AresContactPrefill[]> {
    const foreign = await this.foreignLookup(q, registry, euCountry);
    if (foreign) return foreign;
    if (/^\d{8}$/.test(q) || (registry === "SK" && /^\d{6,8}$/.test(q))) {
      const hit = await this.findByIco(q.padStart(8, "0"), registry === "SK" ? "SK" : "CZ");
      return hit ? [hit] : [];
    }
    if (registry === "SK") return this.skNameSearch(q, 6);
    // "auto" and "CZ" ask ARES here; RPO is the slow half.
    if (q.length >= 3 && !/^\d+$/.test(q)) {
      return (await searchSubjectsTypeahead(q, { limit: 6, pool: this.aresPool })).map(mapAresSubjectToContactPrefill);
    }
    return [];
  }

  /**
   * Slovak companies by name: the local RPO copy when it is current (a few
   * ms), live RPO otherwise (3-9 s). A failed local query is not a reason to
   * wait for RPO: registrySearch turns it into "no hits, not remembered".
   */
  private async skNameSearch(q: string, limit: number): Promise<AresContactPrefill[]> {
    const local = this.skCompanies ? await this.skCompanies.search(q, limit) : undefined;
    const subjects = local ?? (await searchRpoSubjects(q, { limit, timeoutMs: RPO_TIMEOUT_MS }));
    return subjects.map(mapRpoSubjectToContactPrefill);
  }

  /**
   * One IČO in the home registers. CZ and SK IČOs share the format, so the
   * other register is the fallback, asked only when the first one does not
   * know the number (or is down). ARES answers in a fraction of a second and
   * RPO in several, so a Czech company never waits for RPO.
   */
  private async findByIco(ico: string, first: "CZ" | "SK"): Promise<AresContactPrefill | null> {
    const cz = () => this.aresSubject(ico).then((s) => (s ? mapAresSubjectToContactPrefill(s) : null), () => null);
    const sk = () => this.rpoLookup(ico).catch(() => null);
    return first === "SK" ? ((await sk()) ?? (await cz())) : ((await cz()) ?? (await sk()));
  }

  /**
   * VAT registration of a DIČ / EU VAT number: the CZ register of VAT
   * payers (ADIS) for CZ, VIES elsewhere. Cached in memory (6 h for an
   * answer, 10 min for "unknown" so an outage is retried soon). Never throws.
   */
  async vatCheck(rawVatId: string): Promise<VatPayerCheck | null> {
    const key = rawVatId.replace(/[\s.-]/g, "").toUpperCase().slice(0, 20);
    if (!key) return null;
    const cached = this.vatChecks.get(key);
    const ttl = cached?.check?.state === "unknown" ? VAT_CHECK_RETRY_MS : VAT_CHECK_TTL_MS;
    if (cached && cached.at > Date.now() - ttl) return cached.check;
    const check = await checkVatPayer(key, { timeoutMs: 6000 }).catch(() => null);
    if (this.vatChecks.size >= REGISTRY_SEARCH_MAX) {
      const oldest = this.vatChecks.keys().next().value;
      if (oldest !== undefined) this.vatChecks.delete(oldest);
    }
    this.vatChecks.set(key, { at: Date.now(), check });
    return check;
  }

  /**
   * "Načíst z registru" for one IČO: the register of the given country
   * first (RPO for SK, ARES otherwise; the other one as a fallback, since
   * CZ and SK IČOs share the format). 404 when neither knows it.
   */
  async lookupById(ico: string, country?: string | null, transient = false): Promise<AresContactPrefill> {
    if ((country ?? "").toUpperCase() !== "SK") return this.aresLookup(ico, transient);
    const sk = await this.rpoLookup(ico, transient).catch(() => null);
    if (sk) return sk;
    // ARES only: aresLookup's own RPO fallback would ask RPO a second time.
    const cz = await this.aresSubject(ico, transient);
    if (cz) return mapAresSubjectToContactPrefill(cz);
    throw new NotFoundException(transient ? "registry_not_found" : `No ARES/RPO subject found for IČO "${ico}"`);
  }

  /**
   * Registers outside CZ/SK. A VAT number with a country prefix
   * ("IT00488410010", "DE…") always goes to VIES; otherwise the picked
   * register decides. Returns null when the CZ/SK path should handle it.
   */
  private async foreignLookup(q: string, registry: CompanyRegistry, euCountry: string | null = null): Promise<AresContactPrefill[] | null> {
    const vat = parseVatId(q);
    const czSkVat = vat && (vat.country === "CZ" || vat.country === "SK");
    let hits: RegistryHit[] | null = null;
    // VIES says EL for Greece, the register list GR.
    if (vat && !czSkVat && (registry === "auto" || registry === "EU" || registry === vat.country || (registry === "GR" && vat.country === "EL"))) {
      hits = vat.country === "PL" ? await lookupPoland(vat.number) : await lookupVies(q);
    } else if (registry === "EU" && vat) {
      hits = await lookupVies(q);
    } else if (registry === "EU") {
      // VIES has no name search, and ARES / RPO know no Irish or Dutch company: the LEI index does.
      hits = q.length >= 3 && !/^\d+$/.test(q) ? await searchGleif(q, euCountry) : [];
    } else if (registry === "FR") {
      hits = q.length >= 3 ? await searchFrance(q) : [];
    } else if (registry === "NO") {
      hits = q.length >= 3 ? await searchNorway(q) : [];
    } else if (registry === "PL") {
      hits = await lookupPoland(q);
    } else if (registry === "FI") {
      hits = q.length >= 3 ? await searchFinland(q) : [];
    } else if (registry === "DK") {
      hits = q.length >= 3 ? await searchDenmark(q) : [];
    } else if (registry === "CH") {
      hits = q.length >= 3 ? await searchSwitzerland(q) : [];
    } else if (registry === "GB") {
      hits = q.length >= 2 ? ((await searchCompaniesHouse(q, process.env.COMPANIES_HOUSE_API_KEY)) ?? (await searchGleif(q, "GB"))) : [];
    } else if (GLEIF_COUNTRIES.has(registry)) {
      hits = q.length >= 3 ? await searchGleif(q, registry) : [];
    } else if ((COUNTRY_REGISTERS as readonly string[]).includes(registry)) {
      hits = await searchCountryRegister(registry as CountryRegister, q, countryRegisterKeys());
    } else if (registry === "WORLD") {
      hits = q.length >= 3 ? await searchGleif(q) : [];
    }
    return hits ? hits.map(mapRegistryHitToContactPrefill) : null;
  }

  /**
   * Street / city / PSČ suggestions: the Czech address register (RÚIAN via
   * ARES) for CZ, OpenStreetMap (Photon) elsewhere. Failures mean no suggestions.
   */
  async searchAddresses(rawQuery: string, rawCountry = "CZ"): Promise<{ street: string; city: string; postalCode: string; label: string }[]> {
    const q = rawQuery.trim().slice(0, 120);
    const country = /^[A-Za-z]{2}$/.test(rawCountry) ? rawCountry.toUpperCase() : "CZ";
    if (q.length < 3 || /^\d+$/.test(q)) return [];
    try {
      return country === "CZ" ? await searchAddresses(q, { limit: 8 }) : await searchWorldAddresses(q, country, 8);
    } catch {
      return [];
    }
  }

  async update(db: TenantDb, id: string, dto: UpdateContactDto) {
    const { aresVerified, ...fields } = dto;
    // A new country changes the rules for the IDs already saved (a PL
    // customer's NIP gets its prefix), so they are checked again then too.
    if (fields.ico || fields.dic || fields.addressCountry) {
      const [current] = await db
        .select({ addressCountry: schema.contacts.addressCountry, ico: schema.contacts.ico, dic: schema.contacts.dic })
        .from(schema.contacts)
        .where(eq(schema.contacts.id, id))
        .limit(1);
      const countryChanged = Boolean(fields.addressCountry) && fields.addressCountry !== current?.addressCountry;
      const ico = fields.ico !== undefined ? fields.ico : countryChanged ? current?.ico : undefined;
      const dic = fields.dic !== undefined ? fields.dic : countryChanged ? current?.dic : undefined;
      const ids = checkContactIds(fields.addressCountry ?? current?.addressCountry, { ico, dic });
      if (!ids.ok) throw new BadRequestException({ error: "invalid_tax_id", field: ids.invalid });
      if (ico !== undefined) fields.ico = ids.ico;
      if (dic !== undefined) fields.dic = ids.dic;
    }
    if (fields.ico) {
      // Keep "one contact per IČO per tenant" when the IČO is edited.
      const [clash] = await db.select({ id: schema.contacts.id }).from(schema.contacts).where(eq(schema.contacts.ico, fields.ico)).limit(1);
      if (clash && clash.id !== id) throw new ConflictException({ error: "ico_taken", contactId: clash.id });
    }
    const [before] = await db.select().from(schema.contacts).where(eq(schema.contacts.id, id)).limit(1);
    const set: Record<string, unknown> = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));
    if (fields.taxIds) set.taxIds = mergeEinvoiceIds(before?.taxIds, fields.taxIds, fields.addressCountry ?? before?.addressCountry);
    if (before) await assertContactWrite(db, before.tenantId, fields, before);
    const [row] = await db
      .update(schema.contacts)
      .set({
        ...set,
        ...(aresVerified !== undefined && { aresVerifiedAt: aresVerified ? new Date() : null }),
        updatedAt: new Date(),
      })
      .where(eq(schema.contacts.id, id))
      .returning();
    if (!row) throw new NotFoundException(`Contact ${id} not found`);
    const changes = before ? (this.audit?.diff(before as Record<string, unknown>, set) ?? []) : [];
    if (changes.length > 0) {
      await this.audit?.record(db, row.tenantId, { entityType: "contact", entityId: id, entityLabel: contactLabel(row.legalName), action: "updated", changes });
    }
    return row;
  }

  /**
   * "Patří" and the padlock: who the client belongs to and who else sees it
   * (with its documents, see the member_visibility policies). The owner is
   * the company owner's or the client's current owner's to change, a lock its
   * holder's (tenancy/visibility.ts); 403 `visibility_owner_only` otherwise.
   */
  async setVisibility(
    db: TenantDb,
    user: AuthenticatedUser,
    id: string,
    dto: { ownerUserId?: string | null; accessLock?: schema.AccessLockLevel | null },
  ) {
    const [before] = await db.select().from(schema.contacts).where(eq(schema.contacts.id, id)).limit(1);
    if (!before) throw new NotFoundException(`Contact ${id} not found`);
    const ownerChanges = dto.ownerUserId !== undefined && dto.ownerUserId !== before.ownerUserId;
    const lockChanges = dto.accessLock !== undefined && dto.accessLock !== before.accessLock;
    if (ownerChanges && !mayChangeContactOwner(user, before)) throw new ForbiddenException("visibility_owner_only");
    if (lockChanges && !mayChangeLock(user, { person: before.ownerUserId, accessLock: before.accessLock, accessLockUserId: before.accessLockUserId })) {
      throw new ForbiddenException("visibility_owner_only");
    }
    if (ownerChanges && dto.ownerUserId) {
      const [member] = await db
        .select({ id: schema.tenantMemberships.id })
        .from(schema.tenantMemberships)
        .where(eq(schema.tenantMemberships.userId, dto.ownerUserId))
        .limit(1);
      if (!member) throw new BadRequestException("owner_not_member");
    }
    const lock = lockChanges ? (dto.accessLock ?? null) : before.accessLock;
    // A new lock is held by whoever sets it. A client handed over keeps its
    // lock, now held by its new owner, so the lock goes where the client goes.
    let holder = lockChanges ? (lock ? user.id : null) : before.accessLockUserId;
    if (ownerChanges && lock && !lockChanges && holder === before.ownerUserId) holder = dto.ownerUserId ?? user.id;
    const set = {
      ...(ownerChanges && { ownerUserId: dto.ownerUserId ?? null }),
      ...(lock !== before.accessLock && { accessLock: lock }),
      ...(holder !== before.accessLockUserId && { accessLockUserId: holder }),
    };
    const changes = (Object.keys(set) as (keyof typeof set)[]).map((field) => ({ field, from: before[field], to: set[field] }));
    if (changes.length === 0) return before;
    // Hiding a client from people needs nothing more; showing it to more people needs a step-up.
    const widens = (ownerChanges && contactOwnerWidens(before, dto.ownerUserId, user.id)) || lockWidens(before.accessLock, lock);
    const stepUp = widens ? assertStepUp(user) : null;
    let row: typeof before | undefined;
    try {
      [row] = await db
        .update(schema.contacts)
        .set({ ...set, updatedAt: new Date() })
        .where(eq(schema.contacts.id, id))
        .returning();
    } catch (error) {
      throw visibilityError(error);
    }
    await this.audit?.record(db, before.tenantId, { entityType: "contact", entityId: id, entityLabel: contactLabel(before.legalName), action: "visibility_changed", changes: [...changes, ...(stepUp ? [stepUpChange(stepUp)] : [])] });
    return row ?? before;
  }

  /**
   * Invoices and recurring schedules reference contacts with ON DELETE
   * RESTRICT (documents must keep their customer), so a contact with any
   * document can't be deleted — that surfaces as 409 `contact_in_use`.
   */
  async remove(db: TenantDb, id: string): Promise<void> {
    try {
      const deleted = await db
        .delete(schema.contacts)
        .where(eq(schema.contacts.id, id))
        .returning({ id: schema.contacts.id, tenantId: schema.contacts.tenantId, name: schema.contacts.legalName });
      if (deleted.length === 0) throw new NotFoundException(`Contact ${id} not found`);
      await this.audit?.record(db, deleted[0].tenantId, { entityType: "contact", entityId: id, entityLabel: contactLabel(deleted[0].name), action: "deleted" });
    } catch (error) {
      const code = (error as { code?: string; cause?: { code?: string } }).code ?? (error as { cause?: { code?: string } }).cause?.code;
      if (code === "23503") throw new ConflictException({ error: "contact_in_use" });
      throw error;
    }
  }

  /**
   * `POST /api/v1/contacts/ares-lookup` — `apps/ai-service`'s
   * `enrich_with_ares()` (app/pipeline/voice_to_invoice.py) already calls
   * this exact path via httpx expecting it to resolve a counterparty
   * against the ARES registry (blueprint §6 step 7) and return something
   * mappable to its `AresEnrichment` model; the dashboard's own
   * "create contact from IČO" flow is the other caller.
   *
   * Cache-first: checks `ares_cache` (global, no RLS — see constructor's
   * doc comment) for a row fresher than `ARES_CACHE_TTL_MS`; on a miss (or
   * stale hit) calls ARES for real via `@faktur/cz-compliance`'s
   * `getSubjectByIco` and upserts the cache before returning. Returns
   * `null` for an unknown IČO (ARES 404) — the controller turns that into a
   * 404 response — rather than throwing, so a "not found" is
   * distinguishable from a real ARES outage (`AresApiError` propagates
   * as-is and becomes a 500, which is the honest outcome: we don't know
   * whether the IČO exists or not).
   */
  async aresLookup(ico: string, transient = false): Promise<AresContactPrefill> {
    const subject = await this.aresSubject(ico, transient);
    if (!subject) {
      // Not a Czech company – maybe a Slovak one (RPO). An RPO outage still reads as "not found".
      const sk = await this.rpoLookup(ico, transient).catch(() => null);
      if (sk) return sk;
      // A transient lookup keeps the IČO out of the error text too, so no log line carries it.
      throw new NotFoundException(transient ? "registry_not_found" : `No ARES subject found for IČO "${ico}"`);
    }
    return mapAresSubjectToContactPrefill(subject);
  }

  /**
   * ARES by IČO through `ares_cache` (see `aresLookup`); null when ARES does
   * not know it. `transient` (an encrypted contact, Důvěrný režim) may use a
   * fresh cached row but never writes one, so the lookup leaves no trace.
   */
  private async aresSubject(ico: string, transient = false): Promise<AresSubject | null> {
    const cached = await this.dbService.db
      .select()
      .from(schema.aresCache)
      .where(eq(schema.aresCache.ico, ico))
      .limit(1);

    const cachedRow = cached[0];
    const isFresh = cachedRow != null && Date.now() - cachedRow.fetchedAt.getTime() < ARES_CACHE_TTL_MS;

    let subject: AresSubject | null;
    if (isFresh) {
      subject = cachedRow.responsePayload as AresSubject;
    } else {
      subject = await getSubjectByIco(ico);

      if (subject && !transient) {
        // Upsert: a stale row gets refreshed in place; a first-ever lookup
        // inserts. `ico` is the table's primary key (drizzle/schema.ts), so
        // `onConflictDoUpdate` targeting it is race-safe against two
        // concurrent lookups for the same never-before-cached IČO.
        await this.dbService.db
          .insert(schema.aresCache)
          .values({ ico, responsePayload: subject as object, fetchedAt: new Date() })
          .onConflictDoUpdate({
            target: schema.aresCache.ico,
            set: { responsePayload: subject as object, fetchedAt: new Date() },
          });
      }
    }

    return subject;
  }

  /**
   * Slovak register by IČO; null when unknown or the company no longer
   * exists. Kept in memory like ARES rows are in `ares_cache`, since a live
   * RPO call costs seconds; an outage throws and is not remembered.
   */
  private async rpoLookup(ico: string, transient = false): Promise<AresContactPrefill | null> {
    const cached = this.rpoByIco.get(ico);
    if (cached && cached.at > Date.now() - (cached.hit ? ARES_CACHE_TTL_MS : RPO_MISS_TTL_MS)) return cached.hit;
    const hit = await this.skCompanyByIco(ico);
    if (transient) return hit;
    if (this.rpoByIco.size >= REGISTRY_SEARCH_MAX) {
      const oldest = this.rpoByIco.keys().next().value;
      if (oldest !== undefined) this.rpoByIco.delete(oldest);
    }
    this.rpoByIco.set(ico, { at: Date.now(), hit });
    return hit;
  }

  /**
   * Fastest source first. The local RPO copy is at most a day behind, so it
   * decides whether the company exists, and RÚZ only adds the DIČ (RPO does
   * not publish one). Without a usable copy RÚZ answers (~0.2 s, but weeks
   * behind RPO, so it may still list a company dissolved since), and live
   * RPO (6-9 s from the VPS) only when RÚZ does not know the IČO, e.g. a
   * company founded this quarter.
   */
  private async skCompanyByIco(ico: string): Promise<AresContactPrefill | null> {
    const ruz = () => getRuzSubjectByIco(ico, { timeoutMs: RUZ_TIMEOUT_MS });
    const indexed = this.skCompanies ? await this.skCompanies.findByIco(ico).catch(() => undefined) : undefined;
    if (indexed !== undefined) {
      if (!indexed) return null;
      return withRuzDic(mapRpoSubjectToContactPrefill(indexed), await ruz().catch(() => null));
    }
    const fromRuz = await ruz().catch(() => null);
    if (fromRuz) return mapRuzSubjectToContactPrefill(fromRuz);
    const subject = await getRpoSubjectByIco(ico, { timeoutMs: RPO_TIMEOUT_MS });
    return subject && !subject.terminatedAt ? mapRpoSubjectToContactPrefill(subject) : null;
  }
}

