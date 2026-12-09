import { createHmac, timingSafeEqual } from "node:crypto";
import type { ReferralPayment } from "../referrals/rewards";
import { cardCurrencyOf, type CardCurrency, type PriceTier } from "./plan-currencies";
import {
  MAX_PACK_QUANTITY,
  PACKS,
  isPackKey,
  isPaidPlan,
  isRecurringAddonKey,
  type BillingInterval,
  type PackKey,
  type PaidPlan,
  type RecurringAddonKey,
} from "./plans";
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
    if (typeof value !== "string" || !/^pri_[a-z0-9]+$/i.test(value)) continue;
    if (priceRefOfKey(key)) out.set(key, value);
  }
  return out;
}

/**
 * What a PADDLE_PRICE_IDS key stands for. Besides the plans:
 * `plan_once.<plan>.<interval>.<CUR>[.<tier>]` (one-time: a month or a year
 * paid up front without a subscription), `pack.<pack>.<CUR>` (one-time) and
 * `addon.<addon>.<month|year>.<CUR>` (recurring, on the plan's subscription).
 * Every card currency is accepted (cardAddonUnitPriceMinor prices packs and
 * add-ons in the extra ones too).
 */
export type PaddlePriceRef =
  | { kind: "plan" | "plan_once"; plan: PaidPlan; interval: BillingInterval; currency: CardCurrency; tier: PriceTier }
  | { kind: "pack"; pack: PackKey; currency: CardCurrency }
  | { kind: "addon"; addon: RecurringAddonKey; interval: BillingInterval; currency: CardCurrency };

const isInterval = (v: unknown): v is BillingInterval => v === "month" || v === "year";
/** Exactly as written (upper case), so a key has one spelling. */
const exactCurrency = (v: string | undefined): CardCurrency | null => {
  const card = cardCurrencyOf(v);
  return card && card === v ? card : null;
};

function planRefOf(kind: "plan" | "plan_once", parts: string[]): PaddlePriceRef | null {
  const [plan, interval, currency, tier, ...rest] = parts;
  const card = exactCurrency(currency);
  if (rest.length || !isPaidPlan(plan) || !isInterval(interval) || !card) return null;
  if (tier !== undefined && tier !== "high" && tier !== "low") return null;
  return { kind, plan, interval, currency: card, tier: tier ?? "base" };
}

function priceRefOfKey(key: string): PaddlePriceRef | null {
  const parts = key.split(".");
  if (parts[0] === "pack") {
    const [, pack, currency, ...rest] = parts;
    const card = exactCurrency(currency);
    return !rest.length && isPackKey(pack) && card ? { kind: "pack", pack, currency: card } : null;
  }
  if (parts[0] === "addon") {
    const [, addon, interval, currency, ...rest] = parts;
    const card = exactCurrency(currency);
    return !rest.length && isRecurringAddonKey(addon) && isInterval(interval) && card ? { kind: "addon", addon, interval, currency: card } : null;
  }
  if (parts[0] === "plan_once") return planRefOf("plan_once", parts.slice(1));
  return planRefOf("plan", parts);
}

/**
 * The configured keys a company on `tier` can buy with, tier suffix
 * dropped (`start.month.EUR`, `plan_once.plus.year.CZK`, `pack.ai_credits.PLN`,
 * `addon.extra_user.month.EUR`), so the billing page hides a card button
 * whose price is missing instead of failing on the click.
 */
export function paddleOfferedKeys(ids: PaddlePriceIds, tier: PriceTier): string[] {
  const out: string[] = [];
  for (const key of ids.keys()) {
    const ref = priceRefOfKey(key);
    if (!ref) continue;
    if (ref.kind === "plan" || ref.kind === "plan_once") {
      if (ref.tier !== tier) continue;
      out.push(`${ref.kind === "plan_once" ? "plan_once." : ""}${ref.plan}.${ref.interval}.${ref.currency}`);
    } else {
      out.push(key);
    }
  }
  return out.sort();
}

/** What a configured price id is for, or null when it is not in PADDLE_PRICE_IDS. */
export function paddlePriceRef(ids: PaddlePriceIds, priceId: string | null | undefined): PaddlePriceRef | null {
  if (!priceId) return null;
  for (const [key, value] of ids) {
    if (value === priceId) return priceRefOfKey(key);
  }
  return null;
}

