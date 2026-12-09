import { planSummary, type PlanSource, type TenantPlanFields } from "../billing/plan-access";
import { cardCurrencyOf, cardPeriodPriceMinor, type CardCurrency } from "../billing/plan-currencies";
import { isPaidPlan, PLAN_PRICES_MINOR, type PaidPlan, type PlanCurrency, type PlanKey } from "../billing/plans";

/**
 * The owner's insights page (GET /api/v1/admin/insights/*). The rows come
 * from the SECURITY DEFINER functions of migration 0147; everything here is
 * pure so the specs can check that the DTOs carry only what the page may
 * show. Each DTO is built field by field, never by spreading a row: a column
 * added to a function later must not reach the browser by accident.
 */

/** `ve***@gmail.com`. The database masks already; this repeats it so a full address can never slip through. */
export function maskEmail(raw: string | null | undefined): string | null {
  const email = (raw ?? "").trim();
  const at = email.lastIndexOf("@");
  if (at < 1 || at === email.length - 1) return null;
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  const keep = local.length <= 2 ? 1 : 2;
  return `${local.slice(0, keep)}***@${domain}`;
}

/** The plan columns of one company, as platform_admin_plan_rows / platform_admin_companies return them. */
export type PlanRow = {
  home_currency: string | null;
  plan_enforced: boolean;
  trial_plan: string | null;
  trial_started_at: Date | string | null;
  trial_ends_at: Date | string | null;
  prepaid_plan: string | null;
  prepaid_until: string | null;
  subscription_plan: string | null;
  subscription_status: string;
  subscription_currency: string | null;
  subscription_interval: string | null;
};

export type CompanyRow = PlanRow & {
  company_name: string;
  country: string | null;
  created_at: Date | string;
  last_login_at: Date | string | null;
  last_activity_at: Date | string | null;
  user_count: number | string;
  invoice_count: number | string;
  owner_email_masked: string | null;
  owner_email_verified: boolean | null;
  owner_signup_source: string | null;
  owner_last_login_at: Date | string | null;
  owner_last_activity_at: Date | string | null;
};

const toDate = (v: Date | string | null): Date | null => (v == null ? null : v instanceof Date ? v : new Date(v));
const toIso = (v: Date | string | null): string | null => toDate(v)?.toISOString() ?? null;

function planFields(row: PlanRow): TenantPlanFields {
  return {
    planEnforced: row.plan_enforced,
    trialPlan: row.trial_plan,
    trialStartedAt: toDate(row.trial_started_at),
    trialEndsAt: toDate(row.trial_ends_at),
    prepaidPlan: row.prepaid_plan,
    prepaidUntil: row.prepaid_until,
    subscriptionPlan: row.subscription_plan,
    subscriptionStatus: row.subscription_status,
  };
}

export type CustomerStatus = "paying" | "past_due" | "trial" | "free";

function customerStatus(row: PlanRow, source: PlanSource, paidPlan: PlanKey | null): CustomerStatus {
  if (row.subscription_status === "past_due" && isPaidPlan(row.subscription_plan)) return "past_due";
  if (paidPlan) return "paying";
  return source === "trial" ? "trial" : "free";
}

export interface AdminCustomerDto {
  companyName: string;
  country: string | null;
  plan: PlanKey;
  status: CustomerStatus;
  createdAt: string;
  trialEndsAt: string | null;
  /** Any member's latest sign-in. */
  lastLoginAt: string | null;
  /** Latest audit_log entry of the company. */
  lastActivityAt: string | null;
  /** In a trial with nothing done for DORMANT_DAYS (counted from the signup when nothing was ever done). */
  dormant: boolean;
  userCount: number;
  invoiceCount: number;
  /** Always masked (`ve***@gmail.com`), never the full address. */
  ownerEmail: string | null;
  ownerEmailVerified: boolean;
  ownerSignupSource: string | null;
  ownerLastLoginAt: string | null;
  ownerLastActivityAt: string | null;
}

export const DORMANT_DAYS = 7;
const DAY_MS = 86_400_000;

