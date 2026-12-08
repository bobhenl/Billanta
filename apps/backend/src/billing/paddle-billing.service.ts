import { BadRequestException, Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
// Value imports: Nest resolves these constructor params by their runtime class (see billing.service.ts).
import { PaddleClient } from "./paddle.client";
import {
  isPaddleSubscriptionEvent,
  paddleEventSubscriptionId,
  paddleSubscriptionUpdate,
  paddleTransactionReferralPayment,
  verifiedPaddleTenantId,
  verifyPaddleSignature,
  type PaddleEvent,
  type PaddleSubscription,
  type PaddleTransaction,
} from "./paddle";
import { isPaidPlan } from "./plans";
import { cardCurrencyOf } from "./plan-currencies";
import { SubscriptionEventsRepository } from "./subscription-events.repository";
import { TenantBillingRepository } from "./tenant-billing.repository";
import { usageDay } from "./usage";

type WebhookResult = { received: true; skipped?: "tenant-not-resolved" | "duplicate" | "stale-subscription" };

/**
 * Paddle webhooks, the twin of `BillingService.handleStripeWebhook`: verify
 * the signature on the raw body, find the tenant, record the event id in
 * `subscription_events` before any side effect, then apply it.
 */
@Injectable()
export class PaddleBillingService {
  private readonly logger = new Logger(PaddleBillingService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly paddle: PaddleClient,
    private readonly tenantBilling: TenantBillingRepository,
    private readonly subscriptionEvents: SubscriptionEventsRepository,
  ) {}

  private secret(): string {
    const secret = this.config.get<string>("PADDLE_WEBHOOK_SECRET");
    // Misconfiguration, not a client error: a 500 makes Paddle retry once it is fixed.
    if (!secret) throw new Error("PADDLE_WEBHOOK_SECRET is not set – see .env.example");
    return secret;
  }

  verify(rawBody: Buffer | undefined, signature: string | undefined): PaddleEvent {
    const result = verifyPaddleSignature(rawBody, signature, this.secret());
    if (!result.ok) {
      this.logger.warn(`Paddle webhook signature rejected (${result.reason})`);
      throw new BadRequestException("invalid_signature");
    }
    let event: PaddleEvent;
    try {
      event = JSON.parse(rawBody!.toString("utf8")) as PaddleEvent;
    } catch {
      throw new BadRequestException("invalid_payload");
    }
    if (typeof event?.event_id !== "string" || typeof event.event_type !== "string" || !event.data || typeof event.data !== "object") {
      throw new BadRequestException("invalid_payload");
    }
    return event;
  }

  async handleWebhook(rawBody: Buffer | undefined, signature: string | undefined): Promise<WebhookResult> {
    const event = this.verify(rawBody, signature);
    const tenantId = await this.resolveTenantId(event);
    if (!tenantId) {
      this.logger.warn(`Paddle event ${event.event_id} (${event.event_type}): could not resolve a tenant – skipping`);
      return { received: true, skipped: "tenant-not-resolved" };
    }
    const isNew = await this.subscriptionEvents.insertIfNew(tenantId, "paddle", event.event_id, event.event_type, event.data);
    if (!isNew) {
      this.logger.log(`Paddle event ${event.event_id} already recorded – skipping duplicate delivery`);
      return { received: true, skipped: "duplicate" };
    }
    const applied = await this.apply(tenantId, event);
    await this.subscriptionEvents.markProcessed(tenantId, "paddle", event.event_id);
    return applied ? { received: true } : { received: true, skipped: "stale-subscription" };
  }

  /**
   * Our checkout's signed custom_data first (the only way to learn the
   * tenant of a brand-new subscription), then the subscription id stored by
   * an earlier event. An unsigned or foreign tenant id is ignored.
   */
  private async resolveTenantId(event: PaddleEvent): Promise<string | null> {
    const fromData = verifiedPaddleTenantId(this.secret(), (event.data as { custom_data?: unknown }).custom_data);
    if (fromData) return fromData;
    const subscriptionId = paddleEventSubscriptionId(event);
    return subscriptionId ? this.tenantBilling.findTenantIdByPaddleSubscriptionId(subscriptionId) : null;
  }

  /** False when the event was about an older subscription than the company's current one. */
  private async apply(tenantId: string, event: PaddleEvent): Promise<boolean> {
    if (isPaddleSubscriptionEvent(event.event_type)) {
      const sub = event.data as unknown as PaddleSubscription;
      const update = paddleSubscriptionUpdate(sub, this.paddle.priceIds());
      // Paddle does not order deliveries, and an old subscription can still end after a new one started:
      // its events must not overwrite the running one. A new one that is live takes over.
      const current = await this.tenantBilling.paddleSubscriptionIdOf(tenantId);
      const live = update.status === "active" || update.status === "trialing";
      if (current && current !== sub.id && !live) return false;
      const { status, ...extra } = update;
      await this.tenantBilling.updateSubscriptionStatus(tenantId, status, extra);
      if (status === "canceled") {
        // Card add-ons are Stripe items; a Paddle subscription carries none, but stale rows must not outlive it.
        await this.tenantBilling.syncCardAddons(tenantId, [], usageDay());
        await this.tenantBilling.voidReferralReward(tenantId, "canceled");
      }
      return true;
    }
    switch (event.event_type) {
      case "transaction.completed": {
        const txn = event.data as unknown as PaddleTransaction;
        if (!txn.subscription_id) return true;
        if (txn.origin === "web") {
          // The first payment of our checkout: the plan starts now, even if subscription.created is late.
          const plan = txn.custom_data?.plan;
          const interval = txn.custom_data?.interval;
          const currency = cardCurrencyOf(txn.currency_code);
          await this.tenantBilling.updateSubscriptionStatus(tenantId, "active", {
            paddleSubscriptionId: txn.subscription_id,
            subscriptionCancelAt: null,
            ...(txn.customer_id ? { paddleCustomerId: txn.customer_id } : {}),
            ...(isPaidPlan(plan) ? { subscriptionPlan: plan } : {}),
            ...(interval === "month" || interval === "year" ? { subscriptionInterval: interval } : {}),
            ...(currency ? { subscriptionCurrency: currency } : {}),
          });
        } else {
          await this.tenantBilling.clearPastDue(tenantId);
        }
        // Only completed transactions count towards the inviter's reward, as with Stripe's invoice.paid.
        const payment = paddleTransactionReferralPayment(txn);
        if (payment) await this.tenantBilling.recordReferralPayment(tenantId, payment);
        return true;
      }
      case "adjustment.created":
      case "adjustment.updated": {
        const adj = event.data as { action?: string; status?: string };
        if ((adj.action === "refund" || adj.action === "chargeback") && adj.status === "approved") {
          await this.tenantBilling.voidReferralReward(tenantId, "refunded");
        }
        return true;
      }
      default:
        this.logger.debug(`Paddle event type ${event.event_type} recorded for tenant ${tenantId}; no state change wired up for it`);
        return true;
    }
  }
}
