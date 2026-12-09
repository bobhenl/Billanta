import { createHmac } from "node:crypto";
import { BadRequestException } from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { paddleTenantRef, parsePaddlePriceIds } from "./paddle";
import { PaddleBillingService } from "./paddle-billing.service";
import type { PaddleClient } from "./paddle.client";
import type { SubscriptionEventsRepository } from "./subscription-events.repository";
import type { TenantBillingRepository } from "./tenant-billing.repository";

const SECRET = "pdl_ntfset_test_secret";
const TENANT = "8c0f7c62-1d1e-4a4e-9f0b-2b0e0c1b7a11";

function signed(payload: unknown, secret = SECRET) {
  const body = JSON.stringify(payload);
  const ts = String(Math.floor(Date.now() / 1000));
  const h1 = createHmac("sha256", secret).update(`${ts}:${body}`).digest("hex");
  return { raw: Buffer.from(body), header: `ts=${ts};h1=${h1}` };
}

const PRICES = { "plus.month.CZK": "pri_plusmczk", "pack.ai_credits.CZK": "pri_aicz", "addon.extra_user.month.CZK": "pri_usermczk" };

const ours = { tenantId: TENANT, ref: paddleTenantRef(SECRET, TENANT), plan: "plus", interval: "month" };

function subscriptionEvent(type: string, data: Record<string, unknown>, eventId = "evt_01") {
  return {
    event_id: eventId,
    event_type: type,
    occurred_at: "2026-12-08T10:00:00Z",
    data: {
      id: "sub_01",
      status: "active",
      customer_id: "ctm_01",
      currency_code: "CZK",
      custom_data: ours,
      current_billing_period: { starts_at: "2026-12-08T10:00:00Z", ends_at: "2027-01-08T10:00:00Z" },
      scheduled_change: null,
      items: [{ price: { id: "pri_plusmczk", billing_cycle: { interval: "month", frequency: 1 } } }],
      ...data,
    },
  };
}

