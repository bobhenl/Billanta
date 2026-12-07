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
}

export function planStats(rows: PlanRow[], now: Date): PlanStats {
  const groups = new Map<string, PayingGroup>();
  const mrr = new Map<string, number>();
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
  }
  return {
    paying: [...groups.values()].sort((a, b) => b.companies - a.companies || a.plan.localeCompare(b.plan) || a.currency.localeCompare(b.currency)),
    trials,
    pastDue,
    mrr: [...mrr.entries()].map(([currency, amountMinor]) => ({ currency, amountMinor })).sort((a, b) => a.currency.localeCompare(b.currency)),
  };
}

export interface AdminOverviewDto extends PlanStats {
  generatedAt: string;
  users: number;
  companies: number;
  demoCompanies: number;
  signupsByWeek: { week: string; users: number; companies: number }[];
  invoicesByMonth: { month: string; count: number }[];
  countries: { country: string; companies: number }[];
}

const num = (v: unknown): number => (typeof v === "number" ? v : Number(v ?? 0) || 0);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? (v as Record<string, unknown>[]) : []);

/** platform_admin_overview's jsonb, picked apart key by key. */
export function toOverviewDto(raw: unknown, plans: PlanStats, now: Date): AdminOverviewDto {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    generatedAt: now.toISOString(),
    users: num(o.users),
    companies: num(o.companies),
    demoCompanies: num(o.demoCompanies),
    paying: plans.paying.map((g) => ({ plan: g.plan, currency: g.currency, source: g.source, companies: g.companies })),
    trials: plans.trials,
    pastDue: plans.pastDue,
    mrr: plans.mrr.map((m) => ({ currency: m.currency, amountMinor: m.amountMinor })),
    signupsByWeek: list(o.signupsByWeek).map((w) => ({ week: str(w.week), users: num(w.users), companies: num(w.companies) })),
    invoicesByMonth: list(o.invoicesByMonth).map((m) => ({ month: str(m.month), count: num(m.count) })),
    countries: list(o.countries).map((c) => ({ country: str(c.country) || "?", companies: num(c.companies) })),
  };
}

export const CUSTOMERS_PAGE_SIZE = 50;

/** `?page=` as a 1-based page number, clamped. */
export function pageNumber(raw: string | undefined): number {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= 10_000 ? n : 1;
}
