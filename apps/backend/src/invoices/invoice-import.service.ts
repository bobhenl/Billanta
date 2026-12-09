import { BadRequestException, Injectable, Optional } from "@nestjs/common";
import { and, count as countRows, eq, inArray, isNotNull, ne } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "../../drizzle/schema";
import { readTableFile, TableFileError } from "../common/table-file";
import { highestImportedSequences, mapInvoiceRows, type ImportField, type ImportedContact, type ImportedInvoice, type ImportSkip, type RequiredImportField } from "./invoice-import.util";
import { describeColumns, planImport, type ImportColumn, type ImportSource } from "./invoice-import-sources";
import { numberingSuggestions, type NumberingSuggestion } from "./import-numbering";
import { saveNumberFormats } from "../tenants/number-formats";
import { bumpInvoiceSequences, loadNumberFormats } from "./invoice-numbering.util";
import { computeInvoiceTotal, round2 } from "./invoice-total.util";
import {
  BitfakturaError,
  fetchBitfakturaClients,
  fetchBitfakturaDepartments,
  fetchBitfakturaInvoices,
  fetchBitfakturaPdf,
  mapBitfakturaClients,
  mapBitfakturaInvoices,
  mapBitfakturaSeller,
  type ImportedBusinessDetails,
} from "./bitfaktura-import";
import { connectFakturoid, fetchFakturoidData, FakturoidError, mapFakturoidAccount, mapFakturoidInvoices, mapFakturoidSubjects, type FakturoidOptions } from "./fakturoid-import";
import { MAX_ATTACHMENT_BYTES } from "./invoice-attachments.service";
import { getCnbDay, type CnbDay } from "../exports/cnb-rates";
import { getHomeRateDay } from "../exports/home-rates";
import { rateModeOf } from "./exchange-rate-mode";
import type { HomeCurrency } from "@faktur/cz-compliance";
import { tenantHomeCurrency, tenantHomeCurrencyOf, tenantTaxCountry } from "../tenants/home-currency";
import { AuditService } from "../audit/audit.service";
import { WelcomeTrialService } from "../billing/welcome-trial.service";
import { buyerSnapshotFromImport } from "./party-snapshot";
import { guestBusinessFill, mapGuestInvoices, newestSupplier, type GuestBusinessFill } from "./guest-import";
import type { GuestInvoiceInput } from "../guest-invoices/guest-invoices.service";

type TenantDb = PostgresJsDatabase<typeof schema>;

const MAX_IMPORT_INVOICES = 5000;

export interface InvoiceImportResult {
  dryRun: boolean;
  invoices: number;
  contactsCreated: number;
  contactsMatched: number;
  byStatus: Record<"issued" | "paid" | "cancelled", number>;
  totals: Record<string, number>;
  dateFrom: string | null;
  dateTo: string | null;
  skipped: ImportSkip[];
  preview: { number: string; customer: string; issueDate: string; total: number; currency: string; status: string }[];
  /** API imports only: original PDFs stored as archive attachments, and how many could not be fetched. */
  originalPdfs?: { archived: number; missing: number };
  /** API imports only: what the source returned, so the preview can show nothing went missing. */
  source?: { invoices: number; contacts: number };
  /** API imports only: empty business-detail fields filled from the source (or that would be, on a preview). */
  businessFilled?: (keyof ImportedBusinessDetails)[];
  /** API imports only, when the invoices come from more than one supplier IČO: who issued how many. */
  sellers?: ImportSeller[];
  /** API imports only, after a real run: the newest imported invoice shows other supplier details than the profile. */
  sellerUpdate?: SellerProfileUpdate;
  /** File imports: the tool the file looks like an export of (null = not recognised). */
  detectedSource?: ImportSource | null;
  /** File imports: each column, the field it is read as, and sample values. */
  columns?: ImportColumn[];
  /** File previews only: required fields no column maps to. Nothing else is filled; the user maps columns first. */
  mappingRequired?: RequiredImportField[];
  /** Imported numbers our numbering would not continue: the pattern they are written in, per type. */
  numbering?: NumberingSuggestion[];
  /** After a real run with `adoptNumbering`: the types whose number pattern was switched. */
  numberingAdopted?: NumberingSuggestion["documentType"][];
}

