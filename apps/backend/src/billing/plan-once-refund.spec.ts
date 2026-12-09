import { describe, expect, it } from "vitest";
import { paddlePlanOnceReference, planOnceRefundKind, type PaddleAdjustment, type PaddleTransaction } from "./paddle";
import {
  applyPlanOnceRefund,
  parsePrepaidCredit,
  prepaidAfterRefund,
  prepaidCreditFor,
  type PlanOnceRefundKind,
  type PlanOnceRefundStore,
  type PrepaidState,
} from "./plan-once-refund";
import type { PaidPlan } from "./plans";

/** One company's prepaid columns and its Paddle rows in subscription_events, as the repository sees them. */
function company(prepaid: PrepaidState = { prepaidPlan: null, prepaidUntil: null }) {
  const state = { ...prepaid };
  const events = new Map<string, { type: string; payload: unknown }>();
  const store: PlanOnceRefundStore = {
    lockPrepaid: async () => ({ ...state }),
    eventPayload: async (id) => events.get(id)?.payload ?? null,
    insertEvent: async (id, type, payload) => (events.has(id) ? false : (events.set(id, { type, payload }), true)),
    setPrepaid: async (next) => void Object.assign(state, next),
  };
  /** What creditPrepaidPlan does: the marker row with the credit, then the new period. */
  const pay = (txn: string, plan: PaidPlan, months: number, today: string) => {
    const credit = prepaidCreditFor(state, plan, months, today);
    events.set(paddlePlanOnceReference(txn), { type: "plan_once.credited", payload: { transaction: { id: txn }, credit } });
    Object.assign(state, { prepaidPlan: plan, prepaidUntil: credit.until });
  };
  const refund = (txn: string, kind: PlanOnceRefundKind = "full", adj = `adj_${txn}`) =>
    applyPlanOnceRefund(store, { transactionId: txn, adjustmentId: adj, kind, adjustment: { id: adj } });
  const types = () => [...events.values()].map((e) => e.type);
  return { state, events, pay, refund, types };
}

describe("applyPlanOnceRefund", () => {
  it("takes back a fully refunded only payment and leaves what the company had before", async () => {
    const c = company();
    c.pay("txn_a", "plus", 1, "2026-01-10");
    expect(c.state).toEqual({ prepaidPlan: "plus", prepaidUntil: "2026-02-10" });
    await expect(c.refund("txn_a")).resolves.toMatchObject({ status: "reversed", removedDays: 31 });
    expect(c.state).toEqual({ prepaidPlan: null, prepaidUntil: null });
    expect(c.types()).toContain("plan_once.refunded");
  });

  it("reverses a payment once, however many refund events come for it", async () => {
    const c = company();
    c.pay("txn_a", "plus", 1, "2026-01-10");
    c.pay("txn_b", "plus", 12, "2026-01-20");
    await c.refund("txn_a");
    expect(c.state.prepaidUntil).toBe("2027-01-10");
    await expect(c.refund("txn_a")).resolves.toEqual({ status: "already_reversed" });
    await expect(c.refund("txn_a", "full", "adj_other")).resolves.toEqual({ status: "already_reversed" });
    await expect(c.refund("txn_a", "partial", "adj_late")).resolves.toEqual({ status: "already_reversed" });
    expect(c.state.prepaidUntil).toBe("2027-01-10");
    expect(c.types().filter((t) => t === "plan_once.refunded")).toHaveLength(1);
    expect(c.types()).not.toContain("plan_once.refund_review");
  });

  it("changes nothing when another delivery wrote the reversal between the lookup and the insert", async () => {
    const c = company();
    c.pay("txn_a", "plus", 1, "2026-01-10");
    const racing: PlanOnceRefundStore = {
      lockPrepaid: async () => ({ ...c.state }),
      eventPayload: async (id) => (id.startsWith("plan-once-refunded:") ? null : (c.events.get(id)?.payload ?? null)),
      insertEvent: async () => false,
      setPrepaid: async (next) => void Object.assign(c.state, next),
    };
    await expect(applyPlanOnceRefund(racing, { transactionId: "txn_a", adjustmentId: "adj", kind: "full", adjustment: {} })).resolves.toEqual({
      status: "already_reversed",
    });
    expect(c.state.prepaidUntil).toBe("2026-02-10");
  });

  it("keeps a period paid later whole: only the refunded payment's days come off", async () => {
    // A month (31 days) and then a year (365 days) on top of it.
    const a = company();
    a.pay("txn_a", "plus", 1, "2026-01-10");
    a.pay("txn_b", "plus", 12, "2026-01-20");
    expect(a.state.prepaidUntil).toBe("2027-02-10");
    await expect(a.refund("txn_a")).resolves.toMatchObject({ status: "reversed", removedDays: 31 });
    expect(a.state).toEqual({ prepaidPlan: "plus", prepaidUntil: "2027-01-10" });

    const b = company();
    b.pay("txn_a", "plus", 1, "2026-01-10");
    b.pay("txn_b", "plus", 12, "2026-01-20");
    await expect(b.refund("txn_b")).resolves.toMatchObject({ status: "reversed", removedDays: 365 });
    expect(b.state).toEqual({ prepaidPlan: "plus", prepaidUntil: "2026-02-10" });
  });

  it("goes back to the end of a running period the payment extended", async () => {
    const c = company({ prepaidPlan: "plus", prepaidUntil: "2026-01-31" });
    c.pay("txn_a", "plus", 1, "2026-01-10");
    expect(c.state.prepaidUntil).toBe("2026-02-28");
    await expect(c.refund("txn_a")).resolves.toMatchObject({ status: "reversed", removedDays: 28 });
    expect(c.state).toEqual({ prepaidPlan: "plus", prepaidUntil: "2026-01-31" });
  });

  it("gives back another plan's period the refunded payment had replaced", async () => {
    const c = company({ prepaidPlan: "start", prepaidUntil: "2026-03-01" });
    c.pay("txn_a", "plus", 1, "2026-01-10");
    expect(c.state).toEqual({ prepaidPlan: "plus", prepaidUntil: "2026-02-10" });
    await c.refund("txn_a");
    expect(c.state).toEqual({ prepaidPlan: "start", prepaidUntil: "2026-03-01" });
  });

  it("leaves the period of a partial refund and records it for staff", async () => {
    const c = company();
    c.pay("txn_a", "plus", 12, "2026-01-10");
    await expect(c.refund("txn_a", "partial")).resolves.toEqual({ status: "review", reason: "partial" });
    expect(c.state).toEqual({ prepaidPlan: "plus", prepaidUntil: "2027-01-10" });
    expect(c.types()).toContain("plan_once.refund_review");
    expect(c.types()).not.toContain("plan_once.refunded");
  });

  it("leaves the period of a chargeback for staff", async () => {
    const c = company();
    c.pay("txn_a", "plus", 1, "2026-01-10");
    await expect(c.refund("txn_a", "chargeback")).resolves.toEqual({ status: "review", reason: "chargeback" });
    expect(c.state.prepaidUntil).toBe("2026-02-10");
  });

  it("ignores a transaction that was never credited", async () => {
    const c = company({ prepaidPlan: "plus", prepaidUntil: "2026-05-01" });
    await expect(c.refund("txn_unknown")).resolves.toEqual({ status: "not_credited" });
    expect(c.state).toEqual({ prepaidPlan: "plus", prepaidUntil: "2026-05-01" });
    expect(c.events.size).toBe(0);
  });

  it("leaves it to staff when another plan has replaced the period since", async () => {
    const c = company();
    c.pay("txn_a", "plus", 1, "2026-01-10");
    c.pay("txn_b", "business", 1, "2026-01-15");
    await expect(c.refund("txn_a")).resolves.toEqual({ status: "review", reason: "plan_changed" });
    expect(c.state).toEqual({ prepaidPlan: "business", prepaidUntil: "2026-02-15" });
  });

  it("leaves it to staff when the credit row has no period details", async () => {
    const c = company({ prepaidPlan: "plus", prepaidUntil: "2026-02-10" });
    c.events.set(paddlePlanOnceReference("txn_old"), { type: "plan_once.credited", payload: { id: "txn_old" } });
    await expect(c.refund("txn_old")).resolves.toEqual({ status: "review", reason: "no_credit_details" });
    expect(c.state.prepaidUntil).toBe("2026-02-10");
  });
});

