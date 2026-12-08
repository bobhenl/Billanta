import { createHmac, timingSafeEqual } from "node:crypto";
import type { ReferralPayment } from "../referrals/rewards";
import { cardCurrencyOf, type CardCurrency, type PriceTier } from "./plan-currencies";
import { isPaidPlan, type BillingInterval, type PaidPlan } from "./plans";
import type { SubscriptionStatus } from "./tenant-billing.repository";

/**
 * Paddle Billing (merchant of record) as the subscription provider. Off
 * unless BILLING_PROVIDER=paddle; with the default (stripe) nothing here runs
 * for a new checkout. A company that already pays through Paddle keeps its
 * portal, cancel and webhooks whatever the switch says. docs/billing/paddle.md.
 */
export type BillingProviderName = "stripe" | "paddle";

export function billingProvider(env: NodeJS.ProcessEnv = process.env): BillingProviderName {
  return env.BILLING_PROVIDER?.trim().toLowerCase() === "paddle" ? "paddle" : "stripe";
}

/** Live unless PADDLE_ENV says sandbox, so a typo can't send real buyers to the test system. */
export function paddleApiBase(env: NodeJS.ProcessEnv = process.env): string {
  return env.PADDLE_ENV?.trim().toLowerCase() === "sandbox" ? "https://sandbox-api.paddle.com" : "https://api.paddle.com";
}

// ---------------------------------------------------------------------------
// Webhook signature
// ---------------------------------------------------------------------------

/**
 * Paddle's SDKs allow 5 seconds. A little more absorbs clock drift on the
 * VPS; a replay inside the window is still dropped by the event id
 * (subscription_events).
 */
export const PADDLE_SIGNATURE_TOLERANCE_SECONDS = 60;

export type PaddleSignatureResult = { ok: true } | { ok: false; reason: "missing" | "malformed" | "stale" | "mismatch" };

/**
 * `Paddle-Signature: ts=…;h1=…` is HMAC-SHA256 over `ts:rawBody` with the
 * destination's secret. Several h1 values can come while a secret is being
 * rotated; any one matching is enough. The body must be the exact bytes
 * Paddle sent.
 */
export function verifyPaddleSignature(
  rawBody: Buffer | string | undefined,
  header: string | undefined,
  secret: string,
  nowMs = Date.now(),
  toleranceSeconds = PADDLE_SIGNATURE_TOLERANCE_SECONDS,
): PaddleSignatureResult {
  if (!rawBody || !header) return { ok: false, reason: "missing" };
  let ts: string | null = null;
  const h1: string[] = [];
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    const key = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    if (key === "ts") ts = value;
    else if (key === "h1") h1.push(value);
  }
  if (!ts || !/^\d{1,12}$/.test(ts) || !h1.length) return { ok: false, reason: "malformed" };
  if (Math.abs(nowMs / 1000 - Number(ts)) > toleranceSeconds) return { ok: false, reason: "stale" };
  const body = typeof rawBody === "string" ? Buffer.from(rawBody, "utf8") : rawBody;
  const expected = createHmac("sha256", secret).update(`${ts}:`).update(body).digest();
  const match = h1.some((candidate) => {
    if (!/^[0-9a-f]{64}$/i.test(candidate)) return false;
    return timingSafeEqual(expected, Buffer.from(candidate, "hex"));
  });
  return match ? { ok: true } : { ok: false, reason: "mismatch" };
}

// ---------------------------------------------------------------------------
// Tenant reference in custom_data
// ---------------------------------------------------------------------------

/**
 * Paddle.js can open a checkout with any custom_data, using the public client
 * token. A bare tenant id there would let anyone bind a subscription (and
 * later its cancellation) to someone else's company, so our own checkout
 * signs the id and webhooks only trust a signed one.
 */
export function paddleTenantRef(secret: string, tenantId: string): string {
  return createHmac("sha256", secret).update(`billanta-paddle-tenant:${tenantId}`).digest("hex");
}

