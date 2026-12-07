/**
 * The day for `?date=` on the exchange-rate endpoint, or null for "latest".
 * The regex alone lets 2026-13-45 through as an Invalid Date, which then fails
 * deep inside the rate fetchers; a calendar check turns it into "no date".
 */
export function rateDay(date: string | undefined): Date | null {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const [y, m, d] = date.split("-").map(Number);
  const day = new Date(y!, m! - 1, d!, 12);
  return day.getFullYear() === y && day.getMonth() === m! - 1 && day.getDate() === d ? day : null;
}
