import { Injectable, Logger } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import {
  TAX_DEADLINE_KINDS,
  chosenPackTaxKeys,
  countryFeatures,
  defaultTaxDeadlineKinds,
  isLegalEntityName,
  isPackLegalEntityName,
  localized,
  NO_TAX_DEADLINE_MARKS,
  openPackTaxDeadlines,
  openTaxDeadlines,
  taxDeadlinesFor,
  upcomingPackDeadlines,
  taxReturnSeason,
  type OfficialTaxEvent,
  type TaxDeadlineKind,
  type TaxDeadlineMarks,
  type TaxProfile,
} from "@faktur/cz-compliance";
import { and, eq, inArray, notInArray, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "../../drizzle/schema";
import { DbService } from "../db/db.service";
import { drizzleTx } from "../db/drizzle-tx";
import { upcomingTaxEvents, type TaxEvent } from "../dashboard/tax-calendar";
import { daysBefore, loadTaxDeadlineMarks } from "../dashboard/tax-deadline-marks";
import { TAX_LABELS } from "../integrations/integrations.service";
import { computeVatBreakdown, formatInvoiceAmount, round2 } from "../invoices/invoice-total.util";
import { amountsSealed } from "../vault/sealed-amounts";
import { notificationPrefsOf } from "../notifications/notification-prefs";
import { effectivePermissions } from "../tenancy/permissions";
import { emailLocaleOf, type EmailLocale } from "./email-render";
import { EmailOutboxService, unsubscribeFor } from "./email-outbox.service";
import { isoWeekKey } from "./outbox-policy";
import { digestIsEmpty, renderWeeklyDigest, type DigestData, type DigestInvoice } from "./weekly-digest";
import { plainName } from "../vault/sealed-contacts";

type Db = PostgresJsDatabase<typeof schema>;

const DAY = 86_400_000;
const siteUrl = () => (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3100").replace(/\/$/, "");

/**
 * Monday 8:00 Prague: the opt-in weekly digest for every member who turned
 * it on. The invoice part is computed once per company; tax deadlines use
 * the member's own deadline choice from the dashboard, through the same
 * `taxDeadlinesFor` as the dashboard tile and the calendar feed. Members
 * without access to invoices get only the deadlines. The idempotency key
 * (member + ISO week) keeps a restarted run from mailing anyone twice.
 */
@Injectable()
export class WeeklyDigestCron {
  private readonly logger = new Logger(WeeklyDigestCron.name);

  constructor(
    private readonly dbService: DbService,
    private readonly outbox: EmailOutboxService,
  ) {}

  @Cron("0 8 * * 1", { timeZone: "Europe/Prague" })
  async run(now = new Date()): Promise<number> {
    const tenants = await this.dbService.db.execute<{ tenant_id: string }>(sql`SELECT * FROM list_tenant_ids() AS t(tenant_id)`);
    const official = await upcomingTaxEvents(30, now).catch(() => null);
    let queued = 0;
    for (const { tenant_id: tenantId } of tenants) {
      try {
        queued += await this.forTenant(tenantId, now, official);
      } catch (err) {
        this.logger.error(`weekly digest for tenant ${tenantId} failed: ${err instanceof Error ? err.message : err}`);
      }
    }
    this.logger.log(`weekly digest: ${queued} e-mail(s) queued`);
    return queued;
  }

  private forTenant(tenantId: string, now: Date, official: TaxEvent[] | null): Promise<number> {
    return this.dbService.sql.begin(async (tx) => {
      await tx`SELECT set_config('app.current_tenant_id', ${tenantId}, true)`;
      const db = drizzleTx(tx, schema);
      const members = await db
        .select({
          userId: schema.tenantMemberships.userId,
          role: schema.tenantMemberships.role,
          permissions: schema.tenantMemberships.permissions,
          prefs: schema.tenantMemberships.notificationPrefs,
          tiles: schema.tenantMemberships.dashboardTiles,
          email: schema.users.email,
        })
        .from(schema.tenantMemberships)
        .innerJoin(schema.users, eq(schema.users.id, schema.tenantMemberships.userId))
        .where(eq(schema.tenantMemberships.tenantId, tenantId));
      const subscribers = members.filter((m) => m.email && notificationPrefsOf(m.prefs).weeklyDigest);
      if (!subscribers.length) return 0;

      const [t] = await db
        .select({
          company: schema.tenants.companyName,
          legalName: schema.tenants.legalName,
          locale: schema.tenants.defaultLocale,
          vatStatus: schema.tenants.vatStatus,
          country: schema.tenants.country,
          holidayRegion: schema.tenants.holidayRegion,
        })
        .from(schema.tenants)
        .where(eq(schema.tenants.id, tenantId));
      const locale = emailLocaleOf(t?.locale);
      const profile: TaxProfile = { country: t?.country ?? "CZ", vatStatus: t?.vatStatus ?? "non_payer", legalEntity: isLegalEntityName(t?.legalName) || isPackLegalEntityName(t?.legalName) };
      const invoices = await this.invoiceSummary(db, locale, now);
      const taxReturn = digestOffersTaxReturn(profile.country) ? await this.taxReturnNudge(db, locale, now) : null;
      // The company's done marks and muted kinds: what the card no longer shows is not mailed either.
      const marks = await loadTaxDeadlineMarks(db, daysBefore(now, 1));

      let queued = 0;
      for (const m of subscribers) {
        const prefs = notificationPrefsOf(m.prefs);
        const permissions = effectivePermissions(m.role, m.permissions);
        const seesInvoices = permissions.invoices !== "none";
        const unsub = unsubscribeFor(tenantId, m.userId, "weekly_digest", locale);
        const data: DigestData = {
          companyName: t?.company ?? "Billanta",
          ...(seesInvoices ? invoices : { unpaidTotals: [], unpaidCount: 0, overdue: [], overdueCount: 0, paid: [], paidTotals: [] }),
          // CZ / SK kinds and pack keys never overlap: one of the two lists is always empty.
          deadlines: [
            ...digestTaxDeadlines(chosenTaxKinds(m.tiles, profile), profile, official, now, marks).map((d) => ({
              label: TAX_LABELS[locale][d.kind],
              date: d.date,
              conditional: d.conditional,
            })),
            ...packDigestDeadlines(m.tiles, { ...profile, region: t?.holidayRegion ?? null }, now, locale, marks),
          ],
          dashboardUrl: `${siteUrl()}/${locale}/dashboard`,
          unsubscribeUrl: unsub.pageUrl,
          // The basis page sits under reports; a member without them gets no link.
          taxReturn: permissions.reports !== "none" ? taxReturn : null,
        };
        if (digestIsEmpty(data)) continue;
        const rendered = renderWeeklyDigest(data, locale);
        const id = await this.outbox.enqueueDigest(
          {
            kind: "weekly_digest",
            to: m.email,
            userId: m.userId,
            subject: rendered.subject,
            html: rendered.html,
            text: rendered.text,
            headers: unsub.headers,
            idempotencyKey: `weekly_digest:${m.userId}:${isoWeekKey(now)}`,
          },
          prefs.quietHours,
          { tenantId, db },
        );
        if (id) queued++;
      }
      return queued;
    }) as Promise<number>;
  }

  /**
   * January to March: a line pointing to last year's tax-return basis, only
   * when the company issued an invoice in that year (nothing to sum otherwise).
   */
  private async taxReturnNudge(db: Db, locale: EmailLocale, now: Date): Promise<{ year: number; url: string } | null> {
    const season = taxReturnSeason(now);
    if (!season) return null;
    const year = season.taxYear;
    const [row] = await db
      .select({ id: schema.invoices.id })
      .from(schema.invoices)
      .where(
        and(
          eq(schema.invoices.documentType, "invoice"),
          sql`${schema.invoices.invoiceNumber} IS NOT NULL`,
          sql`${schema.invoices.issueDate} >= ${`${year}-01-01 00:00:00 Europe/Prague`}::timestamptz`,
          sql`${schema.invoices.issueDate} < ${`${year + 1}-01-01 00:00:00 Europe/Prague`}::timestamptz`,
        ),
      )
      .limit(1);
    return row ? { year, url: `${siteUrl()}/${locale}/reports/tax-return?year=${year}` } : null;
  }

  /** Unpaid and overdue issued invoices, and the ones paid in the last 7 days (quotes and credit notes left out). */
  private async invoiceSummary(db: Db, locale: EmailLocale, now: Date) {
    const rows = await db
      .select({ invoice: schema.invoices, customer: schema.contacts.legalName })
      .from(schema.invoices)
      .leftJoin(schema.contacts, eq(schema.contacts.id, schema.invoices.contactId))
      .where(
        and(
          notInArray(schema.invoices.documentType, ["quote", "credit_note"]),
          sql`(${schema.invoices.status} = 'issued' OR (${schema.invoices.status} = 'paid' AND ${schema.invoices.paidAt} >= ${new Date(now.getTime() - 7 * DAY).toISOString()}::timestamptz))`,
        ),
      );
    const items = rows.length
      ? await db.select().from(schema.invoiceLineItems).where(inArray(schema.invoiceLineItems.invoiceId, rows.map((r) => r.invoice.id)))
      : [];
    const url = (id: string) => `${siteUrl()}/${locale}/invoices/${id}`;
    const unpaid = new Map<string, number>();
    const paidSums = new Map<string, number>();
    const overdue: (DigestInvoice & { sort: number })[] = [];
    const paid: (DigestInvoice & { sort: number })[] = [];
    let unpaidCount = 0;
    for (const { invoice, customer } of rows) {
      const total = computeVatBreakdown(
        items.filter((i) => i.invoiceId === invoice.id),
        { reverseCharge: invoice.reverseCharge },
      ).totalWithVat;
      const base = { number: invoice.invoiceNumber ?? "–", customer: plainName(customer), url: url(invoice.id) };
      // Sealed amounts: listed and counted, but with no sum (the e-mail never carries one).
      if (amountsSealed(invoice)) {
        if (invoice.status === "issued") {
          unpaidCount++;
          if (invoice.dueDate && invoice.dueDate.getTime() < now.getTime() - DAY / 2) {
            overdue.push({ ...base, amount: "–", date: invoice.dueDate, sort: invoice.dueDate.getTime() });
          }
        } else if (invoice.paidAt) {
          paid.push({ ...base, amount: "–", date: invoice.paidAt, sort: -invoice.paidAt.getTime() });
        }
        continue;
      }
      if (invoice.status === "issued") {
        const outstanding = round2(total - Number(invoice.amountPaid ?? 0));
        if (outstanding <= 0) continue;
        unpaidCount++;
        unpaid.set(invoice.currency, round2((unpaid.get(invoice.currency) ?? 0) + outstanding));
        if (invoice.dueDate && invoice.dueDate.getTime() < now.getTime() - DAY / 2) {
          overdue.push({ ...base, amount: formatInvoiceAmount(outstanding, invoice.currency), date: invoice.dueDate, sort: invoice.dueDate.getTime() });
        }
      } else if (invoice.paidAt) {
        paidSums.set(invoice.currency, round2((paidSums.get(invoice.currency) ?? 0) + total));
        paid.push({ ...base, amount: formatInvoiceAmount(total, invoice.currency), date: invoice.paidAt, sort: -invoice.paidAt.getTime() });
      }
    }
    const fmt = (m: Map<string, number>) => [...m].map(([cur, sum]) => formatInvoiceAmount(sum, cur));
    const strip = ({ sort: _sort, ...rest }: DigestInvoice & { sort: number }): DigestInvoice => rest;
    overdue.sort((a, b) => a.sort - b.sort);
    paid.sort((a, b) => a.sort - b.sort);
    return {
      unpaidTotals: fmt(unpaid),
      unpaidCount,
      overdue: overdue.slice(0, 10).map(strip),
      overdueCount: overdue.length,
      paid: paid.slice(0, 10).map(strip),
      paidTotals: fmt(paidSums),
    };
  }
}

/** The next two weeks of the member's deadlines, without the ones the company marked done or muted (same split as the dashboard card). */
export function digestTaxDeadlines(kinds: TaxDeadlineKind[], profile: TaxProfile, official: OfficialTaxEvent[] | null, now: Date, marks: TaxDeadlineMarks) {
  return openTaxDeadlines(taxDeadlinesFor(kinds, profile, official, now, 14), marks);
}

/** The tax-return basis covers the Czech and Slovak income tax only. */
export const digestOffersTaxReturn = (country: string) => countryFeatures(country).selfEmployedTaxTools;

/** The deadlines this member picked for the dashboard tile, or the defaults for the company's VAT status. */
export function chosenTaxKinds(tiles: unknown, profile: TaxProfile): TaxDeadlineKind[] {
  // The deadline calendar is Czech and Slovak; a German company has none of these dates.
  if (!countryFeatures(profile.country).taxDeadlines) return [];
  const chosen = tiles && typeof tiles === "object" && !Array.isArray(tiles) ? (tiles as { taxDeadlines?: unknown }).taxDeadlines : null;
  return Array.isArray(chosen)
    ? chosen.filter((k): k is TaxDeadlineKind => (TAX_DEADLINE_KINDS as readonly string[]).includes(k as string))
    : defaultTaxDeadlineKinds(profile.vatStatus);
}

/**
 * Deadlines from the country pack's own reviewed calendar (DE, GB, US, …) for
 * the same 14 days: the keys the member picked on the dashboard (defaults when
 * nothing is saved), without the ones the company marked done or muted. Titled
 * in the email language where the pack has it, otherwise in English. Empty for
 * CZ / SK and for countries without a reviewed calendar.
 */
export function packDigestDeadlines(
  tiles: unknown,
  // region: the Land / canton whose holidays move the dates (tenants.holiday_region).
  profile: TaxProfile & { region?: string | null },
  now: Date,
  locale: EmailLocale,
  marks: TaxDeadlineMarks = NO_TAX_DEADLINE_MARKS,
): DigestData["deadlines"] {
  const saved = tiles && typeof tiles === "object" && !Array.isArray(tiles) ? (tiles as { taxDeadlines?: unknown }).taxDeadlines : null;
  const keys = chosenPackTaxKeys(profile, Array.isArray(saved) ? saved.filter((k): k is string => typeof k === "string") : null);
  // The cron runs at 8:00 Prague; the calendar day there is the digest's "today".
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague" }).format(now);
  return openPackTaxDeadlines(upcomingPackDeadlines(profile, today, 14, keys), marks).map((d) => ({
    label: d.estimated ? `${localized(d.title, locale)} (${ESTIMATED[locale]})` : localized(d.title, locale),
    // Noon UTC stays on the same calendar day in the digest's Europe/Prague rendering.
    date: new Date(`${d.date}T12:00:00Z`),
  }));
}

const ESTIMATED: Record<EmailLocale, string> = { cs: "orientační datum", sk: "orientačný dátum", en: "estimated date" };
