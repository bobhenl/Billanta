import { ForbiddenException } from "@nestjs/common";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "../../drizzle/schema";
import { featureAccess, planAllows } from "./plan-access";
import { loadPlanSummary } from "./plan.guard";
import {
  addonOnPlan,
  FEATURE_MIN_PLAN,
  FEATURE_TASTE,
  isPackKey,
  packFor,
  PLAN_PARTNERS,
  RECURRING_ADDON_KEYS,
  RECURRING_ADDONS,
  upgradeFor,
  type PackKey,
  type PlanFeature,
  type PlanKey,
  type RecurringAddonKey,
} from "./plans";
import { remaining, tasteCounter, usageDay, usageLimit, usagePeriod, type UsageMetric } from "./usage";
import { activeAddons, consumeUsage, consumeWithPacks, packBalances, readUsage, spendPack } from "./usage.repository";

type TenantDb = PostgresJsDatabase<typeof schema>;

function planRequired(feature: PlanFeature, extra: Record<string, unknown> = {}) {
  return new ForbiddenException({ error: "plan_required", message: "This needs a higher plan", feature, plan: FEATURE_MIN_PLAN[feature], ...extra });
}

/**
 * Refuses `feature` below its plan with 403 `plan_required`. For routes
 * that can't use `@RequirePlan` because only part of what they do is gated
 * (e.g. adding a webhook, not removing one).
 */
export async function assertPlanFeature(db: TenantDb, tenantId: string, feature: PlanFeature): Promise<void> {
  const summary = await loadPlanSummary(db, tenantId);
  if (!summary || planAllows(summary, feature)) return;
  throw planRequired(feature);
}

/**
 * One use of a feature that has a taste (FEATURE_TASTE): free on its plan,
 * otherwise it spends one of the taste uses or is refused with 403
 * `plan_required` (with `taste` saying what the lower plan gets). Call it
 * right before the file goes out: the request transaction commits even when
 * the route later fails, so a use spent earlier would be lost on a 404.
 */
export async function spendFeature(db: TenantDb, tenantId: string, feature: PlanFeature, now = new Date()): Promise<"plan" | "taste" | "pack"> {
  const summary = await loadPlanSummary(db, tenantId, now);
  if (!summary || planAllows(summary, feature)) return "plan";
  const counter = tasteCounter(feature, now);
  if (counter) {
    const spent = await consumeUsage(db, tenantId, counter.metric, counter.period, counter.uses);
    if (spent.ok) return "taste";
  }
  // A pack bought earlier is spent even if the plan no longer sells it: it was paid for.
  if (isPackKey(feature) && (await spendPack(db, tenantId, feature))) return "pack";
  throw planRequired(feature, { ...(counter ? { taste: FEATURE_TASTE[feature] } : {}), pack: packFor(feature, summary.plan) });
}

/**
 * Counts one issued document. Free (enforced) stops at its monthly limit with
 * 403 `plan_required` / `feature: "documents"`; every other company is
 * counted too, so the dashboard can show the month's number.
 */
export async function countIssuedDocument(db: TenantDb, tenantId: string, now = new Date()): Promise<void> {
  const summary = await loadPlanSummary(db, tenantId, now);
  const limit = usageLimit(summary, "documents");
  const { spent } = await consumeWithPacks(db, tenantId, "documents", usagePeriod(now), limit, "documents");
  if (spent) return;
  throw new ForbiddenException({
    error: "plan_required",
    message: "The monthly document limit of this plan is used up",
    feature: "documents",
    plan: upgradeFor("documents", summary!.plan) ?? "start",
    limit,
    pack: packFor("documents", summary!.plan),
  });
}

/**
 * What a recurring add-on adds today (units x quantity), 0 when none runs or
 * the company's plan doesn't take it. A downgrade below the add-on's plans
 * pauses it rather than ending it, the same as members over the seat limit.
 */
export async function addonExtra(db: TenantDb, tenantId: string, plan: PlanKey, addon: RecurringAddonKey, now = new Date()): Promise<number> {
  if (!addonOnPlan(addon, plan)) return 0;
  const active = await activeAddons(db, tenantId, usageDay(now));
  return (active[addon] ?? 0) * RECURRING_ADDONS[addon].units;
}

export interface UsageMeter {
  used: number;
  limit: number | null;
  remaining: number | null;
  /** Units left in bought packs, drawn on after `remaining` hits 0. */
  packLeft: number;
}

/** This month's counters and what is left of each taste, for the dashboard. */
export async function usageOverview(db: TenantDb, tenantId: string, now = new Date()) {
  const summary = await loadPlanSummary(db, tenantId, now);
  const period = usagePeriod(now);
  const tastes = (Object.keys(FEATURE_TASTE) as PlanFeature[]).map((f) => ({ feature: f, counter: tasteCounter(f, now)! }));
  const monthly: UsageMetric[] = ["documents", "ai_credits", "api_requests", ...tastes.filter((t) => t.counter.period === period).map((t) => t.counter.metric)];
  const lifetime = tastes.filter((t) => t.counter.period !== period).map((t) => t.counter.metric);
  const rows = [...(await readUsage(db, tenantId, monthly, period)), ...(await readUsage(db, tenantId, lifetime, "all"))];
  const used = (metric: string) => rows.find((r) => r.metric === metric)?.count ?? 0;
  const packs = await packBalances(db, tenantId);
  const meter = (resource: "documents" | "ai_credits" | "api_requests"): UsageMeter => {
    const limit = usageLimit(summary, resource);
    return { used: used(resource), limit, remaining: remaining(limit, used(resource)), packLeft: packs[resource] ?? 0 };
  };
  const addons = await activeAddons(db, tenantId, usageDay(now));
  const plan = summary?.plan ?? "free";
  return {
    period,
    plan: summary?.plan ?? "free",
    enforced: summary?.enforced ?? false,
    documents: meter("documents"),
    aiCredits: meter("ai_credits"),
    apiRequests: meter("api_requests"),
    // Per gated feature: "plan" (included), "taste" (uses left), "pack"
    // (taste gone, bought uses left) or "locked".
    features: Object.fromEntries(
      (Object.keys(FEATURE_MIN_PLAN) as PlanFeature[]).map((f) => {
        const counter = tasteCounter(f, now);
        const usedTaste = counter ? used(counter.metric) : 0;
        const packLeft = isPackKey(f) ? (packs[f] ?? 0) : 0;
        const base = summary ? featureAccess(summary, f, usedTaste) : "plan";
        const access = base === "locked" && packLeft > 0 ? "pack" : base;
        return [
          f,
          {
            access,
            plan: FEATURE_MIN_PLAN[f],
            tasteLeft: counter && base !== "plan" ? Math.max(0, counter.uses - usedTaste) : null,
            packLeft,
            pack: base === "plan" ? null : packFor(f, plan),
          },
        ];
      }),
    ) as Record<PlanFeature, { access: "plan" | "taste" | "pack" | "locked"; plan: string; tasteLeft: number | null; packLeft: number; pack: PackKey | null }>,
    partnersLimit: summary?.enforced ? PLAN_PARTNERS[summary.plan] + (addonOnPlan("extra_partner", plan) ? (addons.extra_partner ?? 0) : 0) : null,
    // Recurring add-ons running today; `counts` is false when the plan doesn't take them.
    addons: Object.fromEntries(
      RECURRING_ADDON_KEYS.map((a) => [a, { quantity: addons[a] ?? 0, counts: addonOnPlan(a, plan) }]),
    ) as Record<RecurringAddonKey, { quantity: number; counts: boolean }>,
    packs,
  };
}
