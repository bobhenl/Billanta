import { Injectable } from "@nestjs/common";
import { homeCurrencyForCountry, type SealedSummaryDoc } from "@faktur/cz-compliance";
import { and, count, desc, eq, gte, inArray, isNull, min, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "../../drizzle/schema";
import { expenseVatParts } from "../expenses/expense-vat";
import { ReportRates } from "../exports/uniform-rate";
import { isOverdue } from "../invoices/invoices.service";
import { amountLeftToPay } from "../invoices/invoice-reminders.util";
import { computeVatBreakdown, round2 } from "../invoices/invoice-total.util";
import { amountsSealed } from "../vault/sealed-amounts";
import { earliestDay, localDay, periodReport, type StatsDoc, type StatsExpense } from "./period-stats";
import { hasDocumentFilters, type ReportFilters } from "./report-filters";
import { tenantHomeCurrency } from "../tenants/home-currency";
import { summarizeUsage, type Usage } from "./usage";
import { vatActivity, type VatActivity } from "./vat-activity";

type Db = PostgresJsDatabase<typeof schema>;
type LineItemRow = typeof schema.invoiceLineItems.$inferSelect;
const DAY_MS = 86_400_000;

/** Tiles a member can pin to the dashboard, in the default order. */
export const DASHBOARD_WIDGETS = [
  "revenue_month",
  "unpaid",
  "overdue",
  "expenses_month",
  "revenue_year",
  "drafts",
  "profit_month",
  "vat_month",
  "due_soon",
  "unviewed",
  "missing_receipts",
] as const;

export const DEFAULT_DASHBOARD_CONFIG = {
  // KPI cards shown at the top.
  cards: ["revenue_month", "unpaid", "overdue", "expenses_month"] as string[],
  // Quick-action shortcuts (ids are frontend-defined).
  tiles: null as string[] | null,
  showChart: true,
  showRecent: true,
  showTopCustomers: true,
  showDueSoon: true,
  showTaxDeadlines: true,
  // Tax-deadline kinds (frontend lib/tax-deadlines.ts); null = derived from the VAT-payer flag.
  taxDeadlines: null as string[] | null,
  showFxRates: true,
  // ČNB rate cards; null = the currencies the company uses (frontend), else EUR, USD, GBP.
  fxCurrencies: null as string[] | null,
  // The member's own expected amount per tax-deadline kind (e.g. their insurance advance); null = none.
  taxAmounts: null as Record<string, number> | null,
  // KPI cards on the reports page (frontend ids); null = picked from what the company uses.
  reportKpis: null as string[] | null,
  // The "První kroky" checklist; false once the member hid it (it also hides itself when every step is done).
  showFirstSteps: true,
};

/** "Due soon" = issued, not yet overdue, due within this many days. */
export const DUE_SOON_DAYS = 7;

export type DashboardConfig = typeof DEFAULT_DASHBOARD_CONFIG;

function monthKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/**
 * Everything the dashboard home shows, computed in one pass. Amounts are in
 * the tenant's home currency (CZK, EUR for SK); documents in other currencies are
 * counted but not summed, and surfaced in `foreignCurrencyCount`.
 */
@Injectable()
export class DashboardService {
  async summary(db: Db, tenantId: string) {
    const now = new Date();
    const home = await tenantHomeCurrency(db, tenantId);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const yearStart = new Date(now.getFullYear(), 0, 1);
    const chartStart = new Date(now.getFullYear(), now.getMonth() - 11, 1);

    // Independent reads, sent together (pipelined on the request's
    // connection, as in `usage`) instead of one round trip after another.
    const [invoices, items, expenses, [{ n: missingReceipts }]] = await Promise.all([
      db
        .select({ invoice: schema.invoices, contactName: schema.contacts.legalName, contactColor: schema.contacts.color })
        .from(schema.invoices)
        .leftJoin(schema.contacts, eq(schema.contacts.id, schema.invoices.contactId))
        .orderBy(desc(schema.invoices.createdAt)),
      // Line items of every invoice the tenant can see (RLS scopes both
      // tables). A subquery rather than an id list, which would hit
      // Postgres' bind-parameter limit on a large account.
      db
        .select()
        .from(schema.invoiceLineItems)
        .where(inArray(schema.invoiceLineItems.invoiceId, db.select({ id: schema.invoices.id }).from(schema.invoices))),
      db.select().from(schema.expenses).where(gte(schema.expenses.expenseDate, chartStart)),
      // All of them, so the card matches the /expenses?receipt=no list it links to.
      db.select({ n: count() }).from(schema.expenses).where(isNull(schema.expenses.receiptFileUrl)),
    ]);

    const byInvoice = new Map<string, LineItemRow[]>();
    for (const item of items) {
      const list = byInvoice.get(item.invoiceId) ?? [];
      list.push(item);
      byInvoice.set(item.invoiceId, list);
    }

    const months = new Map<string, { month: string; revenue: number; expenses: number }>();
    for (let i = 11; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      months.set(monthKey(d), { month: monthKey(d), revenue: 0, expenses: 0 });
    }

    const kpi = {
      revenueMonth: 0,
      revenueYear: 0,
      vatMonth: 0,
      unpaidTotal: 0,
      unpaidCount: 0,
      overdueTotal: 0,
      overdueCount: 0,
      draftCount: 0,
      expensesMonth: 0,
      profitMonth: 0,
      dueSoonTotal: 0,
      dueSoonCount: 0,
      unviewedCount: 0,
      missingReceiptsCount: missingReceipts,
    };
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const dueSoonLimit = new Date(today.getFullYear(), today.getMonth(), today.getDate() + DUE_SOON_DAYS + 1);

    let foreignCurrencyCount = 0;
    const enriched: ((typeof invoices)[number]["invoice"] & { contactName: string | null; contactColor: string | null; total: number | null; isOverdue: boolean })[] = [];
    // Documents with sealed amounts: they add 0 to every sum here, the browser adds them after unlock.
    const sealedIds: string[] = [];
    const sealedDocs: SealedSummaryDoc[] = [];
    const dueSoon: typeof enriched = [];
    const customers = new Map<string, { contactId: string; name: string; total: number; count: number }>();

    for (const { invoice, contactName, contactColor } of invoices) {
      const totals = computeVatBreakdown(byInvoice.get(invoice.id) ?? [], { reverseCharge: invoice.reverseCharge });
      const overdue = isOverdue(invoice);
      // The unpaid tiles count what the customer still owes, as the reports do (period-stats `unpaidPart`).
      const open = amountLeftToPay(totals.totalWithVat, invoice.amountPaid);
      const sealed = amountsSealed(invoice);
      // Null, not the placeholder's 0: the browser opens `encAmounts` for the real total.
      const row = { ...invoice, contactName, contactColor, total: sealed ? null : totals.totalWithVat, isOverdue: overdue };
      enriched.push(row);

      // Waiting on the customer: issued, not paid, not a credit note.
      if (invoice.status === "issued" && invoice.documentType !== "credit_note" && invoice.documentType !== "quote") {
        // Sent but the customer never opened the shared link.
        if (invoice.sentAt && invoice.publicViewCount === 0) kpi.unviewedCount++;
        if (!overdue && invoice.dueDate && invoice.dueDate >= today && invoice.dueDate < dueSoonLimit) {
          dueSoon.push(row);
          kpi.dueSoonCount++;
          if (invoice.currency === home) kpi.dueSoonTotal += open;
        }
      }

      if (invoice.status === "draft" || invoice.status === "pending_review") {
        kpi.draftCount++;
        continue;
      }
      // Revenue = tax documents only: invoices and credit notes (negative).
      const isTaxDoc = invoice.documentType === "invoice" || invoice.documentType === "credit_note";
      // Quotes never count; proformas count towards "unpaid" only.
      if (invoice.status === "cancelled" || invoice.documentType === "quote") continue;

      if (invoice.currency !== home) {
        foreignCurrencyCount++;
        continue;
      }
      if (sealed) {
        sealedIds.push(invoice.id);
        const date = invoice.taxableSupplyDate ?? invoice.issueDate ?? invoice.createdAt;
        // The date rules are decided here, so the browser only adds the opened totals.
        sealedDocs.push({
          id: invoice.id,
          encAmounts: invoice.encAmounts!,
          contactId: invoice.contactId,
          contactName,
          amountPaid: Number(invoice.amountPaid ?? 0),
          unpaid: invoice.status === "issued" && invoice.documentType !== "credit_note",
          overdue,
          dueSoon: dueSoon.includes(row),
          taxDoc: isTaxDoc,
          inMonth: date >= monthStart,
          inYear: date >= yearStart,
          month: monthKey(date),
        });
        // The counts are no secret; only the sums wait for the browser.
        if (invoice.status === "issued" && invoice.documentType !== "credit_note") {
          kpi.unpaidCount++;
          if (overdue) kpi.overdueCount++;
        }
        continue;
      }

      if (invoice.status === "issued" && invoice.documentType !== "credit_note") {
        kpi.unpaidTotal += open;
        kpi.unpaidCount++;
        if (overdue) {
          kpi.overdueTotal += open;
          kpi.overdueCount++;
        }
      }

      if (!isTaxDoc) continue;
      const date = invoice.taxableSupplyDate ?? invoice.issueDate ?? invoice.createdAt;
      if (date >= monthStart) {
        kpi.revenueMonth += totals.totalWithoutVat;
        kpi.vatMonth += totals.totalVat;
      }
      if (date >= yearStart) {
        kpi.revenueYear += totals.totalWithoutVat;
        if (invoice.contactId) {
          const c = customers.get(invoice.contactId) ?? {
            contactId: invoice.contactId,
            name: contactName ?? "–",
            total: 0,
            count: 0,
          };
          c.total += totals.totalWithoutVat;
          c.count++;
          customers.set(invoice.contactId, c);
        }
      }
      const bucket = months.get(monthKey(date));
      if (bucket) bucket.revenue += totals.totalWithoutVat;
    }

    for (const e of expenses) {
      if (e.currency !== home) continue;
      // Expense amounts are stored including VAT (reverse charge: net); the chart compares base amounts.
      const base = expenseVatParts(Number(e.amount), Number(e.vatRate), e.reverseCharge).base;
      if (e.expenseDate >= monthStart) kpi.expensesMonth += base;
      const bucket = months.get(monthKey(e.expenseDate));
      if (bucket) bucket.expenses += base;
    }

    kpi.profitMonth = kpi.revenueMonth - kpi.expensesMonth;
    for (const k of Object.keys(kpi) as (keyof typeof kpi)[]) {
      if (!k.endsWith("Count")) kpi[k] = round2(kpi[k]);
    }

    return {
      currency: home,
      kpi,
      foreignCurrencyCount,
      chart: [...months.values()].map((m) => ({
        ...m,
        revenue: round2(m.revenue),
        expenses: round2(m.expenses),
      })),
      recent: enriched.slice(0, 8),
      overdue: enriched.filter((i) => i.isOverdue).slice(0, 8),
      dueSoon: dueSoon.sort((a, b) => a.dueDate!.getTime() - b.dueDate!.getTime()).slice(0, 8),
      topCustomers: [...customers.values()]
        .sort((a, b) => b.total - a.total)
        .slice(0, 5)
        .map((c) => ({ ...c, total: round2(c.total) })),
      /** Home-currency documents with sealed amounts, left out of the KPIs, the chart and the top customers. */
      sealed: {
        count: sealedIds.length,
        ids: sealedIds,
        // After unlock the browser merges these (`mergeSealedSummary`); all customers, so the top five can change.
        ...(sealedIds.length ? { docs: sealedDocs, customers: [...customers.values()].map((c) => ({ ...c, total: round2(c.total) })) } : {}),
      },
    };
  }

  /**
   * The period report: totals for [from, to] (whole days, inclusive), the
   * same-length period right before it for comparison, revenue / expenses
   * per day, week or month, the period's top customers and pie-chart
   * shares. Amounts are in the home currency (CZK or EUR; foreign documents at their stored rate, or
   * at the year's jednotný kurz when the company chose it, `rates`), or in
   * the filtered currency when the report is narrowed to one. `db` is
   * the tenant's RLS-scoped connection, so only its own rows ever load.
   * `allTime` ("Celkem") ignores `from` and starts on the first day with
   * any document or expense (`earliest`, also sent for every report).
   */
  async stats(db: Db, from: Date, to: Date, filters: ReportFilters = {}, opts: { allTime?: boolean; rates?: ReportRates } = {}) {
    const rates = opts.rates ?? new ReportRates(false, []);
    const end = new Date(to.getFullYear(), to.getMonth(), to.getDate() + 1);
    const home = rates.home;
    const currency = filters.currency ?? home;
    let start = new Date(from.getFullYear(), from.getMonth(), from.getDate());
    // "Celkem" has no comparison period, so it simply loads every expense.
    const prevStart = opts.allTime ? null : new Date(start.getTime() - (end.getTime() - start.getTime()));

    const counted = inArray(schema.invoices.status, ["issued", "paid"]);
    // Sent together, like in `summary`; the line items come via a subquery
    // with the same condition instead of a (possibly huge) id list.
    const [rows, items, expenseRows, [firstExpense]] = await Promise.all([
      db
        .select({ invoice: schema.invoices, contactName: schema.contacts.legalName })
        .from(schema.invoices)
        .leftJoin(schema.contacts, eq(schema.contacts.id, schema.invoices.contactId))
        .where(counted),
      db
        .select()
        .from(schema.invoiceLineItems)
        .where(inArray(schema.invoiceLineItems.invoiceId, db.select({ id: schema.invoices.id }).from(schema.invoices).where(counted))),
      prevStart ? db.select().from(schema.expenses).where(gte(schema.expenses.expenseDate, prevStart)) : db.select().from(schema.expenses),
      db.select({ date: min(schema.expenses.expenseDate) }).from(schema.expenses),
    ]);
    const byInvoice = new Map<string, LineItemRow[]>();
    for (const item of items) byInvoice.set(item.invoiceId, [...(byInvoice.get(item.invoiceId) ?? []), item]);

    // Sealed amounts would count as 0 in every total; they are listed for the browser instead.
    const sealedRows = rows.filter((r) => amountsSealed(r.invoice));
    const statsDoc = ({ invoice, contactName }: (typeof rows)[number]): Omit<StatsDoc, "base" | "vat" | "total"> => ({
      documentType: invoice.documentType,
      status: invoice.status,
      currency: invoice.currency,
      language: invoice.language,
      date: invoice.taxableSupplyDate ?? invoice.issueDate ?? invoice.createdAt,
      issueDate: invoice.issueDate,
      dueDate: invoice.dueDate,
      paidAt: invoice.paidAt,
      contactId: invoice.contactId,
      contactName,
      exchangeRate: invoice.exchangeRate == null ? null : Number(invoice.exchangeRate),
      amountPaid: Number(invoice.amountPaid ?? 0),
    });
    // Everything but the amounts, so the browser can rerun the report with the opened totals (`periodReport`).
    const sealedDocs = sealedRows.map((r) => ({ ...statsDoc(r), id: r.invoice.id, encAmounts: r.invoice.encAmounts! }));
    const allDocs: StatsDoc[] = rows.filter((r) => !amountsSealed(r.invoice)).map((row) => {
      const totals = computeVatBreakdown(byInvoice.get(row.invoice.id) ?? [], { reverseCharge: row.invoice.reverseCharge });
      return {
        ...statsDoc(row),
        base: totals.totalWithoutVat,
        vat: totals.totalVat,
        total: totals.totalWithVat,
      };
    });
    if (rates.annual) {
      for (const d of [...allDocs, ...sealedDocs]) if (d.currency !== home) d.exchangeRate = await rates.rate(d.currency, d.exchangeRate, d.date);
    }
    const today = new Date();
    const earliest = earliestDay([...allDocs.map((d) => d.date), ...sealedDocs.map((d) => d.date), firstExpense?.date ? new Date(firstExpense.date) : null]);
    if (opts.allTime) start = earliest && earliest < end ? earliest : new Date(end.getTime() - DAY_MS);
    const previousFrom = prevStart ?? new Date(start.getTime() - (end.getTime() - start.getTime()));
    // Expense amounts are stored including VAT; revenue is compared without it.
    // Expenses have no customer, type or status, so only the currency filter applies.
    const expenses: StatsExpense[] = expenseRows
      .filter((e) => !filters.currency || e.currency === filters.currency)
      .map((e) => ({
        currency: e.currency,
        date: e.expenseDate,
        base: expenseVatParts(Number(e.amount), Number(e.vatRate), e.reverseCharge).base,
        exchangeRate: e.exchangeRate == null ? null : Number(e.exchangeRate),
      }));
    if (rates.annual) {
      for (const e of expenses) if (e.currency !== home) e.exchangeRate = await rates.rate(e.currency, e.exchangeRate, e.date);
    }

    return {
      currency,
      from: start.toISOString(),
      to: new Date(end.getTime() - 1).toISOString(),
      /** First day with any document or expense (YYYY-MM-DD), null with no data. */
      earliest: earliest ? localDay(earliest) : null,
      filters,
      /** False when a customer / type / status / language filter is on: expenses then stay unfiltered. */
      expensesFiltered: !hasDocumentFilters(filters),
      ...periodReport(allDocs, expenses, { from: start, to: end, previousFrom, currency, home, filters, today }),
      /**
       * Issued or paid documents with sealed amounts, all of them. With any,
       * also the report's inputs: after unlock the browser opens the totals
       * and reruns `periodReport` over both lists.
       */
      sealed: {
        count: sealedRows.length,
        ids: sealedRows.map((r) => r.invoice.id),
        ...(sealedRows.length ? { inputs: { home, previousFrom: previousFrom.toISOString(), docs: allDocs, sealedDocs, expenses } } : {}),
      },
    };
  }

  /** Months (last three) with EU service sales and purchases from abroad, for the conditional VAT deadlines. */
  async vatActivity(db: Db, tenantId: string, now = new Date()): Promise<VatActivity> {
    // A year back: whether the account buys abroad at all decides if an
    // identified person's return shows in a month without such an expense.
    const since = new Date(now.getFullYear(), now.getMonth() - 12, 1);
    const [tenant] = await db.select({ country: schema.tenants.country }).from(schema.tenants).where(eq(schema.tenants.id, tenantId));
    const invoices = await db
      .select({
        documentType: schema.invoices.documentType,
        invoiceNumber: schema.invoices.invoiceNumber,
        status: schema.invoices.status,
        supplyDate: schema.invoices.taxableSupplyDate,
        issueDate: schema.invoices.issueDate,
        ico: schema.contacts.ico,
        dic: schema.contacts.dic,
        isPerson: schema.contacts.isPerson,
        country: schema.contacts.addressCountry,
      })
      .from(schema.invoices)
      .innerJoin(schema.contacts, eq(schema.contacts.id, schema.invoices.contactId))
      .where(gte(schema.invoices.issueDate, since));
    const expenses = await db
      .select({ date: schema.expenses.expenseDate, supplierDic: schema.expenses.supplierDic, supplierCountry: schema.contacts.addressCountry })
      .from(schema.expenses)
      .leftJoin(schema.contacts, eq(schema.contacts.id, schema.expenses.supplierContactId))
      .where(gte(schema.expenses.expenseDate, since));
    return vatActivity(
      tenant?.country ?? "CZ",
      invoices.map((i) => ({
        documentType: i.documentType,
        invoiceNumber: i.invoiceNumber,
        status: i.status,
        date: i.supplyDate ?? i.issueDate,
        customer: { ico: i.ico, dic: i.dic, isPerson: i.isPerson, country: i.country },
      })),
      expenses,
    );
  }

  /**
   * What the company uses (currencies, expenses, bank / PayPal, document
   * types, VAT status…), for the usage-based defaults of the dashboard and
   * the reports page. A handful of GROUP BY / COUNT queries over the
   * tenant's RLS-scoped connection; the logic is in `summarizeUsage`.
   */
  async usage(db: Db, tenantId: string, now = new Date()): Promise<Usage> {
    const since = new Date(now.getFullYear(), now.getMonth() - 12, now.getDate());
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    // Inlined as literals (built from Dates, never user input): with bound
    // parameters Postgres sees the SELECT and GROUP BY expressions as
    // different ($1 vs $2) and refuses the grouping.
    const ts = (d: Date) => sql.raw(`'${d.toISOString()}'::timestamptz`);
    const inv = schema.invoices;
    const invDate = sql`coalesce(${inv.taxableSupplyDate}, ${inv.issueDate}, ${inv.createdAt})`;
    const recentInv = sql<boolean>`(${invDate} >= ${ts(since)})`;
    const overdue = sql<boolean>`(${inv.status} = 'issued' and ${inv.documentType} in ('invoice', 'proforma') and ${inv.dueDate} is not null and ${inv.dueDate} < ${ts(today)})`;
    const recentExp = sql<boolean>`(${schema.expenses.expenseDate} >= ${ts(since)})`;
    const tx = schema.bankTransactions;

    const [invoiceRows, expenseRows, connections, [transactions], [recurring], [templates], [contacts], [tenant]] = await Promise.all([
      db
        .select({
          documentType: inv.documentType,
          status: inv.status,
          currency: inv.currency,
          language: inv.language,
          reverseCharge: inv.reverseCharge,
          recent: recentInv,
          overdue,
          n: count(),
        })
        .from(inv)
        .groupBy(inv.documentType, inv.status, inv.currency, inv.language, inv.reverseCharge, recentInv, overdue),
      db.select({ currency: schema.expenses.currency, recent: recentExp, n: count() }).from(schema.expenses).groupBy(schema.expenses.currency, recentExp),
      db
        .select({ provider: schema.bankConnections.provider, status: schema.bankConnections.status, enabled: schema.bankConnections.enabled })
        .from(schema.bankConnections),
      db
        .select({
          total: count(),
          matched: sql<number>`count(*) filter (where ${tx.matchedInvoiceId} is not null)`.mapWith(Number),
          paypal: sql<number>`count(*) filter (where ${schema.bankStatementImports.source} = 'paypal')`.mapWith(Number),
        })
        .from(tx)
        .leftJoin(schema.bankStatementImports, eq(schema.bankStatementImports.id, tx.importId)),
      db.select({ n: count() }).from(schema.recurringInvoiceTemplates).where(eq(schema.recurringInvoiceTemplates.isActive, true)),
      db.select({ n: count() }).from(schema.invoiceTemplates),
      db.select({ n: count() }).from(schema.contacts),
      db
        .select({ vatStatus: schema.tenants.vatStatus, dicVatPayer: schema.tenants.dicVatPayer, legalName: schema.tenants.legalName, country: schema.tenants.country })
        .from(schema.tenants)
        .where(eq(schema.tenants.id, tenantId)),
    ]);

    return summarizeUsage({
      invoices: invoiceRows.map((r) => ({ ...r, recent: !!r.recent, overdue: !!r.overdue })),
      expenses: expenseRows.map((r) => ({ ...r, recent: !!r.recent })),
      connections,
      transactions: transactions ?? { total: 0, matched: 0, paypal: 0 },
      recurringCount: recurring?.n ?? 0,
      templateCount: templates?.n ?? 0,
      contactCount: contacts?.n ?? 0,
      tenant: tenant ?? { vatStatus: null, dicVatPayer: false, legalName: null },
      homeCurrency: homeCurrencyForCountry(tenant?.country),
    });
  }

  /** The member's own saved keys only (no defaults merged in); older rows stored a bare array of quick-action ids. */
  private async storedConfig(db: Db, tenantId: string, userId: string): Promise<Partial<DashboardConfig>> {
    const [membership] = await db
      .select({ dashboardTiles: schema.tenantMemberships.dashboardTiles })
      .from(schema.tenantMemberships)
      .where(and(eq(schema.tenantMemberships.tenantId, tenantId), eq(schema.tenantMemberships.userId, userId)));
    const stored = membership?.dashboardTiles;
    if (Array.isArray(stored)) return { tiles: stored as string[] };
    if (stored && typeof stored === "object") return stored as Partial<DashboardConfig>;
    return {};
  }

  /**
   * The layout with defaults filled in, plus `savedKeys`: what the member
   * chose themselves. The frontend fills every other key from the
   * company's usage, so a saved choice always wins over a recommendation.
   */
  async getConfig(db: Db, tenantId: string, userId: string): Promise<DashboardConfig & { savedKeys: string[] }> {
    const stored = await this.storedConfig(db, tenantId, userId);
    return { ...DEFAULT_DASHBOARD_CONFIG, ...stored, savedKeys: Object.keys(stored).filter((k) => k in DEFAULT_DASHBOARD_CONFIG) };
  }

  /** Merges into the saved keys; a null value forgets that key, so it follows the defaults (and usage) again. */
  async saveConfig(db: Db, tenantId: string, userId: string, config: { [K in keyof DashboardConfig]?: DashboardConfig[K] | null }) {
    const stored: Record<string, unknown> = { ...(await this.storedConfig(db, tenantId, userId)) };
    for (const [key, value] of Object.entries(config)) {
      if (value === null) delete stored[key];
      else if (value !== undefined) stored[key] = value;
    }
    await db
      .update(schema.tenantMemberships)
      .set({ dashboardTiles: stored })
      .where(and(eq(schema.tenantMemberships.tenantId, tenantId), eq(schema.tenantMemberships.userId, userId)));
    return this.getConfig(db, tenantId, userId);
  }
}
