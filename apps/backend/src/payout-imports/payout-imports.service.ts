import { countryPrefsOf } from "@faktur/cz-compliance";
import { BadRequestException, ConflictException, Injectable, NotFoundException, Optional } from "@nestjs/common";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "../../drizzle/schema";
import { AuditService } from "../audit/audit.service";
import { readTableFile, TableFileError } from "../common/table-file";
import { getHomeRateDay, type HomeRate } from "../exports/home-rates";
import { rateModeOf } from "../invoices/exchange-rate-mode";
import { computeInvoiceTotal, round2 } from "../invoices/invoice-total.util";
import { tenantCountry, tenantHomeCurrencyOf, tenantTaxCountry } from "../tenants/home-currency";
import { parsePayoutTable, type PayoutSkip } from "./payout-csv";
import { buildPayoutPlan, langOf, ratesNeeded, type PlannedGroup } from "./payout-plan";
import { payoutPlatformOffered, type PayoutPlatform, type PlatformParty } from "./platforms";

type TenantDb = PostgresJsDatabase<typeof schema>;

export interface PayoutRateUsed {
  currency: string;
  /** The day asked for: the last day of the period. */
  day: string;
  rate: number | null;
  /** Day of the published list the rate comes from. */
  date: string | null;
  source: HomeRate["source"] | null;
}

export interface PayoutPreview {
  platform: PayoutPlatform;
  homeCurrency: string;
  /** Payments read from the file. */
  rows: number;
  /** Of those, already imported before (same payment id): left out of the groups. */
  alreadyImported: number;
  skipped: PayoutSkip[];
  groups: PlannedGroup[];
  rates: PayoutRateUsed[];
}

export interface PayoutCommitResult extends PayoutPreview {
  invoiceIds: string[];
  expenseIds: string[];
}

const rateKey = (currency: string, day: string) => `${currency}|${day}`;
// Noon keeps the rate day the same in any server time zone (cnb-rates reads the local day).
const rateInstant = (day: string) => new Date(`${day}T12:00:00.000Z`);
const dayDate = (day: string) => new Date(`${day}T00:00:00.000Z`);

/**
 * Payout imports from creator platforms (docs/payout-imports.md). The file
 * is parsed and planned the same way for the preview and for the import, so
 * what the user confirmed is what gets created; the client re-sends the file
 * instead of the server keeping it between the two requests.
 */
@Injectable()
export class PayoutImportsService {
  constructor(@Optional() private readonly audit?: AuditService) {}

  async preview(db: TenantDb, tenantId: string, platform: PayoutPlatform, buffer: Buffer): Promise<PayoutPreview> {
    const { preview } = await this.prepare(db, tenantId, platform, buffer);
    return preview;
  }

