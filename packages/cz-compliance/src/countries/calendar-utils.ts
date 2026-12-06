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
