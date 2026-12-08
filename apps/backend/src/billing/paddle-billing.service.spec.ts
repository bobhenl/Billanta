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

  beforeEach(() => {
    tenantBilling = {
      findTenantIdByPaddleSubscriptionId: vi.fn().mockResolvedValue(null),
      paddleSubscriptionIdOf: vi.fn().mockResolvedValue(null),
      updateSubscriptionStatus: vi.fn().mockResolvedValue(undefined),
      clearPastDue: vi.fn().mockResolvedValue(undefined),
      recordReferralPayment: vi.fn().mockResolvedValue(0),
      voidReferralReward: vi.fn().mockResolvedValue(false),
      syncCardAddons: vi.fn().mockResolvedValue(undefined),
    };
    events = { insertIfNew: vi.fn().mockResolvedValue(true), markProcessed: vi.fn().mockResolvedValue(undefined) };
    const config = { get: (k: string) => (k === "PADDLE_WEBHOOK_SECRET" ? SECRET : undefined) } as unknown as ConfigService;
    const paddle = { priceIds: () => parsePaddlePriceIds(JSON.stringify({ "plus.month.CZK": "pri_plusmczk" })) } as unknown as PaddleClient;
    service = new PaddleBillingService(
      config,
      paddle,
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
});
