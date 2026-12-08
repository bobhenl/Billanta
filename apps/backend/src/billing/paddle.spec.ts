import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  billingProvider,
  mapPaddleSubscriptionStatus,
  paddleApiBase,
  paddleEventSubscriptionId,
  paddlePriceId,
  paddleSubscriptionUpdate,
  paddleTenantRef,
  paddleTransactionReferralPayment,
  parsePaddlePriceIds,
  verifiedPaddleTenantId,
  verifyPaddleSignature,
  type PaddleSubscription,
  type PaddleTransaction,
} from "./paddle";

const SECRET = "pdl_ntfset_test_secret";
const BODY = '{"event_id":"evt_01","event_type":"subscription.updated","data":{"id":"sub_01"}}';
const NOW = 1_800_000_000_000;
const TS = String(NOW / 1000);

function sign(body: string, ts = TS, secret = SECRET): string {
  return createHmac("sha256", secret).update(`${ts}:${body}`).digest("hex");
}

describe("verifyPaddleSignature", () => {
  it("accepts a valid signature over the raw body", () => {
    expect(verifyPaddleSignature(Buffer.from(BODY), `ts=${TS};h1=${sign(BODY)}`, SECRET, NOW)).toEqual({ ok: true });
  });

  it("accepts when any of several h1 values matches (secret rotation)", () => {
    const header = `ts=${TS};h1=${sign(BODY, TS, "old_secret")};h1=${sign(BODY)}`;
    expect(verifyPaddleSignature(Buffer.from(BODY), header, SECRET, NOW)).toEqual({ ok: true });
  });

  it("rejects a signature made with another secret", () => {
    const header = `ts=${TS};h1=${sign(BODY, TS, "wrong_secret")}`;
    expect(verifyPaddleSignature(Buffer.from(BODY), header, SECRET, NOW)).toEqual({ ok: false, reason: "mismatch" });
  });

  it("rejects a tampered body", () => {
    const header = `ts=${TS};h1=${sign(BODY)}`;
    const tampered = BODY.replace("sub_01", "sub_02");
    expect(verifyPaddleSignature(Buffer.from(tampered), header, SECRET, NOW)).toEqual({ ok: false, reason: "mismatch" });
  });

  it("rejects a signature whose timestamp was changed", () => {
    const ts2 = String(Number(TS) + 1);
    expect(verifyPaddleSignature(Buffer.from(BODY), `ts=${ts2};h1=${sign(BODY)}`, SECRET, NOW)).toEqual({ ok: false, reason: "mismatch" });
  });

  it("rejects a stale or future timestamp outside the tolerance, even when correctly signed", () => {
    const old = String(Number(TS) - 61);
    const future = String(Number(TS) + 61);
    expect(verifyPaddleSignature(Buffer.from(BODY), `ts=${old};h1=${sign(BODY, old)}`, SECRET, NOW)).toEqual({ ok: false, reason: "stale" });
    expect(verifyPaddleSignature(Buffer.from(BODY), `ts=${future};h1=${sign(BODY, future)}`, SECRET, NOW)).toEqual({ ok: false, reason: "stale" });
    const edge = String(Number(TS) - 60);
    expect(verifyPaddleSignature(Buffer.from(BODY), `ts=${edge};h1=${sign(BODY, edge)}`, SECRET, NOW)).toEqual({ ok: true });
  });

  it("rejects a missing or malformed header", () => {
    expect(verifyPaddleSignature(Buffer.from(BODY), undefined, SECRET, NOW)).toEqual({ ok: false, reason: "missing" });
    expect(verifyPaddleSignature(undefined, `ts=${TS};h1=${sign(BODY)}`, SECRET, NOW)).toEqual({ ok: false, reason: "missing" });
    expect(verifyPaddleSignature(Buffer.from(BODY), `h1=${sign(BODY)}`, SECRET, NOW)).toEqual({ ok: false, reason: "malformed" });
    expect(verifyPaddleSignature(Buffer.from(BODY), `ts=${TS}`, SECRET, NOW)).toEqual({ ok: false, reason: "malformed" });
    expect(verifyPaddleSignature(Buffer.from(BODY), `ts=${TS};h1=zz`, SECRET, NOW)).toEqual({ ok: false, reason: "mismatch" });
  });
});