export function toCustomerDto(row: CompanyRow, now: Date): AdminCustomerDto {
  const summary = planSummary(planFields(row), now);
  const status = customerStatus(row, summary.source, summary.paidPlan);
  const lastActivity = toDate(row.last_activity_at) ?? toDate(row.created_at);
  return {
    companyName: row.company_name,
    country: row.country,
    plan: summary.plan,
    status,
    createdAt: toIso(row.created_at)!,
    trialEndsAt: toIso(row.trial_ends_at),
    lastLoginAt: toIso(row.last_login_at),
    lastActivityAt: toIso(row.last_activity_at),
    dormant: status === "trial" && !!lastActivity && now.getTime() - lastActivity.getTime() >= DORMANT_DAYS * DAY_MS,
    userCount: Number(row.user_count),
    invoiceCount: Number(row.invoice_count),
    ownerEmail: maskEmail(row.owner_email_masked),
    ownerEmailVerified: row.owner_email_verified === true,
    ownerSignupSource: row.owner_signup_source ? row.owner_signup_source.slice(0, 100) : null,
    ownerLastLoginAt: toIso(row.owner_last_login_at),
    ownerLastActivityAt: toIso(row.owner_last_activity_at),
  };
}

/** A prepaid period does not record its currency on the company; the home currency is the best guess (EUR outside CZ). */
function prepaidCurrency(row: PlanRow): PlanCurrency {
  return row.home_currency?.toUpperCase() === "CZK" ? "CZK" : "EUR";
}

export interface PayingGroup {
  plan: PaidPlan;
  currency: string;
  /** "card" = a Stripe subscription, "prepaid" = a paid proforma or credits. */
  source: "card" | "prepaid";
  companies: number;
}

export interface PlanStats {
  paying: PayingGroup[];
  trials: number;
  pastDue: number;
  /** Per currency, minor units, not converted: yearly card plans count a twelfth, prepaid periods the monthly card price. */
  mrr: { currency: string; amountMinor: number }[];
  /** The same estimate split by plan. */
  mrrByPlan: { plan: PaidPlan; currency: string; amountMinor: number }[];
}

export function planStats(rows: PlanRow[], now: Date): PlanStats {
  const groups = new Map<string, PayingGroup>();
  const mrr = new Map<string, number>();
  const mrrByPlan = new Map<string, { plan: PaidPlan; currency: string; amountMinor: number }>();
  let trials = 0;
  let pastDue = 0;
  for (const row of rows) {
    const summary = planSummary(planFields(row), now);
    if (row.subscription_status === "past_due" && isPaidPlan(row.subscription_plan)) pastDue += 1;
    if (summary.source === "trial") trials += 1;
    if (!summary.paidPlan || !isPaidPlan(summary.paidPlan)) continue;
    const plan = summary.paidPlan;
    const card = isPaidPlan(row.subscription_plan) && (row.subscription_status === "active" || row.subscription_status === "past_due") && row.subscription_plan === plan;
    let currency: string;
    let monthlyMinor: number;
    if (card) {
      const cur: CardCurrency = cardCurrencyOf(row.subscription_currency) ?? prepaidCurrency(row);
      const interval = row.subscription_interval === "year" ? "year" : "month";
      currency = cur;
      monthlyMinor = Math.round(cardPeriodPriceMinor(plan, cur, interval) / (interval === "year" ? 12 : 1));
    } else {
      const cur = prepaidCurrency(row);
      currency = cur;
      monthlyMinor = PLAN_PRICES_MINOR[plan][cur].monthly;
    }
    const source = card ? "card" : "prepaid";
    const key = `${plan}|${currency}|${source}`;
    const g = groups.get(key) ?? { plan, currency, source, companies: 0 };
    g.companies += 1;
    groups.set(key, g);
    mrr.set(currency, (mrr.get(currency) ?? 0) + monthlyMinor);
    const byPlan = mrrByPlan.get(`${plan}|${currency}`) ?? { plan, currency, amountMinor: 0 };
    byPlan.amountMinor += monthlyMinor;
    mrrByPlan.set(`${plan}|${currency}`, byPlan);
  }
  return {
    paying: [...groups.values()].sort((a, b) => b.companies - a.companies || a.plan.localeCompare(b.plan) || a.currency.localeCompare(b.currency)),
    trials,
    pastDue,
    mrr: [...mrr.entries()].map(([currency, amountMinor]) => ({ currency, amountMinor })).sort((a, b) => a.currency.localeCompare(b.currency)),
    mrrByPlan: [...mrrByPlan.values()].sort((a, b) => a.currency.localeCompare(b.currency) || b.amountMinor - a.amountMinor),
  };
}

/** One sale as platform_ec_sales_list (0140) returns it; only these columns are read, and only to add them up. */
export type SaleRow = { source: string; paid_at: Date | string; currency: string; amount_minor: number | string };

export interface RevenueMonth {
  month: string;
  currency: string;
  /** "card" = a Stripe invoice or a completed Paddle transaction, "transfer" = a paid proforma. */
  source: "card" | "transfer";
  payments: number;
  amountMinor: number;
}