describe("PaddleBillingService", () => {
  let tenantBilling: Record<string, ReturnType<typeof vi.fn>>;
  let events: Record<string, ReturnType<typeof vi.fn>>;
  let service: PaddleBillingService;
  let paddle: { priceIds: () => unknown; getTransaction: ReturnType<typeof vi.fn>; cancelNow: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    tenantBilling = {
      findTenantIdByPaddleSubscriptionId: vi.fn().mockResolvedValue(null),
      paddleSubscriptionIdOf: vi.fn().mockResolvedValue(null),
      updateSubscriptionStatus: vi.fn().mockResolvedValue(undefined),
      clearPastDue: vi.fn().mockResolvedValue(undefined),
      recordReferralPayment: vi.fn().mockResolvedValue(0),
      voidReferralReward: vi.fn().mockResolvedValue(false),
      syncCardAddons: vi.fn().mockResolvedValue(undefined),
      creditPack: vi.fn().mockResolvedValue(true),
      takeBackPackUnits: vi.fn().mockResolvedValue(0),
    };
    events = { insertIfNew: vi.fn().mockResolvedValue(true), markProcessed: vi.fn().mockResolvedValue(undefined) };
    const config = { get: (k: string) => (k === "PADDLE_WEBHOOK_SECRET" ? SECRET : undefined) } as unknown as ConfigService;
    paddle = {
      priceIds: () => parsePaddlePriceIds(JSON.stringify(PRICES)),
      getTransaction: vi.fn(),
      cancelNow: vi.fn().mockResolvedValue({ id: "sub_01", status: "canceled", items: [] }),
    };
    service = new PaddleBillingService(
      config,
      paddle as unknown as PaddleClient,
      tenantBilling as unknown as TenantBillingRepository,
      events as unknown as SubscriptionEventsRepository,
    );
  });

  it("rejects a bad signature before touching anything", async () => {
    const { raw, header } = signed(subscriptionEvent("subscription.created", {}), "wrong_secret");
    await expect(service.handleWebhook(raw, header)).rejects.toBeInstanceOf(BadRequestException);
    expect(events.insertIfNew).not.toHaveBeenCalled();
    expect(tenantBilling.updateSubscriptionStatus).not.toHaveBeenCalled();
  });

  it("fails loudly when the webhook secret is not configured", async () => {
    const bare = new PaddleBillingService({ get: () => undefined } as unknown as ConfigService, {} as PaddleClient, {} as TenantBillingRepository, {} as SubscriptionEventsRepository);
    const { raw, header } = signed(subscriptionEvent("subscription.created", {}));
    await expect(bare.handleWebhook(raw, header)).rejects.toThrow("PADDLE_WEBHOOK_SECRET");
  });

  it("applies subscription.created to the tenant named by our signed custom_data", async () => {
    const { raw, header } = signed(subscriptionEvent("subscription.created", {}));
    await expect(service.handleWebhook(raw, header)).resolves.toEqual({ received: true });
    expect(events.insertIfNew).toHaveBeenCalledWith(TENANT, "paddle", "evt_01", "subscription.created", expect.objectContaining({ id: "sub_01" }));
    expect(tenantBilling.updateSubscriptionStatus).toHaveBeenCalledWith(
      TENANT,
      "active",
      expect.objectContaining({ subscriptionPlan: "plus", subscriptionInterval: "month", paddleSubscriptionId: "sub_01", paddleCustomerId: "ctm_01", subscriptionCurrency: "CZK" }),
    );
    expect(events.markProcessed).toHaveBeenCalledWith(TENANT, "paddle", "evt_01");
  });

  it("ignores an unsigned tenant id in custom_data and falls back to the stored subscription", async () => {
    const forged = subscriptionEvent("subscription.canceled", { status: "canceled", custom_data: { tenantId: TENANT } });
    const { raw, header } = signed(forged);
    await expect(service.handleWebhook(raw, header)).resolves.toEqual({ received: true, skipped: "tenant-not-resolved" });
    expect(tenantBilling.findTenantIdByPaddleSubscriptionId).toHaveBeenCalledWith("sub_01");
    expect(tenantBilling.updateSubscriptionStatus).not.toHaveBeenCalled();
  });

  it("skips a duplicate delivery without side effects", async () => {
    events.insertIfNew.mockResolvedValue(false);
    const { raw, header } = signed(subscriptionEvent("subscription.updated", {}));
    await expect(service.handleWebhook(raw, header)).resolves.toEqual({ received: true, skipped: "duplicate" });
    expect(tenantBilling.updateSubscriptionStatus).not.toHaveBeenCalled();
    expect(events.markProcessed).not.toHaveBeenCalled();
  });

  it("ends the plan on subscription.canceled and voids a pending referral reward", async () => {
    tenantBilling.paddleSubscriptionIdOf.mockResolvedValue("sub_01");
    const { raw, header } = signed(subscriptionEvent("subscription.canceled", { status: "canceled" }));
    await service.handleWebhook(raw, header);
    expect(tenantBilling.updateSubscriptionStatus).toHaveBeenCalledWith(TENANT, "canceled", expect.objectContaining({ paddleSubscriptionId: null, subscriptionCancelAt: null }));
    expect(tenantBilling.voidReferralReward).toHaveBeenCalledWith(TENANT, "canceled");
  });

  it("marks past_due on subscription.past_due", async () => {
    tenantBilling.paddleSubscriptionIdOf.mockResolvedValue("sub_01");
    const { raw, header } = signed(subscriptionEvent("subscription.past_due", { status: "past_due" }));
    await service.handleWebhook(raw, header);
    expect(tenantBilling.updateSubscriptionStatus).toHaveBeenCalledWith(TENANT, "past_due", expect.anything());
    expect(tenantBilling.voidReferralReward).not.toHaveBeenCalled();
  });

  it("does not let an older subscription's cancellation end the running one", async () => {
    tenantBilling.paddleSubscriptionIdOf.mockResolvedValue("sub_new");
    const { raw, header } = signed(subscriptionEvent("subscription.canceled", { status: "canceled" }));
    await expect(service.handleWebhook(raw, header)).resolves.toEqual({ received: true, skipped: "stale-subscription" });
    expect(tenantBilling.updateSubscriptionStatus).not.toHaveBeenCalled();
    expect(events.markProcessed).toHaveBeenCalled();
  });

  it("starts the plan on the first transaction.completed and counts it for referrals", async () => {
    const { raw, header } = signed({
      event_id: "evt_02",
      event_type: "transaction.completed",
      data: {
        id: "txn_01",
        status: "completed",
        origin: "web",
        customer_id: "ctm_01",
        subscription_id: "sub_01",
        currency_code: "CZK",
        custom_data: ours,
        details: { totals: { total: "36300", tax: "6300" } },
        billing_period: { starts_at: "2026-12-08T10:00:00Z", ends_at: "2027-01-08T10:00:00Z" },
      },
    });
    await service.handleWebhook(raw, header);
    expect(tenantBilling.updateSubscriptionStatus).toHaveBeenCalledWith(
      TENANT,
      "active",
      expect.objectContaining({ paddleSubscriptionId: "sub_01", subscriptionPlan: "plus", subscriptionInterval: "month", subscriptionCancelAt: null }),
    );
    expect(tenantBilling.recordReferralPayment).toHaveBeenCalledWith(TENANT, { amountMinor: 30000, currency: "CZK", longPeriod: false });
  });

  it("clears past_due on a renewal transaction found by its subscription", async () => {
    tenantBilling.findTenantIdByPaddleSubscriptionId.mockResolvedValue(TENANT);
    const { raw, header } = signed({
      event_id: "evt_03",
      event_type: "transaction.completed",
      data: { id: "txn_02", status: "completed", origin: "subscription_recurring", subscription_id: "sub_01", currency_code: "CZK", details: { totals: { total: "36300", tax: "6300" } } },
    });
    await service.handleWebhook(raw, header);
    expect(tenantBilling.clearPastDue).toHaveBeenCalledWith(TENANT);
    expect(tenantBilling.updateSubscriptionStatus).not.toHaveBeenCalled();
    expect(tenantBilling.recordReferralPayment).toHaveBeenCalledTimes(1);
  });

  it("rejects a signed body that is not an event", async () => {
    const { raw, header } = signed({ hello: "world" });
    await expect(service.handleWebhook(raw, header)).rejects.toBeInstanceOf(BadRequestException);
  });

  it("keeps the add-on rows in step with the items Paddle bills", async () => {
    tenantBilling.paddleSubscriptionIdOf.mockResolvedValue("sub_01");
    const items = [{ price: { id: "pri_plusmczk" }, quantity: 1 }, { price: { id: "pri_usermczk" }, quantity: 3 }];
    const { raw, header } = signed(subscriptionEvent("subscription.updated", { items }));
    await service.handleWebhook(raw, header);
    expect(tenantBilling.syncCardAddons).toHaveBeenCalledWith(TENANT, [{ stripeItemId: "paddle:sub_01:extra_user", addon: "extra_user", quantity: 3 }], expect.any(String));

    tenantBilling.syncCardAddons.mockClear();
    const canceled = signed(subscriptionEvent("subscription.canceled", { status: "canceled", items }, "evt_09"));
    await service.handleWebhook(canceled.raw, canceled.header);
    expect(tenantBilling.syncCardAddons).toHaveBeenCalledWith(TENANT, [], expect.any(String));
  });
});

