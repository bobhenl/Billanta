import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  billingProvider,
  isPaddlePlanOnceTransaction,
  mapPaddleSubscriptionStatus,
  paddleOfferedKeys,
  paddlePlanOnceLine,
  paddlePlanOncePriceId,
  paddlePlanOnceReferralPayment,
  paddleAddonChange,
  paddleApiBase,
  paddleIntervalChange,
  paddlePackCheckout,
  paddlePackLines,
  paddlePriceRef,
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

  it("knows pack, add-on and one-time plan keys in every card currency", () => {
    const more = parsePaddlePriceIds(
      JSON.stringify({
        "pack.ai_credits.CZK": "pri_aicz",
        "addon.extra_user.month.EUR": "pri_usermeur",
        "pack.ai_credits.USD": "pri_aiusd",
        "plan_once.plus.year.PLN": "pri_onceplusypln",
        "plan_once.start.month.USD.high": "pri_oncestartmusdhigh",
        "pack.gold.CZK": "pri_x1",
        "addon.extra_user.week.EUR": "pri_x2",
        "plus.month.czk": "pri_x3",
        "pack.ai_credits.XYZ": "pri_x4",
        "plan_once.plus.year.PLN.mid": "pri_x5",
      }),
    );
    expect([...more.keys()]).toEqual([
      "pack.ai_credits.CZK",
      "addon.extra_user.month.EUR",
      "pack.ai_credits.USD",
      "plan_once.plus.year.PLN",
      "plan_once.start.month.USD.high",
    ]);
    expect(paddlePriceRef(more, "pri_aicz")).toEqual({ kind: "pack", pack: "ai_credits", currency: "CZK" });
    expect(paddlePriceRef(more, "pri_aiusd")).toEqual({ kind: "pack", pack: "ai_credits", currency: "USD" });
    expect(paddlePriceRef(more, "pri_usermeur")).toEqual({ kind: "addon", addon: "extra_user", interval: "month", currency: "EUR" });
    expect(paddlePriceRef(more, "pri_onceplusypln")).toEqual({ kind: "plan_once", plan: "plus", interval: "year", currency: "PLN", tier: "base" });
    expect(paddlePlanOncePriceId(more, "plus", "year", "PLN", "base")).toBe("pri_onceplusypln");
    expect(paddlePlanOncePriceId(more, "start", "month", "USD", "high")).toBe("pri_oncestartmusdhigh");
    expect(paddlePlanOncePriceId(more, "start", "month", "USD", "base")).toBeNull();
    // The subscription price is a different key.
    expect(paddlePriceId(more, "plus", "year", "PLN", "base")).toBeNull();
  });

  it("lists the keys a company on a tier can buy, tier suffix dropped", () => {
    const more = parsePaddlePriceIds(
      JSON.stringify({
        "start.month.EUR": "pri_1",
        "start.month.USD.high": "pri_2",
        "plan_once.start.month.EUR": "pri_3",
        "plan_once.start.month.USD.high": "pri_4",
        "pack.ai_credits.EUR": "pri_5",
        "addon.extra_user.month.EUR": "pri_6",
      }),
    );
    expect(paddleOfferedKeys(more, "base")).toEqual(["addon.extra_user.month.EUR", "pack.ai_credits.EUR", "plan_once.start.month.EUR", "start.month.EUR"]);
    expect(paddleOfferedKeys(more, "high")).toEqual(["addon.extra_user.month.EUR", "pack.ai_credits.EUR", "plan_once.start.month.USD", "start.month.USD"]);
  });
});

describe("one-time plan payments", () => {
  const ids = parsePaddlePriceIds(
    JSON.stringify({
      "plan_once.plus.year.EUR": "pri_onceplusyeur",
      "plan_once.start.month.EUR": "pri_oncestartmeur",
      "plus.year.EUR": "pri_plusyeur",
      "pack.ai_credits.EUR": "pri_aieur",
    }),
  );
  const txn = (items: PaddleTransaction["items"], extra: Partial<PaddleTransaction> = {}) =>
    ({ id: "txn_1", status: "completed", currency_code: "EUR", items, ...extra }) as PaddleTransaction;

  it("reads the plan and months from the item paid for", () => {
    expect(paddlePlanOnceLine(txn([{ price: { id: "pri_onceplusyeur" }, quantity: 1 }]), ids)).toEqual({
      plan: "plus",
      interval: "year",
      months: 12,
      currency: "EUR",
      capped: false,
      mixed: false,
    });
    expect(paddlePlanOnceLine(txn([{ price_id: "pri_oncestartmeur", quantity: 3 }, { price: { id: "pri_aieur" }, quantity: 1 }]), ids)).toMatchObject({
      plan: "start",
      months: 3,
    });
  });

  it("caps the periods and flags a mix it did not sell", () => {
    expect(paddlePlanOnceLine(txn([{ price: { id: "pri_oncestartmeur" }, quantity: 40 }]), ids)).toMatchObject({ months: 12, capped: true });
    expect(paddlePlanOnceLine(txn([{ price: { id: "pri_oncestartmeur" }, quantity: 1 }, { price: { id: "pri_onceplusyeur" }, quantity: 1 }]), ids)).toMatchObject({
      plan: "start",
      months: 1,
      mixed: true,
    });
  });

  it("ignores subscriptions, unfinished transactions and other prices", () => {
    const once = [{ price: { id: "pri_onceplusyeur" }, quantity: 1 }];
    expect(paddlePlanOnceLine(txn(once, { subscription_id: "sub_01" }), ids)).toBeNull();
    expect(paddlePlanOnceLine(txn(once, { status: "paid" }), ids)).toBeNull();
    expect(paddlePlanOnceLine(txn([{ price: { id: "pri_plusyeur" }, quantity: 1 }]), ids)).toBeNull();
    expect(paddlePlanOnceLine(txn([{ price: { id: "pri_aieur" }, quantity: 1 }]), ids)).toBeNull();
  });

  it("counts the payment without tax for the inviter, a year as a long period", () => {
    const paid = txn([], { details: { totals: { total: "14520", tax: "2520" } } });
    expect(paddlePlanOnceReferralPayment(paid, 12)).toEqual({ amountMinor: 12000, currency: "EUR", longPeriod: true });
    expect(paddlePlanOnceReferralPayment(paid, 1)).toEqual({ amountMinor: 12000, currency: "EUR", longPeriod: false });
    expect(paddlePlanOnceReferralPayment(txn([], { details: { totals: { total: "0", tax: "0" } } }), 1)).toBeNull();
  });

  it("recognises a refunded one-time plan transaction by its line items", () => {
    expect(isPaddlePlanOnceTransaction({ id: "t", details: { line_items: [{ id: "l", price_id: "pri_onceplusyeur" }] } } as PaddleTransaction, ids)).toBe(true);
    expect(isPaddlePlanOnceTransaction({ id: "t", details: { line_items: [{ id: "l", price_id: "pri_aieur" }] } } as PaddleTransaction, ids)).toBe(false);
  });
});