  async commit(db: TenantDb, tenantId: string, userId: string, platform: PayoutPlatform, buffer: Buffer): Promise<PayoutCommitResult> {
    const { preview, released, rateOf, lang } = await this.prepare(db, tenantId, platform, buffer);
    if (released.length > 0) {
      // Their drafts were deleted, so the payments may go into new ones.
      await db
        .delete(schema.payoutImportRows)
        .where(and(eq(schema.payoutImportRows.platform, platform), inArray(schema.payoutImportRows.externalId, released)));
    }

    const invoiceIds: string[] = [];
    const expenseIds: string[] = [];
    for (const group of preview.groups) {
      // Claimed first: a second upload running at the same time gets a conflict instead of duplicate drafts.
      const claimed = await db
        .insert(schema.payoutImportRows)
        .values(
          group.rowIds.map((externalId) => ({
            tenantId,
            platform,
            externalId,
            period: group.period,
            currency: group.currency,
            selfBilled: group.income?.selfBilled ?? false,
            hadDocuments: Boolean(group.income || group.expense),
          })),
        )
        .onConflictDoNothing()
        .returning({ id: schema.payoutImportRows.id });
      if (claimed.length !== group.rowIds.length) throw new ConflictException("payout_import_in_progress");

      let invoiceId: string | null = null;
      let expenseId: string | null = null;
      if (group.income) {
        const income = group.income;
        const contactId = await this.partyContact(db, tenantId, income.customer, income.customer.isPerson);
        const rate = rateOf(group.currency, income.date);
        const [invoice] = await db
          .insert(schema.invoices)
          .values({
            tenantId,
            contactId,
            currency: group.currency,
            status: "pending_review",
            source: "import",
            issueDate: dayDate(income.date),
            taxableSupplyDate: dayDate(income.date),
            dueDate: dayDate(income.date),
            // The platform has already paid it out (or credited the wallet).
            amountPaid: income.amount,
            exchangeRate: rate ? String(rate.rate) : null,
            exchangeRateMode: rate ? rateModeOf(rate.source) : null,
            exchangeRateDate: rate?.date ?? null,
            noteBelow: income.noteBelow,
            internalNote: income.note,
            needsAttention: true,
            language: lang,
            createdByUserId: userId,
          })
          .returning({ id: schema.invoices.id });
        invoiceId = invoice!.id;
        // A payer's fan payments include VAT: the line holds the base.
        const unitPrice = income.vatRate ? round2(Number(income.amount) / (1 + income.vatRate / 100)).toFixed(2) : income.amount;
        await db.insert(schema.invoiceLineItems).values({
          tenantId,
          invoiceId,
          description: income.description.slice(0, 500),
          quantity: "1",
          unitPrice,
          vatRate: income.vatRate === null ? null : String(income.vatRate),
          sortOrder: 0,
        });
        invoiceIds.push(invoiceId);
      }
      if (group.expense) {
        const expense = group.expense;
        const supplierContactId = await this.partyContact(db, tenantId, expense.supplier, false);
        const rate = rateOf(group.currency, expense.date);
        const [row] = await db
          .insert(schema.expenses)
          .values({
            tenantId,
            supplierContactId,
            supplierNameRaw: expense.supplier.legalName,
            supplierIco: expense.supplier.ico ?? null,
            description: expense.description,
            amount: expense.amount,
            vatRate: String(expense.vatRate),
            currency: group.currency,
            exchangeRate: rate ? String(rate.rate) : null,
            expenseDate: dayDate(expense.date),
            reverseCharge: expense.reverseCharge,
            // Deducted from the payout, so paid when the payout was made.
            paidAt: dayDate(expense.date),
            note: expense.note.slice(0, 2000),
            needsReview: true,
          })
          .returning({ id: schema.expenses.id });
        expenseId = row!.id;
        expenseIds.push(expenseId);
      }
      if (invoiceId || expenseId) {
        await db
          .update(schema.payoutImportRows)
          .set({ invoiceId, expenseId })
          .where(and(eq(schema.payoutImportRows.platform, platform), inArray(schema.payoutImportRows.externalId, group.rowIds)));
      }
    }

    await this.audit?.record(db, tenantId, {
      entityType: "import",
      action: `payout_${platform}`,
      changes: [{ field: "documents", from: null, to: `${invoiceIds.length} invoices, ${expenseIds.length} expenses` }],
    });
    return { ...preview, invoiceIds, expenseIds };
  }

  /** Self-billed income drafts still waiting for the platform's invoice number. */
  async pendingSelfBilled(db: TenantDb) {
    const rows = await db
      .selectDistinct({
        id: schema.invoices.id,
        platform: schema.payoutImportRows.platform,
        period: schema.payoutImportRows.period,
        currency: schema.invoices.currency,
        amount: schema.invoices.amountPaid,
        taxableSupplyDate: schema.invoices.taxableSupplyDate,
      })
      .from(schema.payoutImportRows)
      .innerJoin(schema.invoices, eq(schema.invoices.id, schema.payoutImportRows.invoiceId))
      .where(
        and(
          eq(schema.payoutImportRows.selfBilled, true),
          inArray(schema.invoices.status, ["draft", "pending_review"]),
          isNull(schema.invoices.invoiceNumber),
        ),
      )
      .orderBy(schema.payoutImportRows.period);
    return rows;
  }

  /**
   * Records a self-billed draft as the platform's invoice: its number, paid,
   * never through our own numbering, so no second invoice for the supply.
   */
  async recordSelfBilled(db: TenantDb, tenantId: string, userId: string, invoiceId: string, input: { number: string; issueDate?: Date | null }) {
    const [link] = await db
      .select({ id: schema.payoutImportRows.id })
      .from(schema.payoutImportRows)
      .where(and(eq(schema.payoutImportRows.invoiceId, invoiceId), eq(schema.payoutImportRows.selfBilled, true)))
      .limit(1);
    const [invoice] = await db.select().from(schema.invoices).where(eq(schema.invoices.id, invoiceId)).limit(1);
    if (!invoice || !link) throw new NotFoundException("payout_draft_not_found");
    if (invoice.status !== "draft" && invoice.status !== "pending_review") throw new BadRequestException("payout_draft_not_pending");

    const number = input.number.trim();
    const [taken] = await db
      .select({ id: schema.invoices.id })
      .from(schema.invoices)
      .where(eq(schema.invoices.invoiceNumber, number))
      .limit(1);
    if (taken) throw new ConflictException("invoice_number_taken");

    const lines = await db.select().from(schema.invoiceLineItems).where(eq(schema.invoiceLineItems.invoiceId, invoiceId));
    const total = round2(computeInvoiceTotal(lines, { reverseCharge: invoice.reverseCharge }));
    const now = new Date();
    const [updated] = await db
      .update(schema.invoices)
      .set({
        invoiceNumber: number,
        status: "paid",
        issueDate: input.issueDate ?? invoice.issueDate,
        issuedAt: now,
        issuedByUserId: userId,
        amountPaid: total.toFixed(2),
        paidAt: invoice.taxableSupplyDate ?? now,
        needsAttention: false,
        updatedAt: now,
      })
      .where(eq(schema.invoices.id, invoiceId))
      .returning();
    await this.audit?.record(db, tenantId, {
      entityType: "invoice",
      entityId: invoiceId,
      entityLabel: number,
      action: "self_billed_recorded",
    });
    return updated;
  }

