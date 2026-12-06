import { isPackTaxKey } from './pack-tax-deadlines.js';
import { TAX_DEADLINE_KINDS, type TaxDeadline, type TaxDeadlineKind } from './tax-deadlines.js';

/**
 * What a company did with its deadline reminders: occurrences it marked as
 * paid or filed, and kinds it does not want to be reminded of at all (e.g.
 * insurance advances paid by a standing order). Stored per company by the
 * backend (`tax_deadline_marks`, `tax_deadline_mutes`); applied the same way
 * by the dashboard card, the weekly digest and the calendar feed.
 */
export interface TaxDeadlineMarks {
  /** Occurrence keys (`taxDeadlineKey`) marked as done. */
  done: readonly string[];
  /** Kinds with reminders turned off. */
  muted: readonly string[];
}

export const NO_TAX_DEADLINE_MARKS: TaxDeadlineMarks = { done: [], muted: [] };

/** Local calendar day as YYYY-MM-DD (the due day the card shows, not a UTC instant). */
export const taxDeadlineDay = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/** Stable id of one occurrence: the kind plus its (moved) due day, e.g. `health:2026-12-08`. */
export const taxDeadlineKey = (d: Pick<TaxDeadline, 'kind' | 'date'>) => `${d.kind}:${taxDeadlineDay(d.date)}`;

export const isTaxDeadlineKind = (value: unknown): value is TaxDeadlineKind =>
  typeof value === 'string' && (TAX_DEADLINE_KINDS as readonly string[]).includes(value);

export interface MarkedTaxDeadlines<T> {
  /** Still to do and reminded of. */
  open: T[];
  /** Marked done (and not muted). */
  done: T[];
  /** Of a muted kind, done or not: muting wins, so a row is never counted twice. */
  muted: T[];
}

/** Splits deadlines into open, done and muted ones, keeping their order. */
export function splitTaxDeadlines<T extends Pick<TaxDeadline, 'kind' | 'date'>>(deadlines: readonly T[], marks: TaxDeadlineMarks): MarkedTaxDeadlines<T> {
  const done = new Set(marks.done);
  const muted = new Set(marks.muted);
  const out: MarkedTaxDeadlines<T> = { open: [], done: [], muted: [] };
  for (const d of deadlines) {
    if (muted.has(d.kind)) out.muted.push(d);
    else if (done.has(taxDeadlineKey(d))) out.done.push(d);
    else out.open.push(d);
  }
  return out;
}

/** Only what still needs a reminder (the weekly digest). */
export const openTaxDeadlines = <T extends Pick<TaxDeadline, 'kind' | 'date'>>(deadlines: readonly T[], marks: TaxDeadlineMarks): T[] =>
  splitTaxDeadlines(deadlines, marks).open;

/**
 * Pack deadlines (GB, DE, US…) use the same tables: the kind column holds the
 * pack key (`gb.vat_quarterly`, at most 32 characters, see PACK_TAX_KEY), so
 * an occurrence is `gb.vat_quarterly:2027-02-07` and a mute is the bare key.
 */
export const packTaxDeadlineKey = (d: { key: string; date: string }) => `${d.key}:${d.date.slice(0, 10)}`;

/** What the marks and mutes API accepts as a kind: a CZ / SK kind or a pack key. */
export const isTaxDeadlineMarkKind = (value: unknown): value is string =>
  isTaxDeadlineKind(value) || (typeof value === 'string' && isPackTaxKey(value));

/** `splitTaxDeadlines` for pack deadlines, keyed by `key` instead of the CZ kind. */
export function splitPackTaxDeadlines<T extends { key: string; date: string }>(deadlines: readonly T[], marks: TaxDeadlineMarks): MarkedTaxDeadlines<T> {
  const done = new Set(marks.done);
  const muted = new Set(marks.muted);
  const out: MarkedTaxDeadlines<T> = { open: [], done: [], muted: [] };
  for (const d of deadlines) {
    if (muted.has(d.key)) out.muted.push(d);
    else if (done.has(packTaxDeadlineKey(d))) out.done.push(d);
    else out.open.push(d);
  }
  return out;
}

export const openPackTaxDeadlines = <T extends { key: string; date: string }>(deadlines: readonly T[], marks: TaxDeadlineMarks): T[] =>
  splitPackTaxDeadlines(deadlines, marks).open;
