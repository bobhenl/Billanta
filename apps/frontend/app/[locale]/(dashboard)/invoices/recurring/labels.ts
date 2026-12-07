import type { RecurringFrequency, ScheduleStatus } from './types';

export const STATUS_CLASSES: Record<ScheduleStatus, string> = {
  active: 'bg-success/15 text-success',
  paused: 'bg-warning/15 text-warning',
  ended: 'bg-muted text-muted-foreground'
};

/** "Monthly", "Every 2 months", "Every 3 weeks"… (the messages pluralise on `n`). */
export function intervalLabel(
  t: (key: `interval.${RecurringFrequency}`, values: { n: number }) => string,
  frequency: RecurringFrequency,
  n: number
): string {
  return t(`interval.${frequency}`, { n });
}

/** A run day stored as midnight UTC, shown as that calendar day wherever the server runs. */
export function formatRunDay(value: string | null | undefined, locale: string): string {
  if (!value) return '–';
  const date = new Date(value);
  return isNaN(date.getTime()) ? '–' : new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(date);
}