/**
 * Money actually received per month, currency and channel. Net of VAT where
 * the source knows it (Stripe's total_excluding_tax, the proforma's net
 * amount, Paddle's total minus tax). Paddle sales come from their own
 * function (0153), since they do not belong in the EC Sales List.
 */
export function revenueByMonth(rows: SaleRow[]): RevenueMonth[] {
  const out = new Map<string, RevenueMonth>();
  for (const row of rows) {
    const paidAt = toDate(row.paid_at);
    if (!paidAt || Number.isNaN(paidAt.getTime())) continue;
    const amount = Number(row.amount_minor);
    if (!Number.isFinite(amount)) continue;
    const month = paidAt.toISOString().slice(0, 7);
    const currency = String(row.currency ?? "").toUpperCase().slice(0, 3) || "?";
    const source = row.source === "stripe" || row.source === "paddle" ? "card" : "transfer";
    const key = `${month}|${currency}|${source}`;
    const r = out.get(key) ?? { month, currency, source, payments: 0, amountMinor: 0 };
    r.payments += 1;
    r.amountMinor += Math.round(amount);
    out.set(key, r);
  }
  return [...out.values()].sort((a, b) => b.month.localeCompare(a.month) || a.currency.localeCompare(b.currency) || a.source.localeCompare(b.source));
}

/** The 12 calendar months up to and including the current one (UTC), as [from, to). */
export function revenueRange(now: Date): { from: Date; to: Date } {
  return {
    from: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1)),
    to: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)),
  };
}

export interface AdminOverviewDto extends PlanStats {
  generatedAt: string;
  /** How many weeks signupsByWeek covers (one of SIGNUP_WEEKS). */
  weeks: number;
  users: number;
  companies: number;
  demoCompanies: number;
  signupsByWeek: { week: string; users: number; companies: number }[];
  invoicesByMonth: { month: string; count: number }[];
  countries: { country: string; companies: number }[];
  revenueByMonth: RevenueMonth[];
}

const num = (v: unknown): number => (typeof v === "number" ? v : Number(v ?? 0) || 0);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? (v as Record<string, unknown>[]) : []);

export const SIGNUP_WEEKS = [12, 26, 52] as const;

/** `?weeks=` for the signup chart: one of SIGNUP_WEEKS, else the first. */
export function signupWeeks(raw: string | undefined): number {
  const n = Number(raw);
  return (SIGNUP_WEEKS as readonly number[]).includes(n) ? n : SIGNUP_WEEKS[0];
}

/** platform_admin_overview's jsonb, picked apart key by key. */
export function toOverviewDto(raw: unknown, plans: PlanStats, now: Date, weeks: number = SIGNUP_WEEKS[0], revenue: RevenueMonth[] = []): AdminOverviewDto {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    generatedAt: now.toISOString(),
    weeks,
    users: num(o.users),
    companies: num(o.companies),
    demoCompanies: num(o.demoCompanies),
    paying: plans.paying.map((g) => ({ plan: g.plan, currency: g.currency, source: g.source, companies: g.companies })),
    trials: plans.trials,
    pastDue: plans.pastDue,
    mrr: plans.mrr.map((m) => ({ currency: m.currency, amountMinor: m.amountMinor })),
    mrrByPlan: plans.mrrByPlan.map((m) => ({ plan: m.plan, currency: m.currency, amountMinor: m.amountMinor })),
    signupsByWeek: list(o.signupsByWeek).map((w) => ({ week: str(w.week), users: num(w.users), companies: num(w.companies) })),
    invoicesByMonth: list(o.invoicesByMonth).map((m) => ({ month: str(m.month), count: num(m.count) })),
    countries: list(o.countries).map((c) => ({ country: str(c.country) || "?", companies: num(c.companies) })),
    revenueByMonth: revenue.map((r) => ({ month: r.month, currency: r.currency, source: r.source, payments: r.payments, amountMinor: r.amountMinor })),
  };
}

export const CUSTOMERS_PAGE_SIZE = 50;

/** `?page=` as a 1-based page number, clamped. */
export function pageNumber(raw: string | undefined): number {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= 10_000 ? n : 1;
}

/*
 * Sorting, search and filters of the customer list. platform_admin_companies
 * (0147) only pages in signup order, and changing what it can do would mean
 * a new migration of a SECURITY DEFINER function. So the service reads every
 * company through it in chunks (CUSTOMERS_MAX caps that) and this sorts,
 * searches and pages the masked DTOs in memory. Every parameter is checked
 * against a fixed list, as VoxelRank's admin does with its ORDER BY keys.
 */

