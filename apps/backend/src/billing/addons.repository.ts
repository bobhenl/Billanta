import { and, desc, eq, isNull, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "../../drizzle/schema";
import { PACKS, type PackKey, type RecurringAddonKey } from "./plans";

type TenantDb = PostgresJsDatabase<typeof schema>;

/**
 * Credits `quantity` packs as one row. `reference` (the Checkout session or
 * the proforma id) is unique, so a webhook delivered twice credits once.
 * Returns whether a row was written.
 */
export async function creditPack(
  db: TenantDb,
  tenantId: string,
  pack: PackKey,
  quantity: number,
  source: "card" | "transfer" | "admin",
  reference: string,
): Promise<boolean> {
  const rows = await db
    .insert(schema.tenantPacks)
    .values({ tenantId, pack, units: PACKS[pack].units * quantity, source, reference })
    .onConflictDoNothing({ target: schema.tenantPacks.reference })
    .returning({ id: schema.tenantPacks.id });
  return rows.length > 0;
}

/**
 * Takes back up to `units` unused units of the pack credited under
 * `reference`, for a refund. The app role may only move `used` (rows are
 * append-only otherwise), so refunded units are booked as used: the pack
 * then has nothing left to draw on. Units already used stay used. Returns
 * how many were taken back.
 */
export async function takeBackPackUnits(db: TenantDb, tenantId: string, reference: string, units: number): Promise<number> {
  if (units <= 0) return 0;
  const [row] = await db
    .select({ id: schema.tenantPacks.id, used: schema.tenantPacks.used })
    .from(schema.tenantPacks)
    .where(and(eq(schema.tenantPacks.tenantId, tenantId), eq(schema.tenantPacks.reference, reference)))
    .limit(1);
  if (!row) return 0;
  const [after] = await db
    .update(schema.tenantPacks)
    .set({ used: sql`LEAST(${schema.tenantPacks.units}, ${schema.tenantPacks.used} + ${units})` })
    .where(eq(schema.tenantPacks.id, row.id))
    .returning({ used: schema.tenantPacks.used });
  return Math.max(0, (after?.used ?? row.used) - row.used);
}

/**
 * Makes the card add-on rows match the subscription's add-on items: new
 * items start today, changed quantities are copied, items no longer on the
 * subscription (or all of them, when it ended) get `ended_at`. Ended rows
 * are kept for the history; a quantity of 0 is never stored as live.
 */
export async function syncCardAddons(
  db: TenantDb,
  tenantId: string,
  items: { stripeItemId: string; addon: RecurringAddonKey; quantity: number }[],
  today: string,
): Promise<void> {
  const now = new Date();
  const live = await db
    .select({ id: schema.tenantAddons.id, stripeItemId: schema.tenantAddons.stripeItemId })
    .from(schema.tenantAddons)
    .where(and(eq(schema.tenantAddons.tenantId, tenantId), eq(schema.tenantAddons.source, "card"), isNull(schema.tenantAddons.endedAt)));
  const keep = new Set(items.filter((i) => i.quantity > 0).map((i) => i.stripeItemId));
  for (const row of live) {
    if (row.stripeItemId && !keep.has(row.stripeItemId)) {
      await db.update(schema.tenantAddons).set({ endedAt: now, updatedAt: now }).where(eq(schema.tenantAddons.id, row.id));
    }
  }
  for (const item of items) {
    if (item.quantity <= 0) continue;
    await db
      .insert(schema.tenantAddons)
      .values({ tenantId, addon: item.addon, quantity: item.quantity, source: "card", stripeItemId: item.stripeItemId, activeFrom: today })
      .onConflictDoUpdate({
        target: schema.tenantAddons.stripeItemId,
        set: { quantity: item.quantity, endedAt: null, updatedAt: now },
        // An item id belongs to one subscription of one company; never move a row across tenants.
        setWhere: eq(schema.tenantAddons.tenantId, tenantId),
      });
  }
}

/** Packs with units left and add-on rows still running or ahead, newest first, for the billing page. */
export async function addonHoldings(db: TenantDb, tenantId: string, today: string) {
  const packs = await db
    .select({
      id: schema.tenantPacks.id,
      pack: schema.tenantPacks.pack,
      units: schema.tenantPacks.units,
      used: schema.tenantPacks.used,
      source: schema.tenantPacks.source,
      createdAt: schema.tenantPacks.createdAt,
    })
    .from(schema.tenantPacks)
    .where(and(eq(schema.tenantPacks.tenantId, tenantId), sql`${schema.tenantPacks.used} < ${schema.tenantPacks.units}`))
    .orderBy(schema.tenantPacks.createdAt);
  const addons = await db
    .select({
      id: schema.tenantAddons.id,
      addon: schema.tenantAddons.addon,
      quantity: schema.tenantAddons.quantity,
      source: schema.tenantAddons.source,
      activeFrom: schema.tenantAddons.activeFrom,
      activeUntil: schema.tenantAddons.activeUntil,
    })
    .from(schema.tenantAddons)
    .where(
      and(
        eq(schema.tenantAddons.tenantId, tenantId),
        isNull(schema.tenantAddons.endedAt),
        sql`(${schema.tenantAddons.activeUntil} IS NULL OR ${schema.tenantAddons.activeUntil} >= ${today}::date)`,
      ),
    )
    .orderBy(desc(schema.tenantAddons.createdAt));
  return { packs, addons };
}