describe("tenant reference", () => {
  const tenantId = "8c0f7c62-1d1e-4a4e-9f0b-2b0e0c1b7a11";

  it("trusts only a tenant id signed with our secret", () => {
    const ref = paddleTenantRef(SECRET, tenantId);
    expect(verifiedPaddleTenantId(SECRET, { tenantId, ref })).toBe(tenantId);
    expect(verifiedPaddleTenantId(SECRET, { tenantId })).toBeNull();
    expect(verifiedPaddleTenantId(SECRET, { tenantId: "another-tenant", ref })).toBeNull();
    expect(verifiedPaddleTenantId("other_secret", { tenantId, ref })).toBeNull();
    expect(verifiedPaddleTenantId(SECRET, null)).toBeNull();
  });
});

describe("provider and environment", () => {
  it("keeps Stripe unless BILLING_PROVIDER is paddle", () => {
    expect(billingProvider({})).toBe("stripe");
    expect(billingProvider({ BILLING_PROVIDER: "stripe" })).toBe("stripe");
    expect(billingProvider({ BILLING_PROVIDER: "lemon" })).toBe("stripe");
    expect(billingProvider({ BILLING_PROVIDER: " Paddle " })).toBe("paddle");
  });

  it("uses the sandbox API only when asked to", () => {
    expect(paddleApiBase({ PADDLE_ENV: "sandbox" })).toBe("https://sandbox-api.paddle.com");
    expect(paddleApiBase({ PADDLE_ENV: "production" })).toBe("https://api.paddle.com");
    expect(paddleApiBase({})).toBe("https://api.paddle.com");
  });
});

describe("price ids", () => {
  const ids = parsePaddlePriceIds(
    JSON.stringify({
      "start.month.CZK": "pri_startmczk",
      "start.year.EUR": "pri_startyeur",
      "plus.month.USD.high": "pri_plusmusdhigh",
      "plus.month.CZK": "not-a-price",
      "gold.month.CZK": "pri_gold",
      "start.week.CZK": "pri_week",
    }),
  );

  it("maps plan, interval and currency to the configured price", () => {
    expect(paddlePriceId(ids, "start", "month", "CZK", "base")).toBe("pri_startmczk");
    expect(paddlePriceId(ids, "start", "year", "EUR", "base")).toBe("pri_startyeur");
    expect(paddlePriceId(ids, "start", "year", "CZK", "base")).toBeNull();
  });

  it("needs a tier-specific price for a non-base tier instead of falling back to the base list", () => {
    expect(paddlePriceId(ids, "plus", "month", "USD", "high")).toBe("pri_plusmusdhigh");
    expect(paddlePriceId(ids, "start", "month", "CZK", "high")).toBeNull();
  });

  it("drops malformed entries and malformed JSON", () => {
    expect(ids.size).toBe(3);
    expect(parsePaddlePriceIds("{not json").size).toBe(0);
    expect(parsePaddlePriceIds(undefined).size).toBe(0);
    expect(parsePaddlePriceIds("[1,2]").size).toBe(0);
  });
});

