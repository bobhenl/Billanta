import { isTaxDeadlineMarkKind, type TaxDeadlineMarks } from "@faktur/cz-compliance";
import { and, eq, gte } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { z } from "zod";
import * as schema from "../../drizzle/schema";

type TenantDb = PostgresJsDatabase<typeof schema>;

const DAY = 86_400_000;

/** How far from today a due day may be marked: last year's late filing to next year's calendar, not a typo in 1926. */
export const MARK_WINDOW_DAYS = 400;

const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
// A CZ / SK kind or a country-pack key (`gb.vat_quarterly`); both fit the varchar(32) column, so no migration.
const markKind = z.string().max(32).refine(isTaxDeadlineMarkKind, { message: "unknown_deadline_kind" });

export const markDoneSchema = z.object({
  kind: markKind,
  date: isoDay,
  done: z.boolean(),
});

export const muteSchema = z.object({
  kind: markKind,
  muted: z.boolean(),
});

/**
 * Whether `date` (YYYY-MM-DD) is a real calendar day within the mark window
 * around `today`. Rejects 2026-02-30 too, which Postgres would refuse with a
 * 500 instead of a clean 400.
 */
export function markableDay(date: string, today = new Date()): boolean {
  const [y, m, d] = date.split("-").map(Number);
  const day = new Date(y!, m! - 1, d!);
  if (day.getFullYear() !== y || day.getMonth() !== m! - 1 || day.getDate() !== d) return false;
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.abs(Math.round((day.getTime() - start.getTime()) / DAY)) <= MARK_WINDOW_DAYS;
}

/** Done marks from `since` on (YYYY-MM-DD) as occurrence keys, and every muted kind, in the request's tenant (RLS). */
export async function loadTaxDeadlineMarks(db: TenantDb, since: string): Promise<TaxDeadlineMarks> {
  const [done, muted] = await Promise.all([
    db
      .select({ kind: schema.taxDeadlineMarks.kind, dueDate: schema.taxDeadlineMarks.dueDate })
      .from(schema.taxDeadlineMarks)
      .where(gte(schema.taxDeadlineMarks.dueDate, since)),
    db.select({ kind: schema.taxDeadlineMutes.kind }).from(schema.taxDeadlineMutes),
  ]);
  return { done: done.map((r) => `${r.kind}:${r.dueDate}`), muted: muted.map((r) => r.kind) };
}

export async function setTaxDeadlineDone(db: TenantDb, tenantId: string, userId: string, input: z.infer<typeof markDoneSchema>) {
  if (input.done) {
    await db
      .insert(schema.taxDeadlineMarks)
      .values({ tenantId, kind: input.kind, dueDate: input.date, doneBy: userId })
      .onConflictDoNothing();
  } else {
    await db
      .delete(schema.taxDeadlineMarks)
      .where(and(eq(schema.taxDeadlineMarks.kind, input.kind), eq(schema.taxDeadlineMarks.dueDate, input.date)));
  }
}

export async function setTaxDeadlineMuted(db: TenantDb, tenantId: string, userId: string, input: z.infer<typeof muteSchema>) {
  if (input.muted) {
    await db.insert(schema.taxDeadlineMutes).values({ tenantId, kind: input.kind, mutedBy: userId }).onConflictDoNothing();
  } else {
    await db.delete(schema.taxDeadlineMutes).where(eq(schema.taxDeadlineMutes.kind, input.kind));
  }
}

/** YYYY-MM-DD of `days` before `now`, local time (the day the card's horizon starts at, give or take a week). */
export const daysBefore = (now: Date, days: number) => {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