export interface FileImportOptions {
  /** The field per column, as fixed by the user in the preview; default = guessed from the header. */
  mapping?: (ImportField | null)[] | null;
  /** Switch the number pattern to the one the imported numbers use (see `numbering`). */
  adoptNumbering?: boolean;
}

const emptyResult = (dryRun: boolean): InvoiceImportResult => ({
  dryRun,
  invoices: 0,
  contactsCreated: 0,
  contactsMatched: 0,
  byStatus: { issued: 0, paid: 0, cancelled: 0 },
  totals: {},
  dateFrom: null,
  dateTo: null,
  skipped: [],
  preview: [],
});

export interface ImportSeller {
  ico: string;
  name: string | null;
  invoices: number;
}

export interface SellerProfileUpdate {
  invoiceNumber: string;
  issueDate: string;
  changes: { field: "name" | "dic" | "address"; from: string | null; to: string }[];
  /** Ready for `PATCH /tenants/me` (UpdateTenantDto keys); applied only when the owner clicks. */
  patch: Record<string, string | null>;
}

type ProfileRow = {
  ico: string | null;
  companyName: string;
  legalName: string;
  dic: string | null;
  addressStreet: string | null;
  addressCity: string | null;
  addressPostalCode: string | null;
  addressCountry: string;
};

/** Supplier IČOs across the source invoices, most invoices first; empty when there is at most one. */
export function distinctSellers(invoices: ImportedInvoice[]): ImportSeller[] {
  const by = new Map<string, ImportSeller>();
  for (const inv of invoices) {
    const ico = inv.sellerSnapshot?.ico;
    if (!ico) continue;
    const entry = by.get(ico) ?? { ico, name: inv.sellerSnapshot?.legalName ?? null, invoices: 0 };
    entry.invoices++;
    by.set(ico, entry);
  }
  return by.size > 1 ? [...by.values()].sort((a, b) => b.invoices - a.invoices || a.ico.localeCompare(b.ico)) : [];
}