describe("PaddleBillingService packs and refunds", () => {
  const packData = {
    id: "txn_pack",
    status: "completed",
    origin: "web",
    subscription_id: null,
    currency_code: "CZK",
    custom_data: { tenantId: TENANT, ref: paddleTenantRef(SECRET, TENANT), purpose: "pack", pack: "ai_credits", quantity: "50" },
    items: [{ price: { id: "pri_aicz" }, quantity: 2 }],
    details: { totals: { total: "19800", grand_total: "19800" }, line_items: [{ id: "txnitm_1", price_id: "pri_aicz", quantity: 2, totals: { total: "19800" } }] },
  };
  const subData = {
    id: "txn_first",
    status: "completed",
    origin: "web",
    subscription_id: "sub_01",
    currency_code: "CZK",
    custom_data: ours,
    details: { totals: { total: "36300", grand_total: "36300" }, line_items: [{ id: "txnitm_p", price_id: "pri_plusmczk", quantity: 1, totals: { total: "36300" } }] },
  };
  const refund = (data: Record<string, unknown>, eventId = "evt_r1", type = "adjustment.created") => ({
    event_id: eventId,
    event_type: type,
    data: { id: "adj_01", action: "refund", status: "approved", type: "full", transaction_id: "txn_pack", ...data },
  });

  let tenantBilling: Record<string, ReturnType<typeof vi.fn>>;
  let events: Record<string, ReturnType<typeof vi.fn>>;
  let paddle: { priceIds: () => unknown; getTransaction: ReturnType<typeof vi.fn>; cancelNow: ReturnType<typeof vi.fn> };
  let service: PaddleBillingService;
  const seen = new Set<string>();

  beforeEach(() => {
    seen.clear();
    tenantBilling = {
      findTenantIdByPaddleSubscriptionId: vi.fn().mockResolvedValue(null),
      paddleSubscriptionIdOf: vi.fn().mockResolvedValue("sub_01"),
      updateSubscriptionStatus: vi.fn().mockResolvedValue(undefined),
      clearPastDue: vi.fn().mockResolvedValue(undefined),
      recordReferralPayment: vi.fn().mockResolvedValue(0),
      voidReferralReward: vi.fn().mockResolvedValue(false),
      syncCardAddons: vi.fn().mockResolvedValue(undefined),
      creditPack: vi.fn().mockResolvedValue(true),
      takeBackPackUnits: vi.fn().mockResolvedValue(0),
    };
    // Behaves like the unique (provider, provider_event_id) index.
    events = {
      insertIfNew: vi.fn(async (_t: string, _p: string, id: string) => (seen.has(id) ? false : (seen.add(id), true))),
      markProcessed: vi.fn().mockResolvedValue(undefined),
    };
    paddle = {
      priceIds: () => parsePaddlePriceIds(JSON.stringify(PRICES)),
      getTransaction: vi.fn().mockResolvedValue(packData),
      cancelNow: vi.fn().mockResolvedValue({ id: "sub_01", status: "canceled", items: [] }),
    };
    const config = { get: (k: string) => (k === "PADDLE_WEBHOOK_SECRET" ? SECRET : undefined) } as unknown as ConfigService;
    service = new PaddleBillingService(config, paddle as unknown as PaddleClient, tenantBilling as unknown as TenantBillingRepository, events as unknown as SubscriptionEventsRepository);
  });

  it("credits the packs that were paid for, not what custom_data claims, once per transaction", async () => {
    const { raw, header } = signed({ event_id: "evt_p1", event_type: "transaction.completed", data: packData });
    await expect(service.handleWebhook(raw, header)).resolves.toEqual({ received: true });
    expect(tenantBilling.creditPack).toHaveBeenCalledWith(TENANT, "ai_credits", 2, "paddle:txn_pack:ai_credits");
    // A pack is not a subscription payment: no plan change, no referral share.
    expect(tenantBilling.updateSubscriptionStatus).not.toHaveBeenCalled();
    expect(tenantBilling.recordReferralPayment).not.toHaveBeenCalled();

    tenantBilling.creditPack.mockClear();
    await expect(service.handleWebhook(raw, header)).resolves.toEqual({ received: true, skipped: "duplicate" });
    expect(tenantBilling.creditPack).not.toHaveBeenCalled();
  });

  it("caps an oversized pack quantity", async () => {
    const big = { ...packData, items: [{ price: { id: "pri_aicz" }, quantity: 500 }] };
    const { raw, header } = signed({ event_id: "evt_p2", event_type: "transaction.completed", data: big });
    await service.handleWebhook(raw, header);
    expect(tenantBilling.creditPack).toHaveBeenCalledWith(TENANT, "ai_credits", 20, "paddle:txn_pack:ai_credits");
  });

  it("does not credit a pack for an unsigned transaction", async () => {
    const forged = { ...packData, custom_data: { tenantId: TENANT } };
    const { raw, header } = signed({ event_id: "evt_p3", event_type: "transaction.completed", data: forged });
    await expect(service.handleWebhook(raw, header)).resolves.toEqual({ received: true, skipped: "tenant-not-resolved" });
    expect(tenantBilling.creditPack).not.toHaveBeenCalled();
  });

  it("takes back the units of a refunded pack once, found through the refunded transaction", async () => {
    const created = signed(refund({}));
    await service.handleWebhook(created.raw, created.header);
    expect(paddle.getTransaction).toHaveBeenCalledWith("txn_pack");
    // 2 packs of 50 AI credits.
    expect(tenantBilling.takeBackPackUnits).toHaveBeenCalledWith(TENANT, "paddle:txn_pack:ai_credits", 100);
    expect(tenantBilling.voidReferralReward).toHaveBeenCalledWith(TENANT, "refunded");
    expect(paddle.cancelNow).not.toHaveBeenCalled();

    // adjustment.updated for the same refund is a new event, but the refund is not applied twice.
    tenantBilling.takeBackPackUnits.mockClear();
    const updated = signed(refund({}, "evt_r2", "adjustment.updated"));
    await service.handleWebhook(updated.raw, updated.header);
    expect(tenantBilling.takeBackPackUnits).not.toHaveBeenCalled();
  });

  it("takes back the refunded share of a partial pack refund, rounded up", async () => {
    const partial = refund({ type: "partial", items: [{ item_id: "txnitm_1", type: "partial", amount: "5000", totals: { total: "5000" } }] });
    const { raw, header } = signed(partial);
    await service.handleWebhook(raw, header);
    // 5000 of 19800 of 100 units is 25.3.
    expect(tenantBilling.takeBackPackUnits).toHaveBeenCalledWith(TENANT, "paddle:txn_pack:ai_credits", 26);
  });

  it("ignores a refund that is not approved yet", async () => {
    const { raw, header } = signed(refund({ status: "pending_approval" }));
    await expect(service.handleWebhook(raw, header)).resolves.toEqual({ received: true, skipped: "tenant-not-resolved" });
    expect(paddle.getTransaction).not.toHaveBeenCalled();
    expect(tenantBilling.takeBackPackUnits).not.toHaveBeenCalled();
  });

  it("fails the delivery when the refunded transaction cannot be fetched, before recording it", async () => {
    paddle.getTransaction.mockRejectedValueOnce(new Error("paddle down"));
    const { raw, header } = signed(refund({}));
    await expect(service.handleWebhook(raw, header)).rejects.toThrow("paddle down");
    expect(events.insertIfNew).not.toHaveBeenCalled();
  });

  it("ends the subscription at once when the first plan payment is refunded in full", async () => {
    tenantBilling.findTenantIdByPaddleSubscriptionId.mockResolvedValue(TENANT);
    paddle.getTransaction.mockResolvedValue(subData);
    const { raw, header } = signed(refund({ transaction_id: "txn_first", subscription_id: "sub_01" }));
    await service.handleWebhook(raw, header);
    expect(paddle.cancelNow).toHaveBeenCalledWith("sub_01");
    expect(tenantBilling.updateSubscriptionStatus).toHaveBeenCalledWith(TENANT, "canceled", expect.objectContaining({ paddleSubscriptionId: null }));
    expect(tenantBilling.takeBackPackUnits).not.toHaveBeenCalled();
  });

  it("keeps the subscription after a partial refund of the first payment or a refund of a renewal", async () => {
    tenantBilling.findTenantIdByPaddleSubscriptionId.mockResolvedValue(TENANT);
    paddle.getTransaction.mockResolvedValue(subData);
    const partial = signed(refund({ id: "adj_02", type: "partial", transaction_id: "txn_first", subscription_id: "sub_01", totals: { total: "10000" } }));
    await service.handleWebhook(partial.raw, partial.header);
    paddle.getTransaction.mockResolvedValue({ ...subData, id: "txn_renew", origin: "subscription_recurring" });
    const renewal = signed(refund({ id: "adj_03", transaction_id: "txn_renew", subscription_id: "sub_01" }, "evt_r3"));
    await service.handleWebhook(renewal.raw, renewal.header);
    expect(paddle.cancelNow).not.toHaveBeenCalled();
    expect(tenantBilling.voidReferralReward).toHaveBeenCalledTimes(2);
  });
});