describe("Paddle items", () => {
  const ids = parsePaddlePriceIds(
    JSON.stringify({
      "plus.month.CZK": "pri_plusmczk",
      "plus.year.CZK": "pri_plusyczk",
      "addon.extra_user.month.CZK": "pri_usermczk",
      "addon.extra_user.year.CZK": "pri_useryczk",
      "pack.ai_credits.CZK": "pri_aicz",
    }),
  );
  const sub = (items: PaddleSubscription["items"]): PaddleSubscription => ({ id: "sub_01", status: "active", items });

  it("sends the whole item list with the add-on changed, and drops items that ended", () => {
    const s = sub([{ price: { id: "pri_plusmczk" }, quantity: 1 }, { price: { id: "pri_usermczk" }, quantity: 2 }, { status: "inactive", price: { id: "pri_old" }, quantity: 1 }]);
    expect(paddleAddonChange(s, ids, "extra_user", 5)).toEqual({ ok: true, was: 2, items: [{ price_id: "pri_plusmczk", quantity: 1 }, { price_id: "pri_usermczk", quantity: 5 }] });
    expect(paddleAddonChange(s, ids, "extra_user", 0)).toEqual({ ok: true, was: 2, items: [{ price_id: "pri_plusmczk", quantity: 1 }] });
    expect(paddleAddonChange(s, ids, "extra_user", 2)).toEqual({ ok: false, error: "addon_unchanged" });
    expect(paddleAddonChange(sub([{ price: { id: "pri_unknown" }, quantity: 1 }]), ids, "extra_user", 1)).toEqual({ ok: false, error: "subscription_not_changeable" });
  });

  it("switches the plan and every add-on to the other interval, or refuses", () => {
    const s = sub([{ price: { id: "pri_plusmczk" }, quantity: 1 }, { price: { id: "pri_usermczk" }, quantity: 2 }]);
    expect(paddleIntervalChange(s, ids, "year")).toEqual({ ok: true, items: [{ price_id: "pri_plusyczk", quantity: 1 }, { price_id: "pri_useryczk", quantity: 2 }] });
    expect(paddleIntervalChange(s, ids, "month")).toEqual({ ok: false, error: "same_interval" });
    const withStranger = sub([{ price: { id: "pri_plusmczk" }, quantity: 1 }, { price: { id: "pri_unknown" }, quantity: 1 }]);
    expect(paddleIntervalChange(withStranger, ids, "year")).toEqual({ ok: false, error: "subscription_not_changeable" });
    const noYearly = parsePaddlePriceIds(JSON.stringify({ "plus.month.CZK": "pri_plusmczk" }));
    expect(paddleIntervalChange(sub([{ price: { id: "pri_plusmczk" }, quantity: 1 }]), noYearly, "year")).toEqual({ ok: false, error: "price_not_configured" });
  });

  it("builds a signed pack checkout within the quantity limit", () => {
    const out = paddlePackCheckout(ids, SECRET, "tenant-1", { pack: "ai_credits", quantity: 3, currency: "CZK" });
    expect(out).toMatchObject({ ok: true, items: [{ price_id: "pri_aicz", quantity: 3 }], customData: { tenantId: "tenant-1", purpose: "pack" } });
    expect(out.ok && verifiedPaddleTenantId(SECRET, out.customData)).toBe("tenant-1");
    expect(paddlePackCheckout(ids, SECRET, "tenant-1", { pack: "ai_credits", quantity: 21, currency: "CZK" })).toEqual({ ok: false, error: "invalid_quantity" });
    expect(paddlePackCheckout(ids, SECRET, "tenant-1", { pack: "ai_credits", quantity: 1, currency: "EUR" })).toEqual({ ok: false, error: "price_not_configured" });
  });

  it("reads packs only from completed one-time transactions", () => {
    const txn = { id: "txn_1", status: "completed", items: [{ price: { id: "pri_aicz" }, quantity: 2 }, { price_id: "pri_plusmczk", quantity: 1 }] } as PaddleTransaction;
    expect(paddlePackLines(txn, ids)).toEqual([{ pack: "ai_credits", quantity: 2, capped: false }]);
    expect(paddlePackLines({ ...txn, status: "billed" }, ids)).toEqual([]);
    expect(paddlePackLines({ ...txn, subscription_id: "sub_01" }, ids)).toEqual([]);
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
