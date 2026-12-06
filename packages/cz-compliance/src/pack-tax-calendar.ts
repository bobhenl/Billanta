import { countryPack } from './countries/index.js';
import type { CountryDefaults, LocalizedText, ReturnSummaryForm, Source, TaxCalendar, TaxCalendarKind } from './countries/types.js';
import { isActiveCountry } from './tenant-country.js';

/**
 * Tax calendar, return summary and defaults of a country pack, for every
 * country whose pack has them. CZ and SK keep their own deadline modules
 * (tax-deadlines.ts), so they never come through here. Callers branch on
 * whether this returns something, never on a country code.
 */
export function packTaxCalendar(country: string | null | undefined): TaxCalendar | null {
  const code = (country ?? '').trim().toUpperCase();
  if (!code || isActiveCountry(code)) return null;
  return countryPack(code)?.taxCalendar ?? null;
}

export function packReturnSummary(country: string | null | undefined): ReturnSummaryForm | null {
  const code = (country ?? '').trim().toUpperCase();
  if (!code || isActiveCountry(code)) return null;
  return countryPack(code)?.returnSummary ?? null;
}

export function packDefaults(country: string | null | undefined): CountryDefaults | null {
  const code = (country ?? '').trim().toUpperCase();
  if (!code || isActiveCountry(code)) return null;
  return countryPack(code)?.defaults ?? null;
}

/**
 * Kinds a company can choose from: those reserved for tax-registered
 * businesses are left out when the company is not registered.
 */
export function packTaxCalendarKinds(country: string | null | undefined, taxRegistered: boolean): TaxCalendarKind[] {
  const cal = packTaxCalendar(country);
  if (!cal) return [];
  return cal.kinds.filter((k) => taxRegistered || !k.taxRegisteredOnly);
}

/** The keys shown when the company has not picked any. */
export function defaultPackTaxKeys(country: string | null | undefined, taxRegistered: boolean): string[] {
  return packTaxCalendarKinds(country, taxRegistered)
    .filter((k) => k.shownByDefault === 'all' || (k.shownByDefault === 'tax_registered' && taxRegistered))
    .map((k) => k.key);
}

/**
 * The saved choice (dashboard config `taxDeadlines`) narrowed to the keys
 * this country still has, or the defaults when nothing is saved. Keys of
 * another country (the company moved) or the CZ kinds are dropped.
 */
export function chosenPackTaxKeys(country: string | null | undefined, saved: readonly string[] | null | undefined, taxRegistered: boolean): string[] {
  if (!saved) return defaultPackTaxKeys(country, taxRegistered);
  const known = new Set(packTaxCalendarKinds(country, taxRegistered).map((k) => k.key));
  return saved.filter((k) => known.has(k));
}

export interface PackDeadline {
  key: string;
  /** YYYY-MM-DD */
  date: string;
  period?: { from: string; to: string };
  title: LocalizedText;
  appliesTo: LocalizedText;
  /** The real date is set by the tax office per taxpayer; this is the usual one. */
  estimated: boolean;
  source: Source;
}

const addDays = (iso: string, days: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/** Deadlines of the chosen kinds from `today` (YYYY-MM-DD) for `days` days, earliest first. */
export function upcomingPackDeadlines(
  country: string | null | undefined,
  keys: readonly string[],
  today: string,
  days: number,
): PackDeadline[] {
  const cal = packTaxCalendar(country);
  if (!cal || keys.length === 0) return [];
  const from = today.slice(0, 10);
  const to = addDays(from, days);
  const wanted = new Set(keys);
  const kinds = new Map(cal.kinds.map((k) => [k.key, k]));
  const year = Number(from.slice(0, 4));
  const out: PackDeadline[] = [];
  for (let y = year; y <= Number(to.slice(0, 4)); y++) {
    for (const d of cal.deadlines(y)) {
      const kind = kinds.get(d.key);
      if (!kind || !wanted.has(d.key) || d.date < from || d.date > to) continue;
      out.push({
        key: d.key,
        date: d.date,
        ...(d.period ? { period: d.period } : {}),
        title: kind.title,
        appliesTo: kind.appliesTo,
        estimated: kind.estimated === true,
        source: kind.source,
      });
    }
  }
  return out.sort((a, b) => (a.date === b.date ? a.key.localeCompare(b.key) : a.date < b.date ? -1 : 1));
}
