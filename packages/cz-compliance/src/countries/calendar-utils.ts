import type { CountryTaxDeadline, LocalizedText, Source } from './types.js';

/** Small date helpers shared by the pack tax calendars. All dates are ISO days. */

export const isoDay = (year: number, month: number, day: number): string =>
  new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10);

/** Last day of a month; month 13 is January of the next year. */
export const monthEnd = (year: number, month: number): string => isoDay(year, month + 1, 0);

/** The period of `months` months that ends with month `endMonth` of `endYear`. */
export const periodEnding = (endYear: number, endMonth: number, months: number): { from: string; to: string } => ({
  from: isoDay(endYear, endMonth - months + 1, 1),
  to: monthEnd(endYear, endMonth),
});

/** Moves an ISO day forward past weekends and the given holidays. */
export function rollForward(date: string, holidays: ReadonlySet<string>): string {
  const d = new Date(`${date}T00:00:00Z`);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6 || holidays.has(d.toISOString().slice(0, 10))) {
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return d.toISOString().slice(0, 10);
}

export const byDate = <T extends { date: string; key: string }>(a: T, b: T): number =>
  a.date.localeCompare(b.date) || a.key.localeCompare(b.key);

/**
 * Authoring shape of a keyed calendar (GB, US, AU…): a table of kinds plus a
 * function listing the dates. `keyedDeadlines` turns it into the
 * `CountryPack.deadlines()` list every pack calendar uses, so the dashboard,
 * digest, marks and mutes see one model. The key is stable
 * ('gb.vat_quarterly'): saved picks, marks and mutes store it, so never
 * rename a key – add a new one.
 */
export interface KeyedKind {
  /** '<country code in lower case>.<name>'. */
  key: string;
  title: LocalizedText;
  /** Who it concerns, shown under the title. */
  appliesTo: LocalizedText;
  /** Shown before the company picks its own kinds: to everyone, only to companies registered for the indirect tax, or only when chosen. */
  shownByDefault: 'all' | 'tax_registered' | 'opt_in';
  /** Never offered to a company that is not registered for the indirect tax. */
  taxRegisteredOnly?: boolean;
  /** The authority sets the real date per taxpayer (e.g. HK returns); this is the usual one. */
  estimated?: boolean;
  source: Source;
  /** ISO date this rule was last checked against the source. */
  checked: string;
}

export interface KeyedDeadline {
  key: string;
  /** ISO date, already moved off weekends and holidays when the rule says so. */
  date: string;
  /** The period the return or payment covers, ISO dates, when there is one. */
  period?: { from: string; to: string };
}

export interface KeyedCalendar {
  kinds: readonly KeyedKind[];
  /** Deadlines that fall in `year`, sorted by date. */
  deadlines(year: number): KeyedDeadline[];
}

/**
 * Checks of a keyed calendar's own table, which `countryPackProblems` no longer
 * sees once it is turned into `deadlines()`: unique, namespaced keys (the
 * stored columns are varchar(32)), https sources, a checked date, every
 * deadline with a kind, inside its year and sorted.
 */
export function keyedCalendarProblems(cal: KeyedCalendar, countryCode: string, year = 2026): string[] {
  const problems: string[] = [];
  const isoDate = /^\d{4}-\d{2}-\d{2}$/;
  const prefix = `${countryCode.toLowerCase()}.`;
  const keys = new Set<string>();
  for (const k of cal.kinds) {
    if (!k.key.startsWith(prefix) || !/^[a-z]{2}\.[a-z0-9_]{1,29}$/.test(k.key)) problems.push(`calendar key ${k.key}`);
    if (keys.has(k.key)) problems.push(`calendar key ${k.key} twice`);
    keys.add(k.key);
    if (!k.source.url.startsWith('https://')) problems.push(`calendar ${k.key} source is not https`);
    if (!isoDate.test(k.checked)) problems.push(`calendar ${k.key} checked date`);
  }
  for (const y of [year, year + 1]) {
    const list = cal.deadlines(y);
    if (list.length === 0) problems.push(`no calendar deadlines in ${y}`);
    list.forEach((d, i) => {
      if (!keys.has(d.key)) problems.push(`deadline key ${d.key} has no kind`);
      if (!isoDate.test(d.date) || !d.date.startsWith(`${y}-`)) problems.push(`deadline ${d.key} date ${d.date} not in ${y}`);
      if (i > 0 && list[i - 1]!.date > d.date) problems.push(`deadlines not sorted at ${d.date}`);
    });
  }
  return problems;
}

/** The calendar's deadlines in `year` as `CountryTaxDeadline`s (kind = the key without the country prefix). */
export function keyedDeadlines(cal: KeyedCalendar, year: number): CountryTaxDeadline[] {
  const kinds = new Map(cal.kinds.map((k) => [k.key, k]));
  return cal.deadlines(year).map((d) => {
    const k = kinds.get(d.key);
    if (!k) throw new Error(`deadline ${d.key} has no kind`);
    return {
      date: d.date,
      kind: d.key.slice(d.key.indexOf('.') + 1),
      title: k.title,
      appliesTo: k.appliesTo,
      // Every 'tax_registered' kind is taxRegisteredOnly, so the audience alone decides who sees it by default.
      audience: k.taxRegisteredOnly ? 'vat' : 'everyone',
      ...(d.period ? { period: d.period } : {}),
      ...(k.estimated ? { estimated: true } : {}),
      ...(k.shownByDefault === 'opt_in' ? { optIn: true } : {}),
      source: k.source,
      checked: k.checked,
    };
  });
}