export function verifiedPaddleTenantId(secret: string, customData: unknown): string | null {
  if (!customData || typeof customData !== "object") return null;
  const { tenantId, ref } = customData as { tenantId?: unknown; ref?: unknown };
  if (typeof tenantId !== "string" || typeof ref !== "string" || !/^[0-9a-f]{64}$/i.test(ref)) return null;
  const expected = Buffer.from(paddleTenantRef(secret, tenantId), "hex");
  return timingSafeEqual(expected, Buffer.from(ref, "hex")) ? tenantId : null;
}

// ---------------------------------------------------------------------------
// Price ids (PADDLE_PRICE_IDS)
// ---------------------------------------------------------------------------

/**
 * PADDLE_PRICE_IDS is a flat JSON object: `"plan.interval.CURRENCY"` to a
 * Paddle price id, e.g. `{"start.month.CZK":"pri_…","start.year.EUR":"pri_…"}`.
 * A company on a country tier other than base needs its own key with the
 * tier appended (`"plus.month.USD.high"`); without one it is not offered
 * Paddle, rather than being charged the base list. Anything malformed is
 * dropped, so a bad value means "not configured", never a wrong price.
 */
export type PaddlePriceIds = ReadonlyMap<string, string>;

export function parsePaddlePriceIds(raw: string | undefined): PaddlePriceIds {
  const out = new Map<string, string>();
  if (!raw?.trim()) return out;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return out;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return out;
  for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
    const [plan, interval, currency, tier, ...rest] = key.split(".");
    if (rest.length || !isPaidPlan(plan) || (interval !== "month" && interval !== "year") || !cardCurrencyOf(currency)) continue;
    if (tier !== undefined && tier !== "high" && tier !== "low") continue;
    if (typeof value !== "string" || !/^pri_[a-z0-9]+$/i.test(value)) continue;
    out.set(key, value);
  }
  return out;
}

export function paddlePriceId(
  ids: PaddlePriceIds,
  plan: PaidPlan,
  interval: BillingInterval,
  currency: CardCurrency,
  tier: PriceTier,
): string | null {
  const key = `${plan}.${interval}.${currency}`;
  return (tier === "base" ? ids.get(key) : ids.get(`${key}.${tier}`)) ?? null;
}

