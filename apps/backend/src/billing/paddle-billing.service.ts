import { BadRequestException, Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
// Value imports: Nest resolves these constructor params by their runtime class (see billing.service.ts).
import { PaddleClient } from "./paddle.client";
import {
  isPaddlePlanOnceTransaction,
  isPaddleRefund,
  isPaddleSubscriptionEvent,
  paddleEventSubscriptionId,
  paddlePackLines,
  paddlePackReference,
  paddlePackRefund,
  paddlePlanOnceLine,
  paddlePlanOnceReference,
  paddlePlanOnceReferralPayment,
  paddleSubscriptionAddons,
  paddleSubscriptionUpdate,
  paddleTransactionReferralPayment,
  planOnceRefundKind,
  refundsFirstPlanPayment,
  verifiedPaddleTenantId,
  verifyPaddleSignature,
  type PaddleAdjustment,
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
    // A refund needs the transaction it refunds. It is fetched before the event is recorded,
    // so a Paddle API outage fails the delivery and Paddle sends it again.
    const refunded = await this.refundedTransaction(event);
    const tenantId = (await this.resolveTenantId(event)) ?? (refunded ? verifiedPaddleTenantId(this.secret(), refunded.custom_data) : null);
    if (!tenantId) {
      this.logger.warn(`Paddle event ${event.event_id} (${event.event_type}): could not resolve a tenant – skipping`);
      return { received: true, skipped: "tenant-not-resolved" };
    }
    const isNew = await this.subscriptionEvents.insertIfNew(tenantId, "paddle", event.event_id, event.event_type, event.data);
    if (!isNew) {
      this.logger.log(`Paddle event ${event.event_id} already recorded – skipping duplicate delivery`);
      return { received: true, skipped: "duplicate" };
    }
    const applied = await this.apply(tenantId, event, refunded);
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

  /** The transaction behind an approved refund or chargeback; null for any other event. */
  private async refundedTransaction(event: PaddleEvent): Promise<PaddleTransaction | null> {
    if (event.event_type !== "adjustment.created" && event.event_type !== "adjustment.updated") return null;
    const adj = event.data as unknown as PaddleAdjustment;
    if (!isPaddleRefund(adj) || typeof adj.transaction_id !== "string") return null;
    return this.paddle.getTransaction(adj.transaction_id);
  }

  /** False when the event was about an older subscription than the company's current one. */
  private async apply(tenantId: string, event: PaddleEvent, refunded: PaddleTransaction | null): Promise<boolean> {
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
      // Add-ons are extra items on the subscription: our counts follow what Paddle bills.
      await this.tenantBilling.syncCardAddons(
        tenantId,
        status === "canceled" ? [] : paddleSubscriptionAddons(sub, this.paddle.priceIds()),
        usageDay(),
      );
      if (status === "canceled") await this.tenantBilling.voidReferralReward(tenantId, "canceled");
      return true;
    }
    switch (event.event_type) {
      case "transaction.completed": {
        const txn = event.data as unknown as PaddleTransaction;
        if (!txn.subscription_id) {
          await this.creditPacks(tenantId, txn);
          await this.creditPlanOnce(tenantId, txn);
          return true;
        }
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
        const adj = event.data as unknown as PaddleAdjustment;
        if (!isPaddleRefund(adj)) return true;
        // created and updated can both arrive approved: the refund itself is applied once.
        if (refunded && (await this.subscriptionEvents.insertIfNew(tenantId, "paddle", `adjustment-applied:${adj.id}`, "adjustment.applied", adj))) {
          await this.applyRefund(tenantId, adj, refunded);
        }
        await this.tenantBilling.voidReferralReward(tenantId, "refunded");
        return true;
      }
      default:
        this.logger.debug(`Paddle event type ${event.event_type} recorded for tenant ${tenantId}; no state change wired up for it`);
        return true;
    }
  }

  /**
   * Packs are credited from the items Paddle charged, not from custom_data,
   * so the quantity is what was paid for. The reference holds the
   * transaction id and is unique: a second delivery credits nothing.
   */
  private async creditPacks(tenantId: string, txn: PaddleTransaction): Promise<void> {
    for (const line of paddlePackLines(txn, this.paddle.priceIds())) {
      if (line.capped) this.logger.warn(`Paddle transaction ${txn.id}: ${line.pack} quantity over the limit, crediting the maximum`);
      await this.tenantBilling.creditPack(tenantId, line.pack, line.quantity, paddlePackReference(txn.id, line.pack));
    }
  }

  /**
   * A month or a year of a plan paid once by card: credited from the item
   * Paddle charged, like a paid plan proforma. creditPrepaidPlan marks the
   * transaction in the same database transaction, so a redelivery (even
   * under a new event id) credits nothing, and only a first credit counts
   * towards the inviter's reward.
   */
  private async creditPlanOnce(tenantId: string, txn: PaddleTransaction): Promise<void> {
    const line = paddlePlanOnceLine(txn, this.paddle.priceIds());
    if (!line) return;
    if (line.capped || line.mixed) this.logger.warn(`Paddle transaction ${txn.id}: unexpected plan items, crediting ${line.months} month(s) of ${line.plan}`);
    const until = await this.tenantBilling.creditPrepaidPlan(tenantId, line.plan, line.months, paddlePlanOnceReference(txn.id), txn, usageDay());
    if (!until) return;
    const payment = paddlePlanOnceReferralPayment(txn, line.months);
    if (payment) await this.tenantBilling.recordReferralPayment(tenantId, payment);
  }

  /**
   * A full refund takes the payment's days off the prepaid period; a partial
   * refund or a chargeback leaves the period and is recorded as
   * `plan_once.refund_review` for staff (see applyPlanOnceRefund).
   */
  private async refundPlanOnce(tenantId: string, adj: PaddleAdjustment, txn: PaddleTransaction): Promise<void> {
    const result = await this.tenantBilling.refundPrepaidPlan(tenantId, {
      transactionId: txn.id,
      adjustmentId: adj.id,
      kind: planOnceRefundKind(adj, txn),
      adjustment: adj,
    });
    switch (result.status) {
      case "reversed":
        this.logger.log(
          `tenant ${tenantId}: one-time plan payment ${txn.id} refunded, ${result.removedDays} day(s) taken back, prepaid ${result.before.prepaidPlan ?? "-"} until ${result.before.prepaidUntil ?? "-"} -> ${result.after.prepaidPlan ?? "-"} until ${result.after.prepaidUntil ?? "-"}`,
        );
        return;
      case "review":
        this.logger.warn(`tenant ${tenantId}: one-time plan payment ${txn.id} refunded (${result.reason}) – prepaid period left as it is, check it by hand`);
        return;
      default:
        this.logger.log(`tenant ${tenantId}: refund ${adj.id} of one-time plan payment ${txn.id} – nothing to reverse (${result.status})`);
    }
  }

  private async applyRefund(tenantId: string, adj: PaddleAdjustment, txn: PaddleTransaction): Promise<void> {
    if (isPaddlePlanOnceTransaction(txn, this.paddle.priceIds())) await this.refundPlanOnce(tenantId, adj, txn);
    for (const { pack, units } of paddlePackRefund(adj, txn, this.paddle.priceIds())) {
      await this.tenantBilling.takeBackPackUnits(tenantId, paddlePackReference(txn.id, pack), units);
    }
    if (refundsFirstPlanPayment(adj, txn) && txn.subscription_id) {
      try {
        const sub = await this.paddle.cancelNow(txn.subscription_id);
        const { status, ...extra } = paddleSubscriptionUpdate(sub, this.paddle.priceIds());
        await this.tenantBilling.updateSubscriptionStatus(tenantId, status, extra);
        await this.tenantBilling.syncCardAddons(tenantId, [], usageDay());
      } catch (err) {
        // subscription.canceled follows if it worked anyway; otherwise someone has to end it by hand.
        this.logger.error(`Paddle subscription ${txn.subscription_id}: cancel after a full first-payment refund failed – ${(err as Error).message}`);
      }
    }
  }
}