export function paddlePackPriceId(ids: PaddlePriceIds, pack: PackKey, currency: CardCurrency): string | null {
  return ids.get(`pack.${pack}.${currency}`) ?? null;
}

export function paddleAddonPriceId(ids: PaddlePriceIds, addon: RecurringAddonKey, interval: BillingInterval, currency: CardCurrency): string | null {
  return ids.get(`addon.${addon}.${interval}.${currency}`) ?? null;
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

/** The one-time price for a month or a year of `plan` paid without a subscription. */
export function paddlePlanOncePriceId(
  ids: PaddlePriceIds,
  plan: PaidPlan,
  interval: BillingInterval,
  currency: CardCurrency,
  tier: PriceTier,
): string | null {
  const key = `plan_once.${plan}.${interval}.${currency}`;
  return (tier === "base" ? ids.get(key) : ids.get(`${key}.${tier}`)) ?? null;
}

/** The plan a price id was configured for, for subscriptions changed in Paddle itself. */
export function planOfPaddlePrice(ids: PaddlePriceIds, priceId: string | undefined): PaidPlan | null {
  const ref = paddlePriceRef(ids, priceId);
  return ref?.kind === "plan" ? ref.plan : null;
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
  items?: PaddleSubscriptionItem[];
}

export interface PaddleSubscriptionItem {
  status?: string;
  quantity?: number;
  price?: { id?: string; billing_cycle?: { interval?: string; frequency?: number } | null } | null;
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
  items?: { price?: { id?: string } | null; price_id?: string; quantity?: number }[];
  details?: {
    totals?: { total?: string; tax?: string; grand_total?: string } | null;
    line_items?: { id?: string; price_id?: string; quantity?: number; totals?: { total?: string } | null }[];
  } | null;
  checkout?: { url?: string | null } | null;
}

/** The fields of Paddle's adjustment entity (refund, credit, chargeback) we read. */
export interface PaddleAdjustment {
  id: string;
  action?: string;
  type?: string | null;
  status?: string;
  transaction_id?: string | null;
  subscription_id?: string | null;
  items?: { item_id?: string; type?: string; amount?: string; totals?: { total?: string } | null }[];
  totals?: { total?: string } | null;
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
  const price = paddlePlanItem(sub, ids)?.price;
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

// ---------------------------------------------------------------------------
// Add-ons on the subscription
// ---------------------------------------------------------------------------

/**
 * The plan's own item: the one on a configured plan price, else the first
 * that is not a known add-on (a plan price removed from the env later).
 */
export function paddlePlanItem(sub: PaddleSubscription, ids: PaddlePriceIds): PaddleSubscriptionItem | null {
  const items = sub.items ?? [];
  return (
    items.find((i) => paddlePriceRef(ids, i.price?.id)?.kind === "plan") ??
    items.find((i) => paddlePriceRef(ids, i.price?.id)?.kind !== "addon") ??
    null
  );
}

function planTerms(sub: PaddleSubscription, ids: PaddlePriceIds) {
  const ref = paddlePriceRef(ids, paddlePlanItem(sub, ids)?.price?.id);
  return ref?.kind === "plan" ? ref : null;
}

/**
 * A Paddle item has no id of its own (it is the price on the subscription),
 * so a card add-on row is keyed by subscription and add-on in
 * `tenant_addons.stripe_item_id`. The subscription id keeps the key unique
 * across companies; the add-on (not the price) keeps the row when the
 * interval switch swaps the price.
 */
export function paddleAddonItemKey(subscriptionId: string, addon: RecurringAddonKey): string {
  return `paddle:${subscriptionId}:${addon}`;
}

const liveItem = (i: PaddleSubscriptionItem) => !i.status || i.status === "active" || i.status === "trialing";

/** The add-on items of a subscription in the shape `syncCardAddons` takes. Unknown prices are left out. */
export function paddleSubscriptionAddons(
  sub: PaddleSubscription,
  ids: PaddlePriceIds,
): { stripeItemId: string; addon: RecurringAddonKey; quantity: number }[] {
  const byAddon = new Map<RecurringAddonKey, number>();
  for (const item of sub.items ?? []) {
    if (!liveItem(item)) continue;
    const ref = paddlePriceRef(ids, item.price?.id);
    if (ref?.kind !== "addon") continue;
    byAddon.set(ref.addon, (byAddon.get(ref.addon) ?? 0) + (item.quantity ?? 1));
  }
  return [...byAddon].map(([addon, quantity]) => ({ stripeItemId: paddleAddonItemKey(sub.id, addon), addon, quantity }));
}

export type PaddleItem = { price_id: string; quantity: number };
export type PaddleItemsChange =
  | { ok: true; items: PaddleItem[] }
  | { ok: false; error: "subscription_not_changeable" | "price_not_configured" | "same_interval" | "addon_unchanged" };

/**
 * The full item list for `PATCH /subscriptions/{id}` with `addon` set to
 * `quantity` (0 removes it). Paddle replaces the whole list, so every other
 * item is sent back as it is. The add-on is priced in the plan's interval
 * and currency, as Paddle wants one billing cycle per subscription.
 */
export function paddleAddonChange(
  sub: PaddleSubscription,
  ids: PaddlePriceIds,
  addon: RecurringAddonKey,
  quantity: number,
): PaddleItemsChange & { was?: number } {
  const plan = planTerms(sub, ids);
  if (!plan) return { ok: false, error: "subscription_not_changeable" };
  const items = (sub.items ?? []).filter((i) => liveItem(i) && i.price?.id);
  const ofAddon = (i: PaddleSubscriptionItem) => {
    const ref = paddlePriceRef(ids, i.price?.id);
    return ref?.kind === "addon" && ref.addon === addon;
  };
  const was = items.filter(ofAddon).reduce((n, i) => n + (i.quantity ?? 1), 0);
  if (quantity === was) return { ok: false, error: "addon_unchanged" };
  const others = items.filter((i) => !ofAddon(i)).map((i) => ({ price_id: i.price!.id!, quantity: i.quantity ?? 1 }));
  if (quantity === 0) return { ok: true, items: others, was };
  const priceId = paddleAddonPriceId(ids, addon, plan.interval, plan.currency);
  if (!priceId) return { ok: false, error: "price_not_configured" };
  return { ok: true, items: [...others, { price_id: priceId, quantity }], was };
}

/**
 * The item list for switching a subscription between monthly and yearly:
 * the plan's price for the other interval (same currency and tier, so a
 * subscription keeps the list it was sold at) and each add-on's price for
 * that interval. An item we don't know would keep the old cycle, so it
 * makes the subscription not changeable here.
 */
export function paddleIntervalChange(sub: PaddleSubscription, ids: PaddlePriceIds, interval: BillingInterval): PaddleItemsChange {
  const plan = planTerms(sub, ids);
  if (!plan) return { ok: false, error: "subscription_not_changeable" };
  if (plan.interval === interval) return { ok: false, error: "same_interval" };
  const planPrice = paddlePriceId(ids, plan.plan, interval, plan.currency, plan.tier);
  if (!planPrice) return { ok: false, error: "price_not_configured" };
  const out: PaddleItem[] = [{ price_id: planPrice, quantity: 1 }];
  for (const item of sub.items ?? []) {
    if (!liveItem(item)) continue;
    const ref = paddlePriceRef(ids, item.price?.id);
    if (ref?.kind === "plan") continue;
    if (ref?.kind !== "addon") return { ok: false, error: "subscription_not_changeable" };
    const price = paddleAddonPriceId(ids, ref.addon, interval, plan.currency);
    if (!price) return { ok: false, error: "price_not_configured" };
    out.push({ price_id: price, quantity: item.quantity ?? 1 });
  }
  return { ok: true, items: out };
}

// ---------------------------------------------------------------------------
// Packs (one-time transactions)
// ---------------------------------------------------------------------------

/**
 * The body of a one-time Paddle transaction for `quantity` packs. The signed
 * tenant reference is what the webhook trusts; the pack and quantity in
 * custom_data are only for whoever reads the Paddle dashboard, the credit
 * comes from the paid items.
 */
export function paddlePackCheckout(
  ids: PaddlePriceIds,
  secret: string,
  tenantId: string,
  input: { pack: PackKey; quantity: number; currency: CardCurrency },
): { ok: true; items: PaddleItem[]; customData: Record<string, string> } | { ok: false; error: "price_not_configured" | "invalid_quantity" } {
  if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > MAX_PACK_QUANTITY) return { ok: false, error: "invalid_quantity" };
  const priceId = paddlePackPriceId(ids, input.pack, input.currency);
  if (!priceId) return { ok: false, error: "price_not_configured" };
  return {
    ok: true,
    items: [{ price_id: priceId, quantity: input.quantity }],
    customData: { tenantId, ref: paddleTenantRef(secret, tenantId), purpose: "pack", pack: input.pack, quantity: String(input.quantity) },
  };
}

/** `tenant_packs.reference` of a pack bought in a Paddle transaction; unique, so a redelivery credits once. */
export function paddlePackReference(transactionId: string, pack: PackKey): string {
  return `paddle:${transactionId}:${pack}`;
}

/**
 * The packs a completed one-time transaction paid for, read from its items
 * (what was paid), never from custom_data. More than MAX_PACK_QUANTITY of
 * one pack is capped and flagged; the catalog's quantity limit should make
 * that impossible.
 */
export function paddlePackLines(txn: PaddleTransaction, ids: PaddlePriceIds): { pack: PackKey; quantity: number; capped: boolean }[] {
  if (txn.status !== "completed" || txn.subscription_id) return [];
  const byPack = new Map<PackKey, number>();
  for (const item of txn.items ?? []) {
    const ref = paddlePriceRef(ids, item.price?.id ?? item.price_id);
    if (ref?.kind !== "pack") continue;
    const quantity = item.quantity ?? 1;
    if (!Number.isInteger(quantity) || quantity < 1) continue;
    byPack.set(ref.pack, (byPack.get(ref.pack) ?? 0) + quantity);
  }
  return [...byPack].map(([pack, quantity]) => ({ pack, quantity: Math.min(quantity, MAX_PACK_QUANTITY), capped: quantity > MAX_PACK_QUANTITY }));
}

// ---------------------------------------------------------------------------
// A plan period paid once by card (no subscription)
// ---------------------------------------------------------------------------

/**
 * The months a completed one-time transaction paid for, from its items
 * (what was paid), never from custom_data: the twin of a paid plan
 * proforma. Null when it holds no `plan_once` price. Our checkout sells one
 * item of quantity 1; a larger quantity (only if the Paddle price allows it)
 * is credited as that many periods, at most twelve, and flagged.
 */
export function paddlePlanOnceLine(
  txn: PaddleTransaction,
  ids: PaddlePriceIds,
): { plan: PaidPlan; interval: BillingInterval; months: number; currency: CardCurrency; capped: boolean; mixed: boolean } | null {
  if (txn.status !== "completed" || txn.subscription_id) return null;
  const lines: { plan: PaidPlan; interval: BillingInterval; currency: CardCurrency; quantity: number }[] = [];
  for (const item of txn.items ?? []) {
    const ref = paddlePriceRef(ids, item.price?.id ?? item.price_id);
    if (ref?.kind !== "plan_once") continue;
    const quantity = item.quantity ?? 1;
    if (!Number.isInteger(quantity) || quantity < 1) continue;
    lines.push({ plan: ref.plan, interval: ref.interval, currency: ref.currency, quantity });
  }
  const first = lines[0];
  if (!first) return null;
  const periods = lines.filter((l) => l.plan === first.plan && l.interval === first.interval).reduce((n, l) => n + l.quantity, 0);
  return {
    plan: first.plan,
    interval: first.interval,
    months: Math.min(periods, 12) * (first.interval === "year" ? 12 : 1),
    currency: first.currency,
    capped: periods > 12,
    // Another plan or interval in the same transaction: not something our checkout makes.
    mixed: lines.some((l) => l.plan !== first.plan || l.interval !== first.interval),
  };
}

/** `subscription_events.provider_event_id` that marks a one-time plan transaction as credited. */
export function paddlePlanOnceReference(transactionId: string): string {
  return `plan-once:${transactionId}`;
}

/** A one-time plan payment as a referral payment, like a paid plan proforma: without tax, after discounts. */
export function paddlePlanOnceReferralPayment(txn: PaddleTransaction, months: number): ReferralPayment | null {
  const currency = cardCurrencyOf(txn.currency_code);
  if (!currency) return null;
  const total = Number(txn.details?.totals?.total ?? NaN);
  const tax = Number(txn.details?.totals?.tax ?? 0);
  if (!Number.isFinite(total) || !Number.isFinite(tax)) return null;
  const amountMinor = Math.floor(total - tax);
  return amountMinor > 0 ? { amountMinor, currency, longPeriod: months > 1 } : null;
}

/** Whether a transaction paid for a plan period once (for a refund, which reads line_items too). */
export function isPaddlePlanOnceTransaction(txn: PaddleTransaction, ids: PaddlePriceIds): boolean {
  const priceIds = [...(txn.items ?? []).map((i) => i.price?.id ?? i.price_id), ...(txn.details?.line_items ?? []).map((l) => l.price_id)];
  return !txn.subscription_id && priceIds.some((id) => paddlePriceRef(ids, id)?.kind === "plan_once");
}

// ---------------------------------------------------------------------------
// Refunds
// ---------------------------------------------------------------------------

/** A refund or chargeback that money has actually gone back for. */
export function isPaddleRefund(adj: PaddleAdjustment): boolean {
  return (adj.action === "refund" || adj.action === "chargeback") && adj.status === "approved";
}

/**
 * Pack units to take back for a refund of a pack transaction: all of them
 * for a full refund (of the transaction or of the line), the refunded share
 * rounded up for a partial one, so a refund never leaves more units than
 * were paid for. Only unused units can be taken back; the caller caps that.
 */
export function paddlePackRefund(adj: PaddleAdjustment, txn: PaddleTransaction, ids: PaddlePriceIds): { pack: PackKey; units: number }[] {
  if (!isPaddleRefund(adj) || txn.subscription_id) return [];
  const out = new Map<PackKey, number>();
  for (const line of txn.details?.line_items ?? []) {
    const ref = paddlePriceRef(ids, line.price_id);
    if (ref?.kind !== "pack") continue;
    const bought = PACKS[ref.pack].units * Math.min(line.quantity ?? 1, MAX_PACK_QUANTITY);
    let back = 0;
    if (adj.type === "full") {
      back = bought;
    } else {
      const item = (adj.items ?? []).find((i) => i.item_id && i.item_id === line.id);
      if (!item) continue;
      if (item.type === "full") {
        back = bought;
      } else {
        const refunded = Number(item.totals?.total ?? item.amount ?? NaN);
        const total = Number(line.totals?.total ?? NaN);
        if (Number.isFinite(refunded) && Number.isFinite(total) && total > 0 && refunded > 0) {
          back = Math.min(bought, Math.ceil((bought * refunded) / total));
        }
      }
    }
    if (back > 0) out.set(ref.pack, (out.get(ref.pack) ?? 0) + back);
  }
  return [...out].map(([pack, units]) => ({ pack, units }));
}

/**
 * A full refund of the first payment of a subscription bought through our
 * checkout. The refund policy promises that the plan then ends at once,
 * instead of running to the end of a period nobody paid for.
 */
export function refundsFirstPlanPayment(adj: PaddleAdjustment, txn: PaddleTransaction): boolean {
  if (adj.action !== "refund" || adj.status !== "approved") return false;
  if (txn.origin !== "web" || !txn.subscription_id || txn.custom_data?.purpose === "pack") return false;
  if (adj.subscription_id && adj.subscription_id !== txn.subscription_id) return false;
  return refundsWholeTransaction(adj, txn);
}

/** Whether an adjustment gives back all the transaction took: Paddle's `full` type, or an amount that covers it. */
export function refundsWholeTransaction(adj: PaddleAdjustment, txn: PaddleTransaction): boolean {
  if (adj.type === "full") return true;
  const refunded = Number(adj.totals?.total ?? NaN);
  const paid = Number(txn.details?.totals?.grand_total ?? txn.details?.totals?.total ?? NaN);
  return Number.isFinite(refunded) && Number.isFinite(paid) && paid > 0 && refunded >= paid;
}

/**
 * How a refund of a one-time plan payment is handled. Only a full, approved
 * refund takes the period back on its own. A chargeback goes to staff: the
 * bank can still reverse it (`chargeback_reverse`), and nothing would give
 * the period back then.
 */
export function planOnceRefundKind(adj: PaddleAdjustment, txn: PaddleTransaction): "full" | "partial" | "chargeback" {
  if (adj.action === "chargeback") return "chargeback";
  return refundsWholeTransaction(adj, txn) ? "full" : "partial";
}