describe("prepaidAfterRefund", () => {
  it("never moves the end later than it is, even after a period was cut by hand", () => {
    const credit = prepaidCreditFor({ prepaidPlan: "plus", prepaidUntil: "2026-01-31" }, "plus", 1, "2026-01-10");
    // Staff cut the period to 2026-02-05 after the payment: 28 days off that, not back to 2026-01-31.
    expect(prepaidAfterRefund({ prepaidPlan: "plus", prepaidUntil: "2026-02-05" }, credit)).toEqual({
      ok: true,
      state: { prepaidPlan: "plus", prepaidUntil: "2026-01-08" },
      removedDays: 28,
    });
  });
});

describe("parsePrepaidCredit", () => {
  it("reads the credit and refuses a damaged one", () => {
    const credit = prepaidCreditFor({ prepaidPlan: null, prepaidUntil: null }, "start", 1, "2026-03-31");
    expect(credit).toEqual({ plan: "start", months: 1, from: "2026-03-31", until: "2026-04-30", previous: { prepaidPlan: null, prepaidUntil: null } });
    expect(parsePrepaidCredit(JSON.parse(JSON.stringify({ credit })))).toEqual(credit);
    expect(parsePrepaidCredit({ credit: { ...credit, plan: "gold" } })).toBeNull();
    expect(parsePrepaidCredit({ credit: { ...credit, until: "2026-03-01" } })).toBeNull();
    expect(parsePrepaidCredit({ id: "txn" })).toBeNull();
  });
});

describe("planOnceRefundKind", () => {
  const txn = { id: "txn", status: "completed", details: { totals: { total: "14520", grand_total: "14520" } } } as PaddleTransaction;
  const adj = (a: Partial<PaddleAdjustment>) => ({ id: "adj", action: "refund", status: "approved", ...a }) as PaddleAdjustment;

  it("tells a full refund from a partial one and a chargeback", () => {
    expect(planOnceRefundKind(adj({ type: "full" }), txn)).toBe("full");
    expect(planOnceRefundKind(adj({ type: "partial", totals: { total: "14520" } }), txn)).toBe("full");
    expect(planOnceRefundKind(adj({ type: "partial", totals: { total: "5000" } }), txn)).toBe("partial");
    expect(planOnceRefundKind(adj({ action: "chargeback", type: "full" }), txn)).toBe("chargeback");
  });
});
