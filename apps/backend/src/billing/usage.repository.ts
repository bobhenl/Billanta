import { and, eq, inArray, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "../../drizzle/schema";
import type { PackKey, RecurringAddonKey } from "./plans";
import type { UsageMetric } from "./usage";

type TenantDb = PostgresJsDatabase<typeof schema>;

/**
 * Adds `amount` to a counter unless that would take it over `limit` (null =
 * no limit, always counted). The check and the increment are one statement:
 * the upsert's row lock makes a parallel request wait and re-check against
 * the new count, so the last unit cannot be spent twice. A refused call
 * changes nothing. Runs on whatever RLS-bound connection it is given.
 */
export async function consumeUsage(
  db: TenantDb,
  tenantId: string,
  metric: UsageMetric,
  period: string,
  limit: number | null,
  amount = 1,
): Promise<{ ok: boolean; count: number }> {
  const rows = await db.execute<{ count: number }>(sql`
    INSERT INTO tenant_usage (tenant_id, metric, period, count)
    SELECT ${tenantId}::uuid, ${metric}, ${period}, ${amount}::int
    WHERE ${limit}::int IS NULL OR ${amount}::int <= ${limit}::int
    ON CONFLICT (tenant_id, metric, period) DO UPDATE
      SET count = tenant_usage.count + EXCLUDED.count, updated_at = now()
      WHERE ${limit}::int IS NULL OR tenant_usage.count + EXCLUDED.count <= ${limit}::int
    RETURNING count`);
  const row = rows[0];
  if (row) return { ok: true, count: Number(row.count) };
  const [current] = await readUsage(db, tenantId, [metric], period);
  return { ok: false, count: current?.count ?? 0 };
}

/**
 * Takes `amount` units from the oldest pack of `pack` that still has them.
 * The UPDATE re-checks `used + amount <= units` on the row it locks, so two
 * parallel requests can never spend the same unit; when the row picked was
 * just emptied by the other one, the next pack is tried. Returns the pack's
 * id, or null when no pack has room.
 */
export async function spendPack(db: TenantDb, tenantId: string, pack: PackKey, amount = 1): Promise<string | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const rows = await db.execute<{ id: string }>(sql`
      UPDATE tenant_packs SET used = used + ${amount}::int
      WHERE id = (
        SELECT id FROM tenant_packs
        WHERE tenant_id = ${tenantId}::uuid AND pack = ${pack} AND used + ${amount}::int <= units
        ORDER BY created_at, id
        LIMIT 1
        FOR UPDATE
      ) AND used + ${amount}::int <= units
      RETURNING id`);
    if (rows[0]) return rows[0].id;
    const [left] = await db.execute<{ n: number }>(sql`
      SELECT count(*)::int AS n FROM tenant_packs
      WHERE tenant_id = ${tenantId}::uuid AND pack = ${pack} AND used + ${amount}::int <= units`);
    if (!left || Number(left.n) === 0) return null;
  }
  return null;
}

/** Where a spent unit came from, so a refund goes back to the same place. */
export type Spent = { from: "plan"; metric: UsageMetric; period: string; amount: number } | { from: "pack"; packId: string; amount: number };

/**
 * The plan's allowance first (consumeUsage against `limit`), then the oldest
 * pack. Null when both are used up; `count` is then the plan counter.
 */
export async function consumeWithPacks(
  db: TenantDb,
  tenantId: string,
  metric: UsageMetric,
  period: string,
  limit: number | null,
  pack: PackKey,
  amount = 1,
): Promise<{ spent: Spent | null; count: number }> {
  const plan = await consumeUsage(db, tenantId, metric, period, limit, amount);
  if (plan.ok) return { spent: { from: "plan", metric, period, amount }, count: plan.count };
  const packId = await spendPack(db, tenantId, pack, amount);
  return { spent: packId ? { from: "pack", packId, amount } : null, count: plan.count };
}

/** Gives back what `consumeWithPacks` took. */
export async function refundSpent(db: TenantDb, tenantId: string, spent: Spent): Promise<void> {
  if (spent.from === "plan") return refundUsage(db, tenantId, spent.metric, spent.period, spent.amount);
  await db.execute(sql`
    UPDATE tenant_packs SET used = greatest(used - ${spent.amount}::int, 0)
    WHERE id = ${spent.packId}::uuid AND tenant_id = ${tenantId}::uuid`);
}

/** Units left per pack, all packs of the company summed. Packs with nothing left are left out. */
export async function packBalances(db: TenantDb, tenantId: string): Promise<Partial<Record<PackKey, number>>> {
  const rows = await db.execute<{ pack: string; left: number }>(sql`
    SELECT pack, sum(units - used)::int AS left FROM tenant_packs
    WHERE tenant_id = ${tenantId}::uuid AND used < units
    GROUP BY pack`);
  return Object.fromEntries(rows.map((r) => [r.pack, Number(r.left)])) as Partial<Record<PackKey, number>>;
}

/**
 * Units of each recurring add-on live today (card items not ended, transfer
 * periods covering today). Whether they count on the current plan is the
 * caller's call (addonOnPlan).
 */
export async function activeAddons(db: TenantDb, tenantId: string, today: string): Promise<Partial<Record<RecurringAddonKey, number>>> {
  const rows = await db.execute<{ addon: string; quantity: number }>(sql`
    SELECT addon, sum(quantity)::int AS quantity FROM tenant_addons
    WHERE tenant_id = ${tenantId}::uuid AND ended_at IS NULL
      AND active_from <= ${today}::date AND (active_until IS NULL OR active_until >= ${today}::date)
    GROUP BY addon`);
  return Object.fromEntries(rows.map((r) => [r.addon, Number(r.quantity)])) as Partial<Record<RecurringAddonKey, number>>;
}

/** Gives back what a failed call took (an AI request the provider refused). */
export async function refundUsage(db: TenantDb, tenantId: string, metric: UsageMetric, period: string, amount = 1): Promise<void> {
  await db.execute(sql`
    UPDATE tenant_usage SET count = greatest(count - ${amount}::int, 0), updated_at = now()
    WHERE tenant_id = ${tenantId}::uuid AND metric = ${metric} AND period = ${period}`);
}

/** Current counts of `metrics` in one period; metrics with no row are left out. */
export async function readUsage(
  db: TenantDb,
  tenantId: string,
  metrics: UsageMetric[],
  period: string,
): Promise<{ metric: string; count: number }[]> {
  if (metrics.length === 0) return [];
  return db
    .select({ metric: schema.tenantUsage.metric, count: schema.tenantUsage.count })
    .from(schema.tenantUsage)
    .where(and(eq(schema.tenantUsage.tenantId, tenantId), eq(schema.tenantUsage.period, period), inArray(schema.tenantUsage.metric, metrics)));
}
