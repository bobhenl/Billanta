import type { PaidPlan } from "./plans";

/**
 * Calendar months on an ISO day: 31 Jan + 1 month is 28/29 Feb, not 3 Mar.
 * Postgres `date + make_interval(months => n)` clamps the same way, which is
 * what `mark_platform_proforma_paid` (0051) uses for a paid proforma.
 */
export function addMonths(isoDay: string, months: number): string {
  const d = new Date(`${isoDay}T00:00:00Z`);
  const day = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + months);
  if (d.getUTCDate() < day) d.setUTCDate(0);
  return d.toISOString().slice(0, 10);
}

/**
 * Where a payment for `months` of `plan` takes the prepaid period: on from
 * the end of a running period of the same plan, so paying early loses no
 * days, otherwise from today. `prepaidUntil` is the last day still covered.
 * Mirrors `mark_platform_proforma_paid`; credits (`ReferralsService.redeem`)
 * use it directly.
 */
export function prepaidUntilAfterPayment(
  current: { prepaidPlan: string | null; prepaidUntil: string | null },
  plan: PaidPlan,
  months: number,
  today: string,
): string {
  return addMonths(prepaidPaymentStart(current, plan, today), months);
}

/** The day a payment's months are added on to: the end of a running period of the same plan, else today. */
export function prepaidPaymentStart(
  current: { prepaidPlan: string | null; prepaidUntil: string | null },
  plan: PaidPlan,
  today: string,
): string {
  const running = current.prepaidPlan === plan && current.prepaidUntil !== null && current.prepaidUntil >= today;
  return running ? current.prepaidUntil! : today;
}

/** `isoDay` moved by `days` (negative goes back). */
export function addDays(isoDay: string, days: number): string {
  const d = new Date(`${isoDay}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Whole calendar days from `from` to `to`. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}
