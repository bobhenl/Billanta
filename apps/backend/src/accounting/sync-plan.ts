import { fingerprint, type DraftEntry, type SourceType } from "./posting-rules";

/*
 * What one posting run changes, given what the sources say now and what the
 * ledger already holds. Pure, so idempotency is tested without a database
 * (sync-plan.spec.ts); the service only executes the plan.
 *
 *   - Same source, same fingerprint: nothing (that is what makes a re-run
 *     post nothing twice).
 *   - Same source, different fingerprint: storno of the old entry, then the
 *     new posting. Entries are never edited.
 *   - A live entry whose source no longer posts (invoice cancelled, payment
 *     unmatched): storno only.
 *   - A source on hold (it should post but cannot right now: no exchange
 *     rate, sealed amounts, waiting for review): left exactly as it is.
 *
 * Locked periods: nothing lands on or before `lockedThrough`. A posting or
 * storno that belongs there is booked on the first open day instead, which
 * is how a correction of a closed period is booked in practice.
 */

export interface LiveEntry {
  id: string;
  sourceType: SourceType;
  sourceId: string;
  fingerprint: string;
  entryDate: string;
}

export interface SyncPlan {
  /** Stornos first, then postings: the unique index allows one live entry per source. */
  reverse: { entry: LiveEntry; date: string }[];
  post: { draft: DraftEntry; date: string; fingerprint: string }[];
}

export const sourceKey = (s: { sourceType: string; sourceId: string }) => `${s.sourceType}:${s.sourceId}`;

/** The day after `day` (YYYY-MM-DD), in UTC so no time zone shifts it. */
export function nextDay(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** `date`, or the first open day when `date` falls into the locked period. */
export function openDate(date: string, lockedThrough: string | null): string {
  if (!lockedThrough || date > lockedThrough) return date;
  return nextDay(lockedThrough);
}

export function planSync(desired: DraftEntry[], live: LiveEntry[], hold: Set<string>, lockedThrough: string | null): SyncPlan {
  const liveByKey = new Map(live.map((e) => [sourceKey(e), e]));
  const plan: SyncPlan = { reverse: [], post: [] };
  const seen = new Set<string>();
  for (const draft of desired) {
    const key = sourceKey(draft);
    if (seen.has(key)) throw new Error(`duplicate_posting_source: ${key}`);
    seen.add(key);
    const fp = fingerprint(draft);
    const current = liveByKey.get(key);
    if (current?.fingerprint === fp) continue;
    if (current) plan.reverse.push({ entry: current, date: openDate(current.entryDate, lockedThrough) });
    plan.post.push({ draft, date: openDate(draft.date, lockedThrough), fingerprint: fp });
  }
  for (const entry of live) {
    const key = sourceKey(entry);
    if (seen.has(key) || hold.has(key)) continue;
    plan.reverse.push({ entry, date: openDate(entry.entryDate, lockedThrough) });
  }
  return plan;
}