describe("subscription mapping", () => {
  const ids = parsePaddlePriceIds(JSON.stringify({ "plus.year.EUR": "pri_plusyeur" }));
  const base: PaddleSubscription = {
    id: "sub_01",
    status: "active",
    customer_id: "ctm_01",
    currency_code: "EUR",
    custom_data: { plan: "start" },
    current_billing_period: { starts_at: "2026-12-01T00:00:00Z", ends_at: "2027-12-01T00:00:00Z" },
    scheduled_change: null,
    items: [{ price: { id: "pri_plusyeur", billing_cycle: { interval: "year", frequency: 1 } } }],
  };

  it("maps statuses, failing towards past_due", () => {
    expect(mapPaddleSubscriptionStatus("active")).toBe("active");
    expect(mapPaddleSubscriptionStatus("trialing")).toBe("trialing");
    expect(mapPaddleSubscriptionStatus("past_due")).toBe("past_due");
    expect(mapPaddleSubscriptionStatus("canceled")).toBe("canceled");
    expect(mapPaddleSubscriptionStatus("paused")).toBe("canceled");
    expect(mapPaddleSubscriptionStatus("something_new")).toBe("past_due");
  });

  it("reads plan (price id over custom_data), interval, currency and period end", () => {
    expect(paddleSubscriptionUpdate(base, ids)).toEqual({
      status: "active",
      subscriptionPlan: "plus",
      subscriptionInterval: "year",
      paddleCustomerId: "ctm_01",
      paddleSubscriptionId: "sub_01",
      subscriptionCurrency: "EUR",
      subscriptionPeriodEnd: new Date("2027-12-01T00:00:00Z"),
      subscriptionCancelAt: null,
    });
  });

  it("falls back to custom_data for the plan when the price is not configured", () => {
    expect(paddleSubscriptionUpdate(base, new Map()).subscriptionPlan).toBe("start");
  });

  it("takes a scheduled cancel as cancel_at, but not a scheduled pause", () => {
    const cancel = paddleSubscriptionUpdate({ ...base, scheduled_change: { action: "cancel", effective_at: "2027-12-01T00:00:00Z" } }, ids);
    expect(cancel.subscriptionCancelAt).toEqual(new Date("2027-12-01T00:00:00Z"));
    const pause = paddleSubscriptionUpdate({ ...base, scheduled_change: { action: "pause", effective_at: "2027-12-01T00:00:00Z" } }, ids);
    expect(pause.subscriptionCancelAt).toBeNull();
  });

  it("drops the subscription id and cancel_at once it ended", () => {
    const ended = paddleSubscriptionUpdate({ ...base, status: "canceled", scheduled_change: { action: "cancel", effective_at: "2027-12-01T00:00:00Z" } }, ids);
    expect(ended.status).toBe("canceled");
    expect(ended.paddleSubscriptionId).toBeNull();
    expect(ended.subscriptionCancelAt).toBeNull();
  });

  it("ignores a billing cycle we don't sell", () => {
    const quarterly = paddleSubscriptionUpdate({ ...base, items: [{ price: { id: "pri_x", billing_cycle: { interval: "month", frequency: 3 } } }] }, ids);
    expect(quarterly.subscriptionInterval).toBeUndefined();
  });

  it("finds the subscription id of subscription and transaction events", () => {
    expect(paddleEventSubscriptionId({ event_id: "e", event_type: "subscription.updated", data: { id: "sub_01" } })).toBe("sub_01");
    expect(paddleEventSubscriptionId({ event_id: "e", event_type: "transaction.completed", data: { id: "txn_01", subscription_id: "sub_02" } })).toBe("sub_02");
    expect(paddleEventSubscriptionId({ event_id: "e", event_type: "transaction.completed", data: { id: "txn_01" } })).toBeNull();
  });
});

describe("paddleTransactionReferralPayment", () => {
  const txn: PaddleTransaction = {
    id: "txn_01",
    status: "completed",
    origin: "subscription_recurring",
    currency_code: "CZK",
    details: { totals: { total: "36300", tax: "6300" } },
    billing_period: { starts_at: "2026-12-01T00:00:00Z", ends_at: "2027-01-01T00:00:00Z" },
  };

  it("counts the amount without tax for a plan period", () => {
    expect(paddleTransactionReferralPayment(txn)).toEqual({ amountMinor: 30000, currency: "CZK", longPeriod: false });
    expect(paddleTransactionReferralPayment({ ...txn, origin: "web" })).not.toBeNull();
  });

  it("marks a yearly period as long", () => {
    const year = { ...txn, billing_period: { starts_at: "2026-12-01T00:00:00Z", ends_at: "2027-12-01T00:00:00Z" } };
    expect(paddleTransactionReferralPayment(year)?.longPeriod).toBe(true);
  });

  it("skips upgrades, unpaid, zero and unpriced-currency transactions", () => {
    expect(paddleTransactionReferralPayment({ ...txn, origin: "subscription_update" })).toBeNull();
    expect(paddleTransactionReferralPayment({ ...txn, status: "billed" })).toBeNull();
    expect(paddleTransactionReferralPayment({ ...txn, details: { totals: { total: "0", tax: "0" } } })).toBeNull();
    expect(paddleTransactionReferralPayment({ ...txn, currency_code: "XYZ" })).toBeNull();
  });
});
