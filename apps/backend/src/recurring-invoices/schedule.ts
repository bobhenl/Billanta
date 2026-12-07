/**
 * Pure date/scheduling math for recurring invoice templates
 * (`drizzle/schema.ts`'s `recurringInvoiceTemplates`). Deliberately kept
 * free of any DB/Nest dependency so it can be unit-tested directly (see
 * `schedule.spec.ts`) — `RecurringInvoiceGenerationService` is the only
 * caller and does nothing more than wire these functions up to a
 * transaction.
 *
 * All dates are calendar days stored as UTC midnight (`next_run_date`,
 * `start_date`, `end_date` are `timestamptz` read back as `Date`).
 */

export type RecurringFrequency = "weekly" | "monthly" | "quarterly" | "yearly";
export type RecurringMode = "draft" | "auto";

const daysInMonth = (year: number, month: number) => new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

/**
 * Advances `from` by `frequency` x `intervalCount` — e.g. frequency=monthly,
 * intervalCount=2 => +2 months.
 *
 * Months are counted on the calendar, and the day is the schedule's own
 * day of the month (`anchorDay`, the start date's day) clamped to the
 * length of the target month: a schedule started on the 31st runs on
 * Feb 28 (29), Apr 30 and then on Mar 31 again, instead of drifting to the
 * 28th for good or rolling over into the next month. Without `anchorDay`
 * the day of `from` is the anchor.
 */
export function advanceNextRunDate(
  from: Date,
  frequency: RecurringFrequency,
  intervalCount: number,
  anchorDay: number = from.getUTCDate(),
): Date {
  const months = (n: number) => {
    const total = from.getUTCMonth() + n;
    const year = from.getUTCFullYear() + Math.floor(total / 12);
    const month = ((total % 12) + 12) % 12;
    return new Date(Date.UTC(year, month, Math.min(anchorDay, daysInMonth(year, month))));
  };

  switch (frequency) {
    case "weekly":
      return new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate() + 7 * intervalCount));
    case "monthly":
      return months(intervalCount);
    case "quarterly":
      return months(intervalCount * 3);
    case "yearly":
      return months(intervalCount * 12);
    default: {
      // Exhaustiveness guard — throws instead of silently no-op-ing if the
      // `recurring_frequency` Postgres enum (drizzle/schema.ts) ever grows a
      // value this function hasn't been taught about yet.
      const exhaustive: never = frequency;
      throw new Error(`Unknown recurring frequency: ${String(exhaustive)}`);
    }
  }
}

/**
 * The first run on or after `today`, stepping from `nextRunDate` on the
 * schedule's own calendar. A schedule resumed after a pause (or an edit
 * that left it in the past) starts again from today instead of making one
 * invoice for every period it missed. Returns the date and how many runs
 * were skipped.
 */
export function firstRunOnOrAfter(
  nextRunDate: Date,
  today: Date,
  frequency: RecurringFrequency,
  intervalCount: number,
  anchorDay: number,
): { date: Date; skipped: number } {
  let date = startOfUtcDay(nextRunDate);
  let skipped = 0;
  const target = startOfUtcDay(today).getTime();
  // Bounded: daily-ish steps over a few decades at most, never an endless loop on bad input.
  while (date.getTime() < target && skipped < 5000) {
    date = advanceNextRunDate(date, frequency, Math.max(1, intervalCount), anchorDay);
    skipped++;
  }
  return { date, skipped };
}

export interface DueCheckTemplate {
  isActive: boolean;
  nextRunDate: Date;
  deletedAt?: Date | null;
  endDate?: Date | null;
  maxRuns?: number | null;
  runsCount?: number;
}

/** Ran its last invoice: the count is used up or the next run falls after the end date. */
export function isScheduleEnded(template: DueCheckTemplate): boolean {
  if (template.maxRuns != null && (template.runsCount ?? 0) >= template.maxRuns) return true;
  if (template.endDate && startOfUtcDay(template.nextRunDate) > startOfUtcDay(template.endDate)) return true;
  return false;
}

export type ScheduleStatus = "active" | "paused" | "ended";

export function scheduleStatus(template: DueCheckTemplate): ScheduleStatus {
  if (isScheduleEnded(template)) return "ended";
  return template.isActive ? "active" : "paused";
}

/**
 * Single source of truth for "is this template due to run", used by
 * `RecurringInvoiceGenerationService` and directly unit-tested in
 * `schedule.spec.ts`. Paused, deleted and ended schedules never are.
 *
 * Date-only comparison: both `nextRunDate` and `asOf` are truncated to a
 * UTC calendar day before comparing, so a `nextRunDate` of "today at
 * midnight UTC" is due regardless of what time of day the cron actually
 * runs at.
 */
export function isTemplateDue(template: DueCheckTemplate, asOf: Date): boolean {
  if (!template.isActive || template.deletedAt) return false;
  if (isScheduleEnded(template)) return false;
  return startOfUtcDay(template.nextRunDate).getTime() <= startOfUtcDay(asOf).getTime();
}

export function startOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

/** A `YYYY-MM-DD` day (the company's local "today") as the UTC midnight the date columns use. */
export function dayToDate(day: string): Date {
  return new Date(`${day}T00:00:00.000Z`);
}

export function addDays(day: Date, days: number): Date {
  return new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate() + days));
}

/** Why an "issue and e-mail" run left a draft instead; null = issue it. */
export type AutoIssueSkip = "plan_lapsed" | "no_issuer" | "no_email" | "email_sealed" | "sealed";

/**
 * Whether a run of an "issue and e-mail automatically" schedule may issue.
 * Every refusal leaves the run's invoice as a draft and notifies the
 * company, so nothing is lost and nothing goes out that a person would not
 * have sent from the dashboard:
 * - the subscription must be active or trialing (the same check as
 *   `RequireActiveSubscription` on the Issue button);
 * - the person who switched the mode on must still be a member allowed to
 *   issue and send;
 * - the customer needs a readable e-mail address;
 * - the server must be able to read the document (no encrypted texts or
 *   amounts: those are issued from a member's browser).
 */
export function autoIssueSkip(input: {
  subscriptionStatus: string | null | undefined;
  issuerAllowed: boolean;
  contactEmail: string | null | undefined;
  emailSealed: boolean;
  documentSealed: boolean;
}): AutoIssueSkip | null {
  if (input.subscriptionStatus !== "active" && input.subscriptionStatus !== "trialing") return "plan_lapsed";
  if (!input.issuerAllowed) return "no_issuer";
  if (input.documentSealed) return "sealed";
  if (input.emailSealed) return "email_sealed";
  if (!input.contactEmail?.trim()) return "no_email";
  return null;
}