const same = (a: string | null | undefined, b: string | null | undefined) => (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();
const oneLine = (...parts: (string | null | undefined)[]) => parts.filter((p) => p && p.trim()).join(", ") || null;

/**
 * What the newest imported invoice says about the supplier that the company
 * profile says differently: name, DIČ, address (as a whole). Null when they
 * agree, or when that invoice is of another IČO (another company, not a move).
 */
export function sellerProfileUpdate(current: ProfileRow, newest: ImportedInvoice | undefined): SellerProfileUpdate | null {
  const snap = newest?.sellerSnapshot;
  if (!newest || !snap) return null;
  if (snap.ico && current.ico && snap.ico !== current.ico) return null;
  const changes: SellerProfileUpdate["changes"] = [];
  const patch: SellerProfileUpdate["patch"] = {};
  const name = snap.legalName?.trim().slice(0, 200);
  if (name && (!same(name, current.legalName) || !same(name, current.companyName))) {
    changes.push({ field: "name", from: current.legalName || null, to: name });
    patch.legal_name = name;
    patch.company_name = name;
  }
  if (snap.dic && /^[A-Z]{2}\d{8,10}$/.test(snap.dic) && snap.dic !== current.dic) {
    changes.push({ field: "dic", from: current.dic, to: snap.dic });
    patch.dic = snap.dic;
  }
  const street = snap.addressStreet?.trim();
  const city = snap.addressCity?.trim();
  const zip = snap.addressPostalCode?.trim() || null;
  const country = snap.addressCountry ?? current.addressCountry;
  if (street && city && !street.includes("@")) {
    const moved = !same(street, current.addressStreet) || !same(city, current.addressCity) || !same(zip, current.addressPostalCode) || country !== current.addressCountry;
    if (moved) {
      changes.push({ field: "address", from: oneLine(current.addressStreet, current.addressPostalCode, current.addressCity), to: oneLine(street, zip, city)! });
      Object.assign(patch, { address_street: street.slice(0, 200), address_city: city.slice(0, 100), address_postal_code: zip?.slice(0, 10) ?? null, address_country: country });
    }
  }
  if (changes.length === 0) return null;
  return { invoiceNumber: newest.invoiceNumber, issueDate: newest.issueDate.toISOString().slice(0, 10), changes, patch };
}

type BusinessRow = { [K in keyof ImportedBusinessDetails]-?: string | null };

/**
 * What the source may fill in the business details: only fields still empty, and the
 * address only as a whole, so a half-typed address is never mixed with another one.
 */
export function businessFill(current: BusinessRow, from: ImportedBusinessDetails | null): ImportedBusinessDetails {
  if (!from) return {};
  const out: ImportedBusinessDetails = {};
  if (from.ico && !current.ico) out.ico = from.ico;
  if (from.dic && !current.dic) out.dic = from.dic;
  if (from.registryNote && !current.registryNote) out.registryNote = from.registryNote;
  if (from.addressStreet && !current.addressStreet && !current.addressCity && !current.addressPostalCode) {
    out.addressStreet = from.addressStreet;
    out.addressCity = from.addressCity;
    if (from.addressPostalCode) out.addressPostalCode = from.addressPostalCode;
    out.addressCountry = from.addressCountry;
  }
  return out;
}

/**
 * A CSV row's buyer as a snapshot: only the columns that are filled, so a
 * column the file lacks falls back to the contact. The country defaults to CZ
 * in the mapper, so it only counts next to an actual address.
 */
export function csvBuyerSnapshot(customer: ImportedInvoice["customer"]) {
  const filled: Partial<ImportedInvoice["customer"]> = Object.fromEntries(
    Object.entries(customer).filter(([, v]) => v !== null && v !== ""),
  );
  if (!filled.addressStreet && !filled.addressCity && !filled.addressPostalCode) delete filled.addressCountry;
  return buyerSnapshotFromImport(filled);
}

/** Parallel PDF downloads; low enough not to hammer the source's API. */
const PDF_CONCURRENCY = 4;

/** The systems read over their API; also the audit action and the PDF file name suffix. */
type ApiImportSource = "bitfaktura" | "fakturoid";

/**
 * "Stěhování": brings the invoice history from another system in as
 * already-issued documents (`source = 'import'`). Nothing is sent, no
 * notifications or webhooks fire, and reminders skip them — they are a
 * record of the past, not new work. Own-format numbers bump the sequence so
 * the next invoice continues the row instead of colliding with it.
 */
/**
 * Foreign-currency documents need the home-currency rate for VAT and
 * income-tax reports: the source's own rate when it has one, else the
 * official one on the DUZP (ČNB for CZK, ECB for EUR, the home list of a
 * pack currency, home-rates.ts). A rate we looked up ourselves is stored
 * under the mode of the list it came from, with its list day; that keeps
 * the PDF's "kurz ČNB ze dne" line and the exports from treating it as
 * typed in by hand.
 */
export async function importedRate(
  inv: Pick<ImportedInvoice, "currency" | "exchangeRate" | "exchangeRateMode" | "exchangeRateDate" | "taxableSupplyDate" | "issueDate">,
  cnbDay: (date: Date) => Promise<CnbDay | null>,
  home: HomeCurrency = "CZK",
): Promise<Pick<typeof schema.invoices.$inferInsert, "exchangeRate" | "exchangeRateMode" | "exchangeRateDate">> {
  if (inv.currency === home) return { exchangeRate: null };
  if (inv.exchangeRate != null) {
    // A file's "ČNB rate" is in crowns; outside a CZK home we cannot vouch for it, so it is kept as typed.
    const mode = inv.exchangeRateMode === "cnb_daily" && home !== "CZK" ? "manual" : inv.exchangeRateMode;
    return {
      exchangeRate: String(inv.exchangeRate),
      ...(mode ? { exchangeRateMode: mode, exchangeRateDate: mode === "manual" ? null : (inv.exchangeRateDate ?? null) } : {}),
    };
  }
  // A Slovak company converts to EUR at the ECB rate of the day before, a pack company at its own list (home-rates.ts).
  if (home !== "CZK") {
    const official = await getHomeRateDay(home, inv.currency, inv.taxableSupplyDate ?? inv.issueDate);
    return official ? { exchangeRate: String(official.rate), exchangeRateMode: rateModeOf(official.source), exchangeRateDate: official.date } : { exchangeRate: null };
  }
  const day = await cnbDay(inv.taxableSupplyDate ?? inv.issueDate);
  const rate = day?.rates.get(inv.currency.toUpperCase())?.rate ?? null;
  if (rate === null) return { exchangeRate: null };
  return { exchangeRate: String(rate), exchangeRateMode: "cnb_daily", exchangeRateDate: day!.date };
}

@Injectable()
export class InvoiceImportService {
  constructor(
    @Optional() private readonly audit?: AuditService,
    @Optional() private readonly welcomeTrial?: WelcomeTrialService,
  ) {}

  /**
   * A CSV or .xlsx export of another tool. The preview says which tool it
   * looks like and how each column is read; when a required column is not
   * recognised it returns `mappingRequired` instead of failing, so the user
   * can point the columns at fields and preview again with `mapping`.
   */
  async importCsv(db: TenantDb, tenantId: string, buffer: Buffer, dryRun: boolean, options: FileImportOptions = {}): Promise<InvoiceImportResult> {
    let rows: string[][];
    try {
      rows = readTableFile(buffer);
    } catch (error) {
      if (error instanceof TableFileError) throw new BadRequestException({ error: error.code });
      throw error;
    }
    const plan = planImport(rows, options.mapping);
    const described = { detectedSource: plan.source, columns: describeColumns(rows, plan.columns) };
    if (plan.missing.length > 0) {
      if (!dryRun || rows.length < 2) throw new BadRequestException({ error: "unknown_columns", missing: plan.missing });
      return { ...emptyResult(true), ...described, mappingRequired: plan.missing };
    }
    // A row without a currency or country is in the company's own (an Australian
    // company's customers are Australian and its invoices in AUD by default).
    const [tenant] = await db.select({ country: schema.tenants.country }).from(schema.tenants).where(eq(schema.tenants.id, tenantId));
    const defaults = { country: tenantTaxCountry(tenant), currency: tenantHomeCurrencyOf(tenant) };
    let mapped: ReturnType<typeof mapInvoiceRows>;
    try {
      mapped = mapInvoiceRows(rows, plan.columns, defaults, { lineTax: plan.lineTax });
    } catch {
      throw new BadRequestException({ error: "unknown_columns" });
    }
    const result = await this.importMapped(db, tenantId, mapped, dryRun, undefined, [], options.adoptNumbering ?? false);
    await this.logImport(db, tenantId, "csv", result);
    return { ...result, ...described };
  }

  /**
   * One Historie změn line per import run that brought something in: what
   * came across and which empty business details were filled. Previews and
   * runs that found only duplicates leave no entry.
   */
  private async logImport(
    db: TenantDb,
    tenantId: string,
    source: "csv" | "guest" | ApiImportSource,
    result: InvoiceImportResult,
    filled: ImportedBusinessDetails | GuestBusinessFill = {},
  ) {
    if (result.dryRun) return;
    const filledFields = Object.entries(filled).filter(([, value]) => value);
    if (!result.invoices && !result.contactsCreated && filledFields.length === 0) return;
    const changes: schema.AuditChange[] = [];
    const count = (field: string, n: number | undefined) => {
      if (n) changes.push({ field, from: null, to: n });
    };
    count("importedInvoices", result.invoices);
    count("importedContacts", result.contactsCreated);
    count("archivedPdfs", result.originalPdfs?.archived);
    count("skippedRows", result.skipped?.length);
    for (const [field, value] of filledFields) changes.push({ field, from: null, to: value });
    await this.audit?.record(db, tenantId, { entityType: "import", action: source, changes });
  }

  /**
   * The invoices the user made as a guest on `/create-invoice`, sent from
   * their browser right after signup. They come in as issued history, the
   * customers as contacts, empty company details are filled from the newest
   * supplier block, and numbering continues after the last guest number
   * (the guest pattern is adopted only while the company has issued nothing
   * of that type itself).
   */
  async importFromGuest(db: TenantDb, tenantId: string, inputs: GuestInvoiceInput[]): Promise<InvoiceImportResult> {
    const [tenant] = await db
      .select({
        ico: schema.tenants.ico,
        dic: schema.tenants.dic,
        addressStreet: schema.tenants.addressStreet,
        addressCity: schema.tenants.addressCity,
        addressPostalCode: schema.tenants.addressPostalCode,
        addressCountry: schema.tenants.addressCountry,
        email: schema.tenants.email,
        phone: schema.tenants.phone,
        bankAccountNumber: schema.tenants.bankAccountNumber,
        bankAccountBankCode: schema.tenants.bankAccountBankCode,
        bankAccountIban: schema.tenants.bankAccountIban,
      })
      .from(schema.tenants)
      .where(eq(schema.tenants.id, tenantId));
    const fill = tenant ? guestBusinessFill(tenant, newestSupplier(inputs)) : {};
    if (Object.keys(fill).length > 0) {
      await db
        .update(schema.tenants)
        .set({ ...fill, updatedAt: new Date() })
        .where(eq(schema.tenants.id, tenantId));
    }
    const result = await this.importMapped(db, tenantId, mapGuestInvoices(inputs, tenant?.addressCountry ?? "CZ"), false, undefined, [], "unused");
    await this.logImport(db, tenantId, "guest", result, fill);
    return result;
  }

  /** Reads the history over the BitFaktura API with the user's token (used for this request only, never stored). */
  async importFromBitfaktura(
    db: TenantDb,
    tenantId: string,
    account: string,
    apiToken: string,
    dryRun: boolean,
    fetcher?: Parameters<typeof fetchBitfakturaInvoices>[2],
    /** Import only the invoices this supplier IČO issued (an account shared by several businesses). */
    onlySellerIco?: string,
  ): Promise<InvoiceImportResult> {
    let source: Awaited<ReturnType<typeof fetchBitfakturaInvoices>>;
    let clients: Awaited<ReturnType<typeof fetchBitfakturaClients>>;
    try {
      source = await fetchBitfakturaInvoices(account, apiToken, fetcher);
      clients = await fetchBitfakturaClients(account, apiToken, fetcher);
    } catch (error) {
      if (error instanceof BitfakturaError) throw new BadRequestException({ error: error.code });
      throw error;
    }
    // Nice to have: without the seller profile the invoices still come across.
    const seller = mapBitfakturaSeller(await fetchBitfakturaDepartments(account, apiToken, fetcher).catch(() => []));
    return this.importFromApi(db, tenantId, {
      source: "bitfaktura",
      dryRun,
      onlySellerIco,
      counts: { invoices: source.length, contacts: clients.length },
      mapped: mapBitfakturaInvoices(source),
      contacts: mapBitfakturaClients(clients),
      seller,
      fetchPdf: (sourceId) => fetchBitfakturaPdf(account, apiToken, sourceId, MAX_ATTACHMENT_BYTES, fetcher),
    });
  }

  /**
   * Reads the history over the Fakturoid API with the user's Client ID and
   * secret. They and the access token they buy live only in this request.
   */
  async importFromFakturoid(
    db: TenantDb,
    tenantId: string,
    credentials: { clientId: string; clientSecret: string; account?: string },
    dryRun: boolean,
    options?: FakturoidOptions,
    onlySellerIco?: string,
  ): Promise<InvoiceImportResult> {
    let conn: Awaited<ReturnType<typeof connectFakturoid>>;
    let data: Awaited<ReturnType<typeof fetchFakturoidData>>;
    try {
      conn = await connectFakturoid(credentials, options);
      data = await fetchFakturoidData(conn);
    } catch (error) {
      if (error instanceof FakturoidError) throw new BadRequestException({ error: error.code });
      throw error;
    }
    return this.importFromApi(db, tenantId, {
      source: "fakturoid",
      dryRun,
      onlySellerIco,
      counts: { invoices: data.invoices.length, contacts: data.subjects.length },
      mapped: mapFakturoidInvoices(data.invoices, data.account?.currency),
      contacts: mapFakturoidSubjects(data.subjects),
      seller: mapFakturoidAccount(data.account),
      fetchPdf: (sourceId) => conn.pdf(sourceId, MAX_ATTACHMENT_BYTES),
    });
  }

  /**
   * What every API import does once the source is read: write the mapped
   * invoices and contacts, fill empty business details, archive the original
   * PDFs and offer the newest supplier details.
   */
  private async importFromApi(
    db: TenantDb,
    tenantId: string,
    run: {
      source: ApiImportSource;
      dryRun: boolean;
      onlySellerIco?: string;
      counts: { invoices: number; contacts: number };
      mapped: { invoices: ImportedInvoice[]; skipped: ImportSkip[] };
      contacts: ImportedContact[];
      seller: ImportedBusinessDetails | null;
      fetchPdf: (sourceId: number) => Promise<Buffer | null>;
    },
  ): Promise<InvoiceImportResult> {
    const { mapped, dryRun, onlySellerIco } = run;
    const created: { invoice: ImportedInvoice; id: string }[] = [];
    // Several suppliers in one account: say so, and import one of them only on request.
    // Companies are never created from this; the user picks which one this is.
    const sellers = distinctSellers(mapped.invoices);
    if (onlySellerIco) {
      const own = mapped.invoices.filter((inv) => inv.sellerSnapshot?.ico === onlySellerIco);
      const other = mapped.invoices.filter((inv) => inv.sellerSnapshot?.ico !== onlySellerIco);
      mapped.invoices = own;
      mapped.skipped.push(...other.map((inv) => ({ line: inv.line, number: inv.invoiceNumber, reason: "other_seller" as const })));
    }
    const result = await this.importMapped(db, tenantId, mapped, dryRun, (invoice, id) => created.push({ invoice, id }), run.contacts);
    result.source = run.counts;
    if (sellers.length > 0) result.sellers = sellers;
    const [tenant] = await db
      .select({
        companyName: schema.tenants.companyName,
        legalName: schema.tenants.legalName,
        ico: schema.tenants.ico,
        dic: schema.tenants.dic,
        registryNote: schema.tenants.registryNote,
        addressStreet: schema.tenants.addressStreet,
        addressCity: schema.tenants.addressCity,
        addressPostalCode: schema.tenants.addressPostalCode,
        addressCountry: schema.tenants.addressCountry,
      })
      .from(schema.tenants)
      .where(eq(schema.tenants.id, tenantId));
    const fill = tenant ? businessFill(tenant, run.seller) : {};
    result.businessFilled = Object.keys(fill) as (keyof ImportedBusinessDetails)[];
    if (dryRun) return result;
    if (result.businessFilled.length > 0) {
      await db
        .update(schema.tenants)
        .set({ ...fill, updatedAt: new Date() })
        .where(eq(schema.tenants.id, tenantId));
    }
    // The first IČO starts the welcome trial; imported supplier accounts are
    // checked against other trial companies (billing/welcome-trial.ts).
    await this.welcomeTrial?.onCompanyChanged(db, tenantId, Boolean(fill.ico));

    // Archive copy of what the customer received. Not e-mailed again and not
    // shown in the portal; the invoice data itself stays as imported.
    const originalPdfs = { archived: 0, missing: 0 };
    const queue = [...created];
    const worker = async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        const pdf = next.invoice.sourceId ? await run.fetchPdf(next.invoice.sourceId) : null;
        if (!pdf) {
          originalPdfs.missing++;
          continue;
        }
        await db.insert(schema.invoiceAttachments).values({
          tenantId,
          invoiceId: next.id,
          filename: `${next.invoice.invoiceNumber.replace(/[\\/:*?"<>|]/g, "-")}-${run.source}.pdf`,
          mime: "application/pdf",
          sizeBytes: pdf.length,
          data: pdf.toString("base64"),
          sendWithEmail: false,
          showInPortal: false,
        });
        originalPdfs.archived++;
      }
    };
    await Promise.all(Array.from({ length: PDF_CONCURRENCY }, worker));
    const done: InvoiceImportResult = { ...result, originalPdfs };
    // Compared with the profile as it stands after the fill above.
    const newest = created.reduce<ImportedInvoice | undefined>((a, { invoice }) => (!a || invoice.issueDate >= a.issueDate ? invoice : a), undefined);
    const update = tenant ? sellerProfileUpdate({ ...tenant, ...fill }, newest) : null;
    if (update) done.sellerUpdate = update;
    await this.logImport(db, tenantId, run.source, done, fill);
    return done;
  }

  private async importMapped(
    db: TenantDb,
    tenantId: string,
    mapped: { invoices: ImportedInvoice[]; skipped: ImportSkip[] },
    dryRun: boolean,
    onCreated?: (invoice: ImportedInvoice, id: string) => void,
    /** Contacts from the source's address book, also those never invoiced. */
    contacts: ImportedContact[] = [],
    /** `"unused"`: only for types the company has issued nothing in yet. */
    adoptNumbering: boolean | "unused" = false,
  ): Promise<InvoiceImportResult> {
    if (mapped.invoices.length > MAX_IMPORT_INVOICES || contacts.length > MAX_IMPORT_INVOICES) throw new BadRequestException({ error: "too_many_rows" });

    const skipped = [...mapped.skipped];
    const numbers = mapped.invoices.map((i) => i.invoiceNumber);
    const taken = new Set<string>();
    for (let i = 0; i < numbers.length; i += 500) {
      const rows = await db
        .select({ number: schema.invoices.invoiceNumber })
        .from(schema.invoices)
        .where(inArray(schema.invoices.invoiceNumber, numbers.slice(i, i + 500)));
      rows.forEach((r) => r.number && taken.add(r.number));
    }
    const invoices = mapped.invoices.filter((inv) => {
      if (!taken.has(inv.invoiceNumber)) return true;
      skipped.push({ line: inv.line, number: inv.invoiceNumber, reason: "already_exists" });
      return false;
    });
    skipped.sort((a, b) => a.line - b.line);

    const existing = await db.select({ id: schema.contacts.id, ico: schema.contacts.ico, legalName: schema.contacts.legalName }).from(schema.contacts);
    const byIco = new Map(existing.filter((c) => c.ico).map((c) => [c.ico!, c.id]));
    const byName = new Map(existing.map((c) => [c.legalName.trim().toLowerCase(), c.id]));
    const findContact = (c: ImportedInvoice["customer"]) => (c.ico ? byIco.get(c.ico) : undefined) ?? byName.get(c.legalName.toLowerCase());

    const totalOf = (inv: ImportedInvoice) =>
      computeInvoiceTotal(inv.lines.map((l) => ({ quantity: String(l.quantity), unitPrice: String(l.unitPrice), vatRate: String(l.vatRate) })));

    const result: InvoiceImportResult = { ...emptyResult(dryRun), invoices: invoices.length, skipped };
    const formats = invoices.length > 0 ? await loadNumberFormats(db, tenantId) : {};
    const suggestions = invoices.length > 0 ? await this.numberingSuggestions(db, tenantId, invoices, formats) : [];
    if (suggestions.length > 0) result.numbering = suggestions;
    const newCustomers = new Set<string>();
    const matchedCustomers = new Set<string>();
    // Names the import will create: a buyer found by name in the address book counts once,
    // the same way the write below finds it. (One IČO is already one key in newCustomers.)
    const pendingName = new Set<string>();
    const count = (c: ImportedInvoice["customer"]) => {
      const id = findContact(c);
      if (id) return matchedCustomers.add(id);
      if (pendingName.has(c.legalName.toLowerCase())) return;
      newCustomers.add(c.ico ?? c.legalName.toLowerCase());
      pendingName.add(c.legalName.toLowerCase());
    };
    contacts.forEach(count);
    for (const inv of invoices) {
      const total = totalOf(inv);
      result.byStatus[inv.status]++;
      if (inv.status !== "cancelled") result.totals[inv.currency] = round2((result.totals[inv.currency] ?? 0) + total);
      const day = inv.issueDate.toISOString().slice(0, 10);
      if (!result.dateFrom || day < result.dateFrom) result.dateFrom = day;
      if (!result.dateTo || day > result.dateTo) result.dateTo = day;
      count(inv.customer);
      if (result.preview.length < 10) {
        result.preview.push({ number: inv.invoiceNumber, customer: inv.customer.legalName, issueDate: day, total, currency: inv.currency, status: inv.status });
      }
    }
    result.contactsCreated = newCustomers.size;
    result.contactsMatched = matchedCustomers.size;
    if (dryRun || (invoices.length === 0 && newCustomers.size === 0)) return result;

    const createContact = async (c: ImportedContact) => {
      const [row] = await db
        .insert(schema.contacts)
        .values({ tenantId, ...c, ...(c.dic ? { isVatPayer: true } : {}) })
        .returning({ id: schema.contacts.id });
      if (c.ico) byIco.set(c.ico, row!.id);
      byName.set(c.legalName.toLowerCase(), row!.id);
      return row!.id;
    };

    // `db` is already the request's transaction (see TenantContextMiddleware), so
    // a failure anywhere rolls the whole import back.
    for (const c of contacts) {
      if (!findContact(c)) await createContact(c);
    }
    const home = await tenantHomeCurrency(db, tenantId);
    for (const inv of invoices) {
      const contactId = findContact(inv.customer) ?? (await createContact(inv.customer));
      const total = totalOf(inv);
      const issuedAt = inv.issueDate;
      const rate = await importedRate(inv, getCnbDay, home);
      const [created] = await db
        .insert(schema.invoices)
        .values({
          tenantId,
          contactId,
          invoiceNumber: inv.invoiceNumber,
          variableSymbol: inv.variableSymbol,
          issueDate: inv.issueDate,
          dueDate: inv.dueDate ?? inv.issueDate,
          taxableSupplyDate: inv.taxableSupplyDate,
          currency: inv.currency,
          status: inv.status,
          source: "import",
          documentType: inv.documentType,
          issuedAt,
          sentAt: issuedAt,
          noteBelow: inv.note,
          amountPaid: String(inv.status === "paid" ? total : Math.max(0, Math.min(inv.amountPaid, total))),
          paidAt: inv.paidAt,
          cancelledAt: inv.status === "cancelled" ? issuedAt : null,
          ...rate,
          internalNote: inv.internalNote ?? null,
          orderNumber: inv.orderNumber ?? null,
          buyerContactPerson: inv.buyerContactPerson ?? null,
          issuePlace: inv.issuePlace ?? null,
          issuedByName: inv.issuedByName ?? null,
          reverseCharge: inv.reverseCharge ?? false,
          reverseChargeCode: inv.reverseCharge ? inv.reverseChargeCode ?? null : null,
          constantSymbol: inv.constantSymbol ?? null,
          ...(inv.paymentMethod ? { paymentMethod: inv.paymentMethod, paymentMethodLabel: inv.paymentMethodLabel ?? null } : {}),
          ...(inv.language ? { language: inv.language } : {}),
          // The parties as the source document shows them, not as the matched
          // contact / today's company details say. CSV: the filled customer
          // columns only; no supplier columns, so no supplier snapshot.
          sellerSnapshot: inv.sellerSnapshot ?? null,
          buyerSnapshot:
            inv.buyerSnapshot !== undefined
              ? inv.buyerSnapshot
              : csvBuyerSnapshot(inv.customer),
        })
        .returning({ id: schema.invoices.id });
      onCreated?.(inv, created!.id);
      await db.insert(schema.invoiceLineItems).values(
        inv.lines.map((l, i) => ({
          tenantId,
          invoiceId: created!.id,
          description: l.description,
          quantity: String(l.quantity),
          unit: l.unit,
          unitPrice: String(l.unitPrice),
          vatRate: String(l.vatRate),
          sortOrder: i,
        })),
      );
    }
    if (invoices.length === 0) return result;
    // Continue numbering after the highest imported number per counter, read
    // with the company's own pattern (e.g. `N/MM/YYYY`) or our built-in format.
    await bumpInvoiceSequences(db, tenantId, highestImportedSequences(invoices, formats));
    const adopt = adoptNumbering === "unused" ? suggestions.filter((s) => s.existingDocuments === 0) : adoptNumbering ? suggestions : [];
    if (adopt.length > 0) {
      // Saving a pattern raises its counters past every number already written in it, the imported ones included.
      const adopted = Object.fromEntries(adopt.map((s) => [s.documentType, s.pattern]));
      const { before, after } = await saveNumberFormats(db, tenantId, { formats: adopted, nextNumbers: {} });
      const changes: schema.AuditChange[] = adopt.map((s) => ({ field: `numberFormat.${s.documentType}`, from: before[s.documentType] ?? null, to: after[s.documentType] ?? null }));
      await this.audit?.record(db, tenantId, { entityType: "tenant", entityId: tenantId, action: "number_formats_updated", changes });
      result.numberingAdopted = adopt.map((s) => s.documentType);
    }
    return result;
  }

  /** `numberingSuggestions` plus how many of the company's own documents each type already has. */
  private async numberingSuggestions(
    db: TenantDb,
    tenantId: string,
    invoices: ImportedInvoice[],
    formats: Awaited<ReturnType<typeof loadNumberFormats>>,
  ): Promise<NumberingSuggestion[]> {
    const out: NumberingSuggestion[] = [];
    for (const s of numberingSuggestions(invoices, formats)) {
      const [row] = await db
        .select({ n: countRows() })
        .from(schema.invoices)
        .where(
          and(
            eq(schema.invoices.tenantId, tenantId),
            eq(schema.invoices.documentType, s.documentType),
            ne(schema.invoices.source, "import"),
            isNotNull(schema.invoices.invoiceNumber),
          ),
        );
      out.push({ ...s, existingDocuments: Number(row?.n ?? 0) });
    }
    return out;
  }
}
