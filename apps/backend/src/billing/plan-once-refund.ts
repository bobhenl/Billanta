import { paddlePlanOnceReference } from "./paddle";
import { isPaidPlan, type PaidPlan } from "./plans";
import { addDays, daysBetween, prepaidPaymentStart, prepaidUntilAfterPayment } from "./prepaid-period";

/** The prepaid columns of `tenants`. */
export interface PrepaidState {
  prepaidPlan: string | null;
  /** `YYYY-MM-DD`, the last day still paid. */
  prepaidUntil: string | null;
}

/**
 * What `creditPrepaidPlan` stores next to a one-time plan payment, so a
 * refund can take back exactly the days this payment added.
 */
export interface PrepaidCredit {
  plan: PaidPlan;
  months: number;
  /** The day the months were added on to: the end of a running period of the same plan, else the payment day. */
  from: string;
  /** prepaid_until right after the credit. */
  until: string;
  /** The prepaid columns right before it. */
  previous: PrepaidState;
}

/** The credit of a payment for `months` of `plan` made `today`; its `until` is the new prepaid_until. */
export function prepaidCreditFor(current: PrepaidState, plan: PaidPlan, months: number, today: string): PrepaidCredit {
  return {
    plan,
    months,
    from: prepaidPaymentStart(current, plan, today),
    until: prepaidUntilAfterPayment(current, plan, months, today),
    previous: { prepaidPlan: current.prepaidPlan, prepaidUntil: current.prepaidUntil },
  };
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const dayOrNull = (v: unknown): string | null => (typeof v === "string" && ISO_DAY.test(v) ? v : null);

/** The credit from a `plan_once.credited` row; null for a row without one (or a damaged one). */
export function parsePrepaidCredit(payload: unknown): PrepaidCredit | null {
  const c = (payload as { credit?: Record<string, unknown> } | null)?.credit;
  if (!c || typeof c !== "object") return null;
  const from = dayOrNull(c.from);
  const until = dayOrNull(c.until);
  const prev = (c.previous ?? {}) as Record<string, unknown>;
  if (!isPaidPlan(c.plan) || !from || !until || until < from || typeof c.months !== "number") return null;
  return {
    plan: c.plan,
    months: c.months,
    from,
    until,
    previous: { prepaidPlan: typeof prev.prepaidPlan === "string" ? prev.prepaidPlan : null, prepaidUntil: dayOrNull(prev.prepaidUntil) },
  };
}

export type PrepaidAfterRefund = { ok: true; state: PrepaidState; removedDays: number } | { ok: false; reason: "plan_changed" };

/**
 * The prepaid period once a fully refunded payment is taken out of it. The
 * payment added the days from `credit.from` to `credit.until`; exactly that
 * many days come off the current end, so periods paid later stay whole and
 * the end of the plan only ever moves back. When nothing paid later is left
 * beyond the day the payment started, the columns go back to what they were
 * before it: an ended or empty period, or another plan's period the payment
 * had replaced (the plan the company would have without this payment).
 * planSummary() treats an ended period like any expired prepaid period, so
 * the company drops to its subscription, trial or free plan with no job.
 *
 * Another plan on the company since then means the payment's days are no
 * longer there to take: that is left to staff.
 */
export function prepaidAfterRefund(current: PrepaidState, credit: PrepaidCredit): PrepaidAfterRefund {
  if (current.prepaidPlan !== credit.plan || !current.prepaidUntil) return { ok: false, reason: "plan_changed" };
  const removedDays = daysBetween(credit.from, credit.until);
  const shortened = addDays(current.prepaidUntil, -removedDays);
  if (shortened > credit.from) return { ok: true, state: { prepaidPlan: credit.plan, prepaidUntil: shortened }, removedDays };
  const prev = credit.previous;
  if (prev.prepaidPlan === credit.plan && prev.prepaidUntil) {
    // The same plan before: its old end, unless the period was cut shorter since.
    return { ok: true, state: { prepaidPlan: credit.plan, prepaidUntil: prev.prepaidUntil < shortened ? prev.prepaidUntil : shortened }, removedDays };
  }
  return { ok: true, state: { prepaidPlan: prev.prepaidPlan, prepaidUntil: prev.prepaidUntil }, removedDays };
}

export type PlanOnceRefundKind = "full" | "partial" | "chargeback";
export type PlanOnceReviewReason = "partial" | "chargeback" | "plan_changed" | "no_credit_details";

export type PlanOnceRefundResult =
  | { status: "reversed"; before: PrepaidState; after: PrepaidState; removedDays: number }
  | { status: "review"; reason: PlanOnceReviewReason }
  | { status: "already_reversed" }
  | { status: "not_credited" };

/** The database side, inside one RLS transaction of the company. */
export interface PlanOnceRefundStore {
  /** The company's prepaid columns, locked until the transaction ends. */
  lockPrepaid(): Promise<PrepaidState | null>;
  /** raw_payload of a Paddle row in subscription_events, or null. */
  eventPayload(providerEventId: string): Promise<unknown | null>;
  /** Inserts a Paddle row; false when the id is already there. */
  insertEvent(providerEventId: string, eventType: string, payload: object): Promise<boolean>;
  setPrepaid(state: PrepaidState): Promise<void>;
}

export const planOnceRefundedId = (transactionId: string) => `plan-once-refunded:${transactionId}`;
export const planOnceReviewId = (adjustmentId: string) => `plan-once-review:${adjustmentId}`;

/**
 * A refund of a one-time plan payment. The `plan_once.refunded` row is
 * written in the same transaction as the shortened period, with the tenant
 * row locked, so a payment is reversed once however many refund events
 * arrive for it. A transaction we never credited is ignored.
 */
export async function applyPlanOnceRefund(
  store: PlanOnceRefundStore,
  input: { transactionId: string; adjustmentId: string; kind: PlanOnceRefundKind; adjustment: object },
): Promise<PlanOnceRefundResult> {
  const current = await store.lockPrepaid();
  const creditRow = current ? await store.eventPayload(paddlePlanOnceReference(input.transactionId)) : null;
  if (!current || creditRow === null) return { status: "not_credited" };
  if ((await store.eventPayload(planOnceRefundedId(input.transactionId))) !== null) return { status: "already_reversed" };

  const review = async (reason: PlanOnceReviewReason): Promise<PlanOnceRefundResult> => {
    await store.insertEvent(planOnceReviewId(input.adjustmentId), "plan_once.refund_review", {
      transactionId: input.transactionId,
      reason,
      prepaid: current,
      adjustment: input.adjustment,
    });
    return { status: "review", reason };
  };

  // A partial refund leaves the period alone. What a part of the money is worth in days has no
  // single answer (a goodwill refund, a missed discount, VAT given back to a business buyer), so
  // it is recorded and logged for staff to decide, as a refunded proforma would be.
  if (input.kind !== "full") return review(input.kind);
  const credit = parsePrepaidCredit(creditRow);
  if (!credit) return review("no_credit_details");
  const next = prepaidAfterRefund(current, credit);
  if (!next.ok) return review(next.reason);

  const marked = await store.insertEvent(planOnceRefundedId(input.transactionId), "plan_once.refunded", {
    transactionId: input.transactionId,
    adjustmentId: input.adjustmentId,
    removedDays: next.removedDays,
    before: current,
    after: next.state,
  });
  if (!marked) return { status: "already_reversed" };
  await store.setPrepaid(next.state);
  return { status: "reversed", before: current, after: next.state, removedDays: next.removedDays };
}
