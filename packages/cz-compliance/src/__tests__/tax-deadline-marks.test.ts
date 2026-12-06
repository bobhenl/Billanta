import { describe, expect, it } from 'vitest';
import { isTaxDeadlineKind, openTaxDeadlines, splitTaxDeadlines, taxDeadlineKey } from '../tax-deadline-marks.js';
import { upcomingTaxDeadlines, type TaxDeadline } from '../tax-deadlines.js';

const row = (kind: TaxDeadline['kind'], y: number, m: number, d: number): TaxDeadline => ({ kind, date: new Date(y, m - 1, d), daysLeft: 0 });

describe('taxDeadlineKey', () => {
  it('uses the local due day, padded', () => {
    expect(taxDeadlineKey(row('health', 2026, 2, 9))).toBe('health:2026-02-09');
    // Late evening: a UTC-based key would roll into the next day east of Greenwich or the previous one west of it.
    expect(taxDeadlineKey({ kind: 'social', date: new Date(2026, 11, 31, 23, 30) })).toBe('social:2026-12-31');
  });
});

describe('splitTaxDeadlines', () => {
  const list = [row('health', 2026, 12, 8), row('social', 2026, 12, 21), row('health', 2027, 1, 8), row('vat_monthly', 2026, 12, 28)];

  it('keeps everything open without marks', () => {
    expect(splitTaxDeadlines(list, { done: [], muted: [] })).toEqual({ open: list, done: [], muted: [] });
  });

  it('a done occurrence moves to done; the next one of the same kind stays open', () => {
    const r = splitTaxDeadlines(list, { done: ['health:2026-12-08'], muted: [] });
    expect(r.done).toEqual([list[0]]);
    expect(r.open).toEqual([list[1], list[2], list[3]]);
  });

  it('a muted kind hides all its occurrences, and muting wins over done', () => {
    const r = splitTaxDeadlines(list, { done: ['health:2026-12-08', 'vat_monthly:2026-12-28'], muted: ['health'] });
    expect(r.muted).toEqual([list[0], list[2]]);
    expect(r.done).toEqual([list[3]]);
    expect(r.open).toEqual([list[1]]);
  });

  it('a mark for another day of the kind does not match', () => {
    expect(openTaxDeadlines(list, { done: ['health:2026-12-07'], muted: [] })).toEqual(list);
  });

  it('works on computed rows: a holiday-moved due day is the key', () => {
    // 8 Feb 2026 is a Sunday, the advance moves to Monday 9 Feb.
    const rows = upcomingTaxDeadlines(['health'], new Date(2026, 1, 1), 10);
    expect(rows.map(taxDeadlineKey)).toEqual(['health:2026-02-09']);
    expect(openTaxDeadlines(rows, { done: ['health:2026-02-09'], muted: [] })).toEqual([]);
  });
});

describe('isTaxDeadlineKind', () => {
  it('accepts known kinds only', () => {
    expect(isTaxDeadlineKind('social')).toBe(true);
    expect(isTaxDeadlineKind('Social')).toBe(false);
    expect(isTaxDeadlineKind(3)).toBe(false);
  });
});
