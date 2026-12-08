import { intlLocale } from '@/i18n/locales';

/** Days from `today` (inclusive) that the holiday facts look ahead. */
export const LOOKAHEAD_DAYS = 365;

const addDays = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/**
 * The dates `perYear` gives for this year and the next that fall in the
 * coming LOOKAHEAD_DAYS, so a holiday list never shows days already past and
 * never runs empty in December.
 */
export function upcomingDates(today: string, perYear: (year: number) => readonly string[]): string[] {
  const year = Number(today.slice(0, 4));
  const end = addDays(today, LOOKAHEAD_DAYS);
  return [...new Set([...perYear(year), ...perYear(year + 1)])].filter((d) => d >= today && d < end).sort();
}

/** "6 January 2027, 27 May 2027" in the page language. */
export function formatDates(dates: readonly string[], locale: string): string {
  const fmt = new Intl.DateTimeFormat(intlLocale(locale), { dateStyle: 'long', timeZone: 'UTC' });
  return dates.map((d) => fmt.format(new Date(`${d}T12:00:00Z`))).join(', ');
}

export function formatPercent(rate: number, locale: string): string {
  return `${new Intl.NumberFormat(intlLocale(locale), { maximumFractionDigits: 3 }).format(rate)} %`;
}

export function formatMoney(amount: number, currency: string, locale: string): string {
  return new Intl.NumberFormat(intlLocale(locale), { style: 'currency', currency, maximumFractionDigits: 0 }).format(amount);
}