/** How many companies the in-memory list reads at most; past that the list says it is truncated. */
export const CUSTOMERS_MAX = 5000;
export const CUSTOMERS_CHUNK = 200;
export const SEARCH_MAX = 100;

export const CUSTOMER_SORTS = ["created", "name", "plan", "trialEnds", "lastLogin", "lastActivity", "users", "invoices"] as const;
export type CustomerSort = (typeof CUSTOMER_SORTS)[number];
export type SortDir = "asc" | "desc";

/** Direction a column starts with when clicked: text and the trial end ascending, the rest biggest or newest first. */
export const DEFAULT_DIR: Record<CustomerSort, SortDir> = {
  created: "desc",
  name: "asc",
  plan: "desc",
  trialEnds: "asc",
  lastLogin: "desc",
  lastActivity: "desc",
  users: "desc",
  invoices: "desc",
};

const DAYS = (n: number) => n * DAY_MS;
const within = (iso: string | null, now: Date, days: number) => !!iso && now.getTime() - new Date(iso).getTime() < DAYS(days);

/**
 * The stat cards and the filter they open, one predicate for both, so a
 * card's number and the rows a click on it shows can never disagree.
 */
export const CUSTOMER_FILTERS = {
  paying: (c: AdminCustomerDto) => c.status === "paying",
  past_due: (c: AdminCustomerDto) => c.status === "past_due",
  trial: (c: AdminCustomerDto) => c.status === "trial",
  free: (c: AdminCustomerDto) => c.status === "free",
  dormant: (c: AdminCustomerDto) => c.dormant,
  trial_ending: (c: AdminCustomerDto, now: Date) =>
    c.status === "trial" && !!c.trialEndsAt && new Date(c.trialEndsAt).getTime() >= now.getTime() && new Date(c.trialEndsAt).getTime() - now.getTime() < DAYS(7),
  new30: (c: AdminCustomerDto, now: Date) => within(c.createdAt, now, 30),
  active7: (c: AdminCustomerDto, now: Date) => within(c.lastActivityAt, now, 7),
  inactive30: (c: AdminCustomerDto, now: Date) => !within(c.lastActivityAt, now, 30),
  no_invoices: (c: AdminCustomerDto) => c.invoiceCount === 0,
  unverified: (c: AdminCustomerDto) => !c.ownerEmailVerified,
} satisfies Record<string, (c: AdminCustomerDto, now: Date) => boolean>;
export type CustomerFilter = keyof typeof CUSTOMER_FILTERS;
export const CUSTOMER_FILTER_KEYS = Object.keys(CUSTOMER_FILTERS) as CustomerFilter[];

export interface CustomerQuery {
  page: number;
  sort: CustomerSort;
  dir: SortDir;
  /** Trimmed and capped at SEARCH_MAX; "" = no search. */
  q: string;
  filter: CustomerFilter | null;
  plan: PlanKey | null;
  country: string | null;
}

const PLAN_ORDER: PlanKey[] = ["free", "start", "plus", "business"];

/** The raw query string, each value checked against its whitelist; anything else falls back to the default. */
export function parseCustomerQuery(raw: Record<string, unknown>): CustomerQuery {
  const one = (k: string): string | undefined => {
    const v = raw[k];
    return typeof v === "string" ? v : undefined;
  };
  const sort = (CUSTOMER_SORTS as readonly string[]).includes(one("sort") ?? "") ? (one("sort") as CustomerSort) : "created";
  const dirRaw = one("dir");
  const dir: SortDir = dirRaw === "asc" || dirRaw === "desc" ? dirRaw : DEFAULT_DIR[sort];
  // Control characters out, whitespace folded: the term is only compared, never put into SQL.
  const q = (one("q") ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, SEARCH_MAX);
  const filterRaw = one("filter") ?? "";
  const filter = Object.prototype.hasOwnProperty.call(CUSTOMER_FILTERS, filterRaw) ? (filterRaw as CustomerFilter) : null;
  const planRaw = one("plan") ?? "";
  const plan = (PLAN_ORDER as string[]).includes(planRaw) ? (planRaw as PlanKey) : null;
  const countryRaw = (one("country") ?? "").toUpperCase();
  const country = /^[A-Z]{2}$/.test(countryRaw) ? countryRaw : null;
  return { page: pageNumber(one("page")), sort, dir, q, filter, plan, country };
}