/** The plan a price id was configured for, for subscriptions changed in Paddle itself. */
export function planOfPaddlePrice(ids: PaddlePriceIds, priceId: string | undefined): PaidPlan | null {
  if (!priceId) return null;
  for (const [key, value] of ids) {
    if (value === priceId) {
      const plan = key.split(".")[0];
      return isPaidPlan(plan) ? plan : null;
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Entities and events
// ---------------------------------------------------------------------------

/** The fields of Paddle's subscription entity we read. */
export interface PaddleSubscription {
  id: string;
  status: string;
  customer_id?: string | null;
  currency_code?: string | null;
  custom_data?: Record<string, unknown> | null;
  current_billing_period?: { starts_at: string; ends_at: string } | null;
  scheduled_change?: { action: string; effective_at: string } | null;
  items?: { price?: { id?: string; billing_cycle?: { interval?: string; frequency?: number } | null } | null }[];
}

/** The fields of Paddle's transaction entity we read. Amounts are minor units as strings. */
export interface PaddleTransaction {
  id: string;
  status: string;
  origin?: string | null;
  customer_id?: string | null;
  subscription_id?: string | null;
  currency_code?: string | null;
  custom_data?: Record<string, unknown> | null;
  billing_period?: { starts_at: string; ends_at: string } | null;
  details?: { totals?: { total?: string; tax?: string; grand_total?: string } | null } | null;
  checkout?: { url?: string | null } | null;
}

export interface PaddleEvent {
  event_id: string;
  event_type: string;
  occurred_at?: string;
  data: Record<string, unknown>;
}

/**
 * Paddle's subscription status onto ours, failing towards past_due for
 * anything new, like `mapStripeSubscriptionStatus`. A paused subscription
 * is not being paid for, so it counts as ended.
 */
export function mapPaddleSubscriptionStatus(status: string): SubscriptionStatus {
  switch (status) {
    case "active":
      return "active";
    case "trialing":
      return "trialing";
    case "past_due":
      return "past_due";
    case "canceled":
    case "paused":
      return "canceled";
    default:
      return "past_due";
  }
}

function date(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** One-unit month or year only; anything else (every 3 months…) is not a plan we sell. */
function intervalOf(cycle: { interval?: string; frequency?: number } | null | undefined): BillingInterval | null {
  if (!cycle || (cycle.frequency ?? 1) !== 1) return null;
  return cycle.interval === "month" ? "month" : cycle.interval === "year" ? "year" : null;
}

export interface PaddleSubscriptionUpdate {
  status: SubscriptionStatus;
  subscriptionPlan?: PaidPlan;
  subscriptionInterval?: BillingInterval;
  paddleCustomerId?: string;
  paddleSubscriptionId: string | null;
  subscriptionCurrency?: CardCurrency;
  subscriptionPeriodEnd: Date | null;
  subscriptionCancelAt: Date | null;
}

/**
 * What a subscription event writes on the tenant, the Paddle twin of
 * `stripeSubscriptionDetails` plus the plan. The plan comes from our
 * checkout's custom_data, or from the price id when the plan was changed in
 * Paddle. An ended subscription drops its id, as `customer.subscription.deleted`
 * does for Stripe.
 */
export function paddleSubscriptionUpdate(sub: PaddleSubscription, ids: PaddlePriceIds): PaddleSubscriptionUpdate {
  const status = mapPaddleSubscriptionStatus(sub.status);
  const ended = status === "canceled";
  const price = sub.items?.[0]?.price;
  const metaPlan = sub.custom_data?.plan;
  const plan = planOfPaddlePrice(ids, price?.id ?? undefined) ?? (isPaidPlan(metaPlan) ? metaPlan : null);
  const interval = intervalOf(price?.billing_cycle);
  const currency = cardCurrencyOf(sub.currency_code);
  const cancelAt = sub.scheduled_change?.action === "cancel" ? date(sub.scheduled_change.effective_at) : null;
  return {
    status,
    ...(plan ? { subscriptionPlan: plan } : {}),
    ...(interval ? { subscriptionInterval: interval } : {}),
    ...(sub.customer_id ? { paddleCustomerId: sub.customer_id } : {}),
    paddleSubscriptionId: ended ? null : sub.id,
    ...(currency ? { subscriptionCurrency: currency } : {}),
    subscriptionPeriodEnd: date(sub.current_billing_period?.ends_at),
    subscriptionCancelAt: ended ? null : cancelAt,
  };
}

/** Transactions for a period of the plan itself: the first checkout and each renewal. */
const PLAN_PERIOD_ORIGINS = new Set(["web", "subscription_recurring"]);

/** A billing period longer than this is a prepaid year, not a month. */
const LONG_PERIOD_MS = 32 * 24 * 60 * 60 * 1000;

/**
 * A completed Paddle transaction as a referral payment, or null when it does
 * not count (an upgrade charge, a zero total, a currency we don't price in).
 * The amount is without tax and after discounts, like the Stripe one.
 */
export function paddleTransactionReferralPayment(txn: PaddleTransaction): ReferralPayment | null {
  if (txn.status !== "completed" || !txn.origin || !PLAN_PERIOD_ORIGINS.has(txn.origin)) return null;
  const currency = cardCurrencyOf(txn.currency_code);
  if (!currency) return null;
  const total = Number(txn.details?.totals?.total ?? NaN);
  const tax = Number(txn.details?.totals?.tax ?? 0);
  if (!Number.isFinite(total) || !Number.isFinite(tax)) return null;
  const amountMinor = Math.floor(total - tax);
  if (amountMinor <= 0) return null;
  const start = date(txn.billing_period?.starts_at);
  const end = date(txn.billing_period?.ends_at);
  const longPeriod = Boolean(start && end && end.getTime() - start.getTime() > LONG_PERIOD_MS);
  return { amountMinor, currency, longPeriod };
}

/** Events that carry a subscription entity. */
export function isPaddleSubscriptionEvent(type: string): boolean {
  return type.startsWith("subscription.") && type !== "subscription.imported";
}

/** The Paddle subscription an event is about, for the tenant lookup. */
export function paddleEventSubscriptionId(event: PaddleEvent): string | null {
  const data = event.data as { id?: unknown; subscription_id?: unknown };
  const id = isPaddleSubscriptionEvent(event.event_type) ? data.id : data.subscription_id;
  return typeof id === "string" && id.startsWith("sub_") ? id : null;
}