describe("PaddleBillingService – a plan period paid once by card", () => {
  const ONCE_PRICES = { ...PRICES, "plan_once.plus.year.EUR": "pri_onceplusyeur", "plan_once.start.month.EUR": "pri_oncestartmeur" };
  const onceData = {
    id: "txn_once",
    status: "completed",
    origin: "web",
    subscription_id: null,
    currency_code: "EUR",
    // custom_data names Start for a month; what was paid (the item) is Plus for a year, and that wins.
    custom_data: { ...ours, plan: "start", interval: "month", purpose: "plan_once" },
    items: [{ price: { id: "pri_onceplusyeur" }, quantity: 1 }],
    details: { totals: { total: "14520", tax: "2520", grand_total: "14520" }, line_items: [{ id: "txnitm_o", price_id: "pri_onceplusyeur", quantity: 1, totals: { total: "14520" } }] },
  };

  let tenantBilling: Record<string, ReturnType<typeof vi.fn>>;
  let events: Record<string, ReturnType<typeof vi.fn>>;
  let paddle: { priceIds: () => unknown; getTransaction: ReturnType<typeof vi.fn>; cancelNow: ReturnType<typeof vi.fn> };
  let service: PaddleBillingService;
  const seen = new Set<string>();
  const credited = new Set<string>();

  beforeEach(() => {
    seen.clear();
    credited.clear();
    tenantBilling = {
      findTenantIdByPaddleSubscriptionId: vi.fn().mockResolvedValue(null),
      paddleSubscriptionIdOf: vi.fn().mockResolvedValue(null),
      updateSubscriptionStatus: vi.fn().mockResolvedValue(undefined),
      clearPastDue: vi.fn().mockResolvedValue(undefined),
      recordReferralPayment: vi.fn().mockResolvedValue(0),
      voidReferralReward: vi.fn().mockResolvedValue(false),
      syncCardAddons: vi.fn().mockResolvedValue(undefined),
      creditPack: vi.fn().mockResolvedValue(true),
      takeBackPackUnits: vi.fn().mockResolvedValue(0),
      // Behaves like the marker row: a reference is credited once.
      creditPrepaidPlan: vi.fn(async (_t: string, _p: string, _m: number, ref: string) => (credited.has(ref) ? null : (credited.add(ref), "2027-12-09"))),
      refundPrepaidPlan: vi.fn().mockResolvedValue({ status: "reversed", removedDays: 365, before: {}, after: {} }),
    };
    events = {
      insertIfNew: vi.fn(async (_t: string, _p: string, id: string) => (seen.has(id) ? false : (seen.add(id), true))),
      markProcessed: vi.fn().mockResolvedValue(undefined),
    };
    paddle = {
      priceIds: () => parsePaddlePriceIds(JSON.stringify(ONCE_PRICES)),
      getTransaction: vi.fn().mockResolvedValue(onceData),
      cancelNow: vi.fn(),
    };
    const config = { get: (k: string) => (k === "PADDLE_WEBHOOK_SECRET" ? SECRET : undefined) } as unknown as ConfigService;
    service = new PaddleBillingService(config, paddle as unknown as PaddleClient, tenantBilling as unknown as TenantBillingRepository, events as unknown as SubscriptionEventsRepository);
  });

  it("credits the paid plan and period as prepaid time, without touching the subscription", async () => {
    const { raw, header } = signed({ event_id: "evt_o1", event_type: "transaction.completed", data: onceData });
    await expect(service.handleWebhook(raw, header)).resolves.toEqual({ received: true });
    expect(tenantBilling.creditPrepaidPlan).toHaveBeenCalledWith(
      TENANT,
      "plus",
      12,
      "plan-once:txn_once",
      expect.objectContaining({ id: "txn_once" }),
      expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    );
    expect(tenantBilling.updateSubscriptionStatus).not.toHaveBeenCalled();
    expect(tenantBilling.creditPack).not.toHaveBeenCalled();
    // Without tax, and a year is a long period for the inviter's reward.
    expect(tenantBilling.recordReferralPayment).toHaveBeenCalledWith(TENANT, { amountMinor: 12000, currency: "EUR", longPeriod: true });
  });

  it("credits a transaction once, even when Paddle sends it again under a new event id", async () => {
    const first = signed({ event_id: "evt_o1", event_type: "transaction.completed", data: onceData });
    const again = signed({ event_id: "evt_o2", event_type: "transaction.completed", data: onceData });
    await service.handleWebhook(first.raw, first.header);
    await service.handleWebhook(first.raw, first.header);
    await service.handleWebhook(again.raw, again.header);
    expect(tenantBilling.creditPrepaidPlan).toHaveBeenCalledTimes(2);
    expect(credited.size).toBe(1);
    expect(tenantBilling.recordReferralPayment).toHaveBeenCalledTimes(1);
  });

  it("credits a month for a monthly one-time price", async () => {
    const month = { ...onceData, id: "txn_m", items: [{ price: { id: "pri_oncestartmeur" }, quantity: 1 }] };
    const { raw, header } = signed({ event_id: "evt_o3", event_type: "transaction.completed", data: month });
    await service.handleWebhook(raw, header);
    expect(tenantBilling.creditPrepaidPlan).toHaveBeenCalledWith(TENANT, "start", 1, "plan-once:txn_m", expect.anything(), expect.any(String));
    expect(tenantBilling.recordReferralPayment).toHaveBeenCalledWith(TENANT, expect.objectContaining({ longPeriod: false }));
  });

  it("credits nothing for an unsigned or unfinished transaction", async () => {
    const forged = signed({ event_id: "evt_o4", event_type: "transaction.completed", data: { ...onceData, custom_data: { tenantId: TENANT } } });
    await service.handleWebhook(forged.raw, forged.header);
    const billed = signed({ event_id: "evt_o5", event_type: "transaction.completed", data: { ...onceData, status: "billed" } });
    await service.handleWebhook(billed.raw, billed.header);
    expect(tenantBilling.creditPrepaidPlan).not.toHaveBeenCalled();
  });

  const onceRefund = (data: Record<string, unknown>, eventId = "evt_or", type = "adjustment.created") =>
    signed({ event_id: eventId, event_type: type, data: { id: "adj_o", action: "refund", status: "approved", type: "full", transaction_id: "txn_once", ...data } });

  it("reverses a fully refunded one-time period once and cancels nothing", async () => {
    const created = onceRefund({});
    await service.handleWebhook(created.raw, created.header);
    expect(tenantBilling.refundPrepaidPlan).toHaveBeenCalledWith(TENANT, {
      transactionId: "txn_once",
      adjustmentId: "adj_o",
      kind: "full",
      adjustment: expect.objectContaining({ id: "adj_o" }),
    });
    // The same delivery again, and adjustment.updated for the same refund: not applied twice.
    await service.handleWebhook(created.raw, created.header);
    const updated = onceRefund({}, "evt_or2", "adjustment.updated");
    await service.handleWebhook(updated.raw, updated.header);
    expect(tenantBilling.refundPrepaidPlan).toHaveBeenCalledTimes(1);
    expect(paddle.cancelNow).not.toHaveBeenCalled();
    expect(tenantBilling.voidReferralReward).toHaveBeenCalledWith(TENANT, "refunded");
  });

  it("passes a partial refund and a chargeback on as such", async () => {
    const partial = onceRefund({ type: "partial", totals: { total: "5000" } });
    await service.handleWebhook(partial.raw, partial.header);
    const chargeback = onceRefund({ id: "adj_c", action: "chargeback" }, "evt_oc");
    await service.handleWebhook(chargeback.raw, chargeback.header);
    expect(tenantBilling.refundPrepaidPlan.mock.calls.map((c) => (c[1] as { kind: string }).kind)).toEqual(["partial", "chargeback"]);
  });

  it("does not touch the prepaid period for a refund of something else", async () => {
    paddle.getTransaction.mockResolvedValue({ ...onceData, id: "txn_pack", items: [], details: { totals: { total: "100" }, line_items: [] } });
    const { raw, header } = onceRefund({ transaction_id: "txn_pack" });
    await service.handleWebhook(raw, header);
    expect(tenantBilling.refundPrepaidPlan).not.toHaveBeenCalled();
  });
});