  private async prepare(db: TenantDb, tenantId: string, platform: PayoutPlatform, buffer: Buffer) {
    const [tenant] = await db
      .select({
        country: schema.tenants.country,
        vatStatus: schema.tenants.vatStatus,
        locale: schema.tenants.defaultLocale,
        countryPrefs: schema.tenants.countryPrefs,
      })
      .from(schema.tenants)
      .where(eq(schema.tenants.id, tenantId));
    // Herohero and Forendors pay out to Czech and Slovak creators only.
    if (!payoutPlatformOffered(platform, tenantTaxCountry(tenant), countryPrefsOf(tenant?.countryPrefs))) throw new BadRequestException({ error: "payout_import_unknown_platform" });
    let table: string[][];
    try {
      table = readTableFile(buffer);
    } catch (err) {
      if (err instanceof TableFileError) throw new BadRequestException({ error: err.code });
      throw err;
    }
    const parsed = parsePayoutTable(platform, table);
    if (!parsed.ok) throw new BadRequestException(parsed);

    const home = tenantHomeCurrencyOf(tenant);

    const known = new Map<string, boolean>();
    const ids = parsed.rows.map((r) => r.id);
    for (let i = 0; i < ids.length; i += 1000) {
      const existing = await db
        .select({
          externalId: schema.payoutImportRows.externalId,
          invoiceId: schema.payoutImportRows.invoiceId,
          expenseId: schema.payoutImportRows.expenseId,
          hadDocuments: schema.payoutImportRows.hadDocuments,
        })
        .from(schema.payoutImportRows)
        .where(and(eq(schema.payoutImportRows.platform, platform), inArray(schema.payoutImportRows.externalId, ids.slice(i, i + 1000))));
      for (const e of existing) known.set(e.externalId, Boolean(e.invoiceId || e.expenseId || !e.hadDocuments));
    }
    const fresh = parsed.rows.filter((r) => known.get(r.id) !== true);
    const released = [...known].filter(([, imported]) => !imported).map(([id]) => id);

    const rates = new Map<string, HomeRate | null>();
    for (const { currency, day } of ratesNeeded(fresh)) {
      rates.set(rateKey(currency, day), currency === home ? null : await getHomeRateDay(home, currency, rateInstant(day)));
    }
    const rateOf = (currency: string, day: string) => rates.get(rateKey(currency, day)) ?? null;

    const groups = buildPayoutPlan(platform, fresh, {
      vatStatus: tenant?.vatStatus ?? "non_payer",
      country: tenantCountry(tenant),
      homeCurrency: home,
      locale: tenant?.locale ?? "cs",
      rate: (currency, day) => rateOf(currency, day)?.rate ?? null,
    });
    const preview: PayoutPreview = {
      platform,
      homeCurrency: home,
      rows: parsed.rows.length,
      alreadyImported: parsed.rows.length - fresh.length,
      skipped: parsed.skipped,
      groups,
      rates: [...rates].map(([key, r]) => {
        const [currency, day] = key.split("|") as [string, string];
        return { currency, day, rate: r?.rate ?? null, date: r?.date ?? null, source: r?.source ?? null };
      }),
    };
    return { preview, released, rateOf, lang: langOf(tenant?.locale ?? "cs") };
  }

  /** The platform (or the fans' summary customer) as a contact, found by name or created once. */
  private async partyContact(db: TenantDb, tenantId: string, party: PlatformParty, isPerson: boolean): Promise<string> {
    const [existing] = await db
      .select({ id: schema.contacts.id })
      .from(schema.contacts)
      .where(and(sql`lower(${schema.contacts.legalName}) = ${party.legalName.toLowerCase()}`, eq(schema.contacts.addressCountry, party.country)))
      .limit(1);
    if (existing) return existing.id;
    const [created] = await db
      .insert(schema.contacts)
      .values({ tenantId, legalName: party.legalName, ico: party.ico ?? null, addressCountry: party.country, isPerson })
      .returning({ id: schema.contacts.id });
    return created!.id;
  }
}