/** Lowercase without diacritics, so "novak" finds "Novák". */
export function fold(s: string): string {
  return s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

function matchesSearch(c: AdminCustomerDto, q: string): boolean {
  if (!q) return true;
  const needle = fold(q);
  return [c.companyName, c.ownerEmail, c.country, c.ownerSignupSource].some((v) => !!v && fold(v).includes(needle));
}

const time = (iso: string | null) => (iso ? new Date(iso).getTime() : null);

function sortValue(c: AdminCustomerDto, sort: CustomerSort): number | string | null {
  switch (sort) {
    case "created":
      return time(c.createdAt);
    case "name":
      return c.companyName;
    case "plan":
      return PLAN_ORDER.indexOf(c.plan);
    case "trialEnds":
      return c.status === "trial" ? time(c.trialEndsAt) : null;
    case "lastLogin":
      return time(c.lastLoginAt);
    case "lastActivity":
      return time(c.lastActivityAt);
    case "users":
      return c.userCount;
    case "invoices":
      return c.invoiceCount;
  }
}

const collator = new Intl.Collator("cs", { sensitivity: "base", numeric: true });

/** Empty values last in both directions; ties by signup, newest first, then name, so paging never repeats a row. */
export function compareCustomers(sort: CustomerSort, dir: SortDir) {
  const sign = dir === "asc" ? 1 : -1;
  return (a: AdminCustomerDto, b: AdminCustomerDto): number => {
    const va = sortValue(a, sort);
    const vb = sortValue(b, sort);
    if (va === null && vb !== null) return 1;
    if (vb === null && va !== null) return -1;
    if (va !== null && vb !== null && va !== vb) {
      const cmp = typeof va === "string" && typeof vb === "string" ? collator.compare(va, vb) : (va as number) - (vb as number);
      if (cmp !== 0) return sign * cmp;
    }
    return (time(b.createdAt) ?? 0) - (time(a.createdAt) ?? 0) || collator.compare(a.companyName, b.companyName);
  };
}

export interface CustomersPageDto {
  page: number;
  pageSize: number;
  pages: number;
  /** Rows matching the search and filters. */
  total: number;
  /** Every company read, unfiltered. */
  grandTotal: number;
  /** CUSTOMERS_MAX was reached, so the oldest companies are not in the list. */
  truncated: boolean;
  query: Omit<CustomerQuery, "page">;
  /** Per stat card, over all companies (not the filtered list). */
  counts: Record<CustomerFilter, number>;
  /** Owners' signup sources over all companies, top 10. */
  sources: { source: string | null; companies: number }[];
  customers: AdminCustomerDto[];
}

export function queryCustomers(all: AdminCustomerDto[], query: CustomerQuery, now: Date, truncated = false): CustomersPageDto {
  const counts = Object.fromEntries(CUSTOMER_FILTER_KEYS.map((k) => [k, 0])) as Record<CustomerFilter, number>;
  const sources = new Map<string | null, number>();
  for (const c of all) {
    for (const k of CUSTOMER_FILTER_KEYS) if (CUSTOMER_FILTERS[k](c, now)) counts[k] += 1;
    sources.set(c.ownerSignupSource, (sources.get(c.ownerSignupSource) ?? 0) + 1);
  }
  const filter = query.filter ? CUSTOMER_FILTERS[query.filter] : null;
  const rows = all
    .filter(
      (c) =>
        (!filter || filter(c, now)) &&
        (!query.plan || c.plan === query.plan) &&
        (!query.country || (c.country ?? "").toUpperCase() === query.country) &&
        matchesSearch(c, query.q),
    )
    .sort(compareCustomers(query.sort, query.dir));
  const pages = Math.max(1, Math.ceil(rows.length / CUSTOMERS_PAGE_SIZE));
  // Past the last page shows the last one, not an empty table.
  const page = Math.min(query.page, pages);
  return {
    page,
    pageSize: CUSTOMERS_PAGE_SIZE,
    pages,
    total: rows.length,
    grandTotal: all.length,
    truncated,
    query: { sort: query.sort, dir: query.dir, q: query.q, filter: query.filter, plan: query.plan, country: query.country },
    counts,
    sources: [...sources.entries()]
      .map(([source, companies]) => ({ source, companies }))
      .sort((a, b) => b.companies - a.companies || (a.source ?? "").localeCompare(b.source ?? ""))
      .slice(0, 10),
    customers: rows.slice((page - 1) * CUSTOMERS_PAGE_SIZE, page * CUSTOMERS_PAGE_SIZE),
  };
}
