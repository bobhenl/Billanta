import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { and, count, desc, eq, ne, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import QRCode from "qrcode";
import type Stripe from "stripe";
import * as schema from "../../drizzle/schema";
import { platformInvoiceNote, platformVatTreatment } from "@faktur/cz-compliance";
import { assertBusinessBuyer, businessBuyerStatus, type BuyerEvidence } from "./business-buyer";
import { checkoutNoticeParams, invoiceLang, recordBuyerCheck, syncStripeCustomer } from "./buyer-evidence";
import { bankTransferOffered, platformBillingEntity, proformaAmounts, proformaIdentifiers, proformaSpayd, type ProformaMonths } from "./bank-transfer";
import { planSummary } from "./plan-access";
import {
  LEGACY_EUR_HIGH_TIER_COUNTRIES,
  cardAddonPeriodPriceMinor,
  cardCurrencyOf,
  cardPeriodPriceMinor,
  cardPlanPriceMinor,
  cardPricesMinor,
  checkoutTerms,
  isEeaCountry,
  offeredCheckoutCurrency,
  subscriptionPriceTier,
  type CardCurrency,
  type PriceTier,
} from "./plan-currencies";
import {
  BANK_TRANSFER_SURCHARGE_PERCENT,
  CARD_TRIAL_DAYS,
  cardTrialEnabled,
  isPaidPlan,
  transferPricesMinor,
  type BillingInterval,
  type PaidPlan,
} from "./plans";
import {
  billingProvider,
  paddleIntervalChange,
  paddleOfferedKeys,
  paddlePlanOncePriceId,
  paddlePriceId,
  paddleSubscriptionUpdate,
  paddleTenantRef,
  type BillingProviderName,
  type PaddleItemsChange,
  type PaddleSubscription,
} from "./paddle";
import { PaddleClient } from "./paddle.client";
import { STRIPE_CLIENT } from "./stripe-client.provider";
import { cardAddonItems, stripeSubscriptionDetails, subscriptionItem } from "./stripe-subscription";
import { WelcomeTrialService } from "./welcome-trial.service";
import type { CardTrialOutcome } from "./welcome-trial";

type TenantDb = PostgresJsDatabase<typeof schema>;

/** A company may keep this many unpaid proformas open at once. */
const MAX_PENDING_PROFORMAS = 3;

const PRODUCT_NAMES: Record<PaidPlan, string> = { start: "Billanta Start", plus: "Billanta Plus", business: "Billanta Firma" };

function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3100").replace(/\/$/, "");
}

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** A refused Paddle item change as the HTTP error the Stripe path answers for the same case. */
export function paddleChangeError(code: Exclude<PaddleItemsChange, { ok: true }>["error"]) {
  switch (code) {
    case "same_interval":
    case "addon_unchanged":
      return new ConflictException(code);
    // The env lacks a price id: our setup, not the buyer's mistake.
    case "price_not_configured":
      return new ServiceUnavailableException(code);
    default:
      return new BadRequestException(code);
  }
}

/** Stable error codes for the frontend; anything unexpected is one generic code. */
function trialCardError(outcome: CardTrialOutcome): string {
  switch (outcome) {
    case "card_used":
    case "user_had_trial":
    case "trial_over":
    case "no_ico":
    case "invalid_ico":
    case "not_in_registry":
    case "registry_down":
      return `trial_card_${outcome}`;
    default:
      return "trial_card_not_available";
  }
}

/**
 * The company's own side of billing: what plan it is on, Stripe Checkout and
 * the Customer Portal, and proformas for a month or a year paid by bank transfer. Every
 * read and write goes through the request's RLS-bound connection.
 */
@Injectable()
export class SubscriptionService {
  private readonly logger = new Logger(SubscriptionService.name);

  constructor(
    private readonly config: ConfigService,
    @Inject(STRIPE_CLIENT) private readonly stripe: Stripe,
    private readonly welcomeTrial: WelcomeTrialService,
    private readonly paddle: PaddleClient,
  ) {}

  get stripeConfigured(): boolean {
    return Boolean(this.config.get<string>("STRIPE_SECRET_KEY"));
  }

  /** Who sells new subscriptions. Existing ones stay with the provider they were bought from. */
  get provider(): BillingProviderName {
    return billingProvider({ BILLING_PROVIDER: this.config.get<string>("BILLING_PROVIDER") });
  }

  get cardConfigured(): boolean {
    return this.provider === "paddle" ? this.paddle.configured && Boolean(this.config.get<string>("PADDLE_WEBHOOK_SECRET")) : this.stripeConfigured;
  }

  /**
   * What the card buttons may offer: the configured Paddle keys on `tier`
   * (paddleOfferedKeys), so a missing price hides its button. Null with
   * Stripe, which prices every plan, pack and add-on itself.
   */
  cardPriceKeys(tier: PriceTier): string[] | null {
    return this.provider === "paddle" ? paddleOfferedKeys(this.paddle.priceIds(), tier) : null;
  }

  async tenant(db: TenantDb, tenantId: string) {
    const [t] = await db.select().from(schema.tenants).where(eq(schema.tenants.id, tenantId)).limit(1);
    if (!t) throw new BadRequestException("tenant_not_found");
    return t;
  }

  async status(db: TenantDb, tenantId: string) {
    const t = await this.tenant(db, tenantId);
    const payee = platformBillingEntity();
    const plan = planSummary(t, new Date());
    const live = plan.source === "subscription";
    const subPlan = t.subscriptionPlan;
    const terms = checkoutTerms(t.country);
    return {
      plan,
      // The registered country: the plan comparison shows the rows true there.
      country: t.country,
      subscriptionInterval: t.subscriptionInterval,
      // Only while it is the company's live plan; a canceled one has nothing to manage.
      subscription: live
        ? {
            interval: t.subscriptionInterval,
            currency: t.subscriptionCurrency,
            periodEnd: t.subscriptionPeriodEnd?.toISOString() ?? null,
            cancelAt: t.subscriptionCancelAt?.toISOString() ?? null,
            // What the interval switch would charge per month: the list the subscription was sold at, not today's.
            planPrices:
              isPaidPlan(subPlan) && t.subscriptionCurrency
                ? cardPlanPriceMinor(subPlan, t.subscriptionCurrency, await this.runningPriceTier(t))
                : null,
          }
        : null,
      hasStripeCustomer: Boolean(t.stripeCustomerId),
      // A Paddle customer has Paddle's portal instead.
      hasPortal: Boolean(t.stripeCustomerId || t.paddleCustomerId),
      // Card subscription prices (the headline) and the dearer bank-transfer ones,
      // on the terms of the company's registered country.
      prices: cardPricesMinor(terms),
      priceTier: terms.tier,
      defaultCurrency: terms.defaultCurrency,
      currencyLocked: terms.locked,
      transferPrices: transferPricesMinor(),
      transferSurchargePercent: BANK_TRANSFER_SURCHARGE_PERCENT,
      card: { enabled: this.cardConfigured, provider: this.provider, priceKeys: this.cardPriceKeys(terms.tier) },
      // "ok", "needs_vies" (checked at purchase) or what to fill in before buying.
      buyer: businessBuyerStatus(t),
      trialOffer: this.trialOffer(t, plan.source),
      // Proformas are koruna only, for Czech and Slovak companies only.
      bankTransfer: payee && bankTransferOffered(t.country) && offeredCheckoutCurrency("CZK", t.country)
        ? {
            enabled: true,
            vatRate: payee.vatRate,
            amounts: {
              start: proformaAmounts("start", payee.vatRate, 12),
              plus: proformaAmounts("plus", payee.vatRate, 12),
              business: proformaAmounts("business", payee.vatRate, 12),
            },
            monthlyAmounts: {
              start: proformaAmounts("start", payee.vatRate, 1),
              plus: proformaAmounts("plus", payee.vatRate, 1),
              business: proformaAmounts("business", payee.vatRate, 1),
            },
          }
        : { enabled: false },
      proformas: await this.proformas(db, tenantId),
    };
  }

  /**
   * Stripe Checkout for a subscription. No `payment_method_types`: Stripe
   * picks the methods enabled in the dashboard (or in the payment method
   * configuration named by STRIPE_PAYMENT_METHOD_CONFIGURATION) that fit the
   * currency and the buyer's device, so Apple Pay, Google Pay, Link and SEPA
   * Direct Debit appear without code changes.
   */
  async checkout(
    db: TenantDb,
    tenantId: string,
    email: string | undefined,
    input: { plan: PaidPlan; interval: BillingInterval; currency: CardCurrency; locale?: string; once?: boolean },
  ): Promise<{ url: string }> {
    if (!this.cardConfigured) throw new ServiceUnavailableException("billing_not_configured");
    // A period paid once by card exists as a Paddle one-time price only.
    if (input.once && this.provider !== "paddle") throw new BadRequestException("once_not_offered");
    const t = await this.tenant(db, tenantId);
    // PLN, HUF and the rest stay unpriced until PLAN_EXTRA_CURRENCIES=1; outside the EU/EEA the
    // country tiers sell in one currency.
    if (!offeredCheckoutCurrency(input.currency, t.country)) throw new BadRequestException("currency_not_offered");
    // From the company's registered country, never from the request or its IP.
    const tier = checkoutTerms(t.country).tier;
    const current = planSummary(t, new Date());
    // A second subscription would bill twice; changes go through the portal.
    if (current.source === "subscription") throw new ConflictException("already_subscribed");
    const evidence = await assertBusinessBuyer(t);
    if (this.provider === "paddle") return this.paddleCheckout(db, t, input, tier, evidence);
    const customer = await this.billingCustomer(db, t, email, evidence, input.locale);

    const pmc = this.config.get<string>("STRIPE_PAYMENT_METHOD_CONFIGURATION");
    // priceTier stays on the subscription, so an interval switch keeps the list it was sold at
    // even if the table or the company's country changes later.
    const metadata = {
      tenantId,
      plan: input.plan,
      interval: input.interval,
      priceTier: tier,
      ...(t.country ? { priceCountry: t.country.toUpperCase() } : {}),
    };
    const locale = input.locale === "cs" || input.locale === "sk" || input.locale === "en" ? input.locale : "auto";
    const session = await this.stripe.checkout.sessions.create({
      mode: "subscription",
      client_reference_id: tenantId,
      metadata,
      subscription_data: { metadata },
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: input.currency.toLowerCase(),
            unit_amount: cardPeriodPriceMinor(input.plan, input.currency, input.interval, tier),
            recurring: { interval: input.interval },
            product_data: { name: PRODUCT_NAMES[input.plan] },
          },
        },
      ],
      // The tax IDs are already on the customer and there is no tax_id_collection,
      // so Checkout shows no tax ID field: the ID on the invoice is the one we verified.
      customer,
      customer_update: { address: "auto", name: "auto" },
      ...(pmc ? { payment_method_configuration: pmc } : {}),
      billing_address_collection: "required",
      allow_promotion_codes: true,
      locale,
      ...checkoutNoticeParams(evidence),
      success_url: `${siteUrl()}/${input.locale ?? "cs"}/billing?checkout=success`,
      cancel_url: `${siteUrl()}/${input.locale ?? "cs"}/billing?checkout=canceled`,
    });
    if (!session.url) throw new ServiceUnavailableException("billing_not_configured");
    await recordBuyerCheck(db, tenantId, evidence, "subscription", { stripeSessionId: session.id });
    return { url: session.url };
  }

  /**
   * A Paddle transaction for the plan's configured price. Paddle is the
   * merchant of record: it collects the buyer's details and tax and issues
   * the invoice, so there is no customer to sync here. The checkout page
   * (/[locale]/pay on the frontend, an approved domain in Paddle) opens it
   * with Paddle.js. The signed tenant reference in custom_data is what the
   * webhook trusts (paddle.ts). With `once` it is a one-time price for one
   * period, no subscription: the webhook credits it as prepaid time, like
   * a paid proforma (PaddleBillingService.creditPlanOnce).
   */
  private async paddleCheckout(
    db: TenantDb,
    t: typeof schema.tenants.$inferSelect,
    input: { plan: PaidPlan; interval: BillingInterval; currency: CardCurrency; locale?: string; once?: boolean },
    tier: PriceTier,
    evidence: BuyerEvidence,
  ): Promise<{ url: string }> {
    const priceId = (input.once ? paddlePlanOncePriceId : paddlePriceId)(this.paddle.priceIds(), input.plan, input.interval, input.currency, tier);
    if (!priceId) throw new BadRequestException("currency_not_offered");
    const secret = this.config.get<string>("PADDLE_WEBHOOK_SECRET");
    if (!secret) throw new ServiceUnavailableException("billing_not_configured");
    const lang = input.locale === "sk" || input.locale === "en" ? input.locale : "cs";
    const txn = await this.paddle.createTransaction({
      items: [{ price_id: priceId, quantity: 1 }],
      currency: input.currency,
      customData: {
        tenantId: t.id,
        ref: paddleTenantRef(secret, t.id),
        plan: input.plan,
        interval: input.interval,
        priceTier: tier,
        ...(input.once ? { purpose: "plan_once" } : {}),
      },
      checkoutUrl: `${siteUrl()}/${lang}/pay`,
      customerId: t.paddleCustomerId,
    });
    const url = txn.checkout?.url;
    if (!url) throw new ServiceUnavailableException("billing_provider_unavailable");
    await recordBuyerCheck(db, t.id, evidence, "subscription");
    return { url };
  }

  /**
   * The company's Stripe customer, created on first use, with the IDs, VAT
   * note and language of `evidence` written on it (syncStripeCustomer), so
   * every invoice Stripe issues for it carries them.
   */
  async billingCustomer(
    db: TenantDb,
    t: typeof schema.tenants.$inferSelect,
    email: string | undefined,
    evidence: BuyerEvidence,
    locale: string | undefined,
  ): Promise<string> {
    let customer = t.stripeCustomerId;
    if (!customer) {
      const created = await this.stripe.customers.create({
        ...(email ? { email } : {}),
        name: t.legalName || t.companyName,
        metadata: { tenantId: t.id },
      });
      customer = created.id;
      await db.update(schema.tenants).set({ stripeCustomerId: customer, updatedAt: new Date() }).where(eq(schema.tenants.id, t.id));
    }
    await syncStripeCustomer(this.stripe, customer, evidence, locale ?? t.defaultLocale);
    return customer;
  }

  /**
   * Whether to offer the longer trial for a saved card. `withheld` means the
   * no-card trial was refused or ended (the IČO had one, or the company looks
   * like an earlier one); which signal it was is never shown.
   */
  private trialOffer(t: typeof schema.tenants.$inferSelect, source: string) {
    const available =
      cardTrialEnabled() &&
      source !== "subscription" &&
      t.trialSource !== "card" &&
      !t.isDemo &&
      !t.classroomClassId &&
      Boolean(t.ico);
    return { available, withheld: Boolean(t.trialWithheldAt), totalDays: CARD_TRIAL_DAYS };
  }

  /**
   * The list a running subscription was sold at. Only a company outside the
   * EU/EEA, or a EUR one sold under the old higher euro list, can be off the
   * base list, so only those cost a Stripe read; when Stripe does not
   * answer, the base list.
   */
  private async runningPriceTier(t: typeof schema.tenants.$inferSelect): Promise<PriceTier> {
    const country = (t.country ?? "").toUpperCase();
    const legacy = t.subscriptionCurrency === "EUR" && (LEGACY_EUR_HIGH_TIER_COUNTRIES as readonly string[]).includes(country);
    if (!legacy && (!country || isEeaCountry(country))) return "base";
    if (!this.stripeConfigured || !t.stripeSubscriptionId) return "base";
    const sub = await this.stripe.subscriptions.retrieve(t.stripeSubscriptionId).catch(() => null);
    return subscriptionPriceTier(sub?.metadata);
  }

  /**
   * Stripe Checkout in setup mode: the card is saved, nothing is charged. The
   * card's fingerprint then makes the trial CARD_TRIAL_DAYS long, once per
   * card (WelcomeTrialService.extendWithCard). Behind TRIAL_CARD_EXTENSION.
   */
  async trialCard(db: TenantDb, tenantId: string, email: string | undefined, locale?: string): Promise<{ url: string }> {
    if (!cardTrialEnabled()) throw new ServiceUnavailableException("trial_card_disabled");
    const t = await this.tenant(db, tenantId);
    const offer = this.trialOffer(t, planSummary(t, new Date()).source);
    if (!offer.available) throw new ConflictException(t.ico ? "trial_card_not_available" : "no_ico");

    let customer = t.stripeCustomerId;
    if (!customer) {
      const created = await this.stripe.customers.create({
        ...(email ? { email } : {}),
        name: t.legalName || t.companyName,
        metadata: { tenantId },
      });
      customer = created.id;
      await db.update(schema.tenants).set({ stripeCustomerId: customer, updatedAt: new Date() }).where(eq(schema.tenants.id, tenantId));
    }
    const lang = locale === "cs" || locale === "sk" || locale === "en" ? locale : "cs";
    const session = await this.stripe.checkout.sessions.create({
      mode: "setup",
      currency: "czk",
      payment_method_types: ["card"],
      customer,
      client_reference_id: tenantId,
      metadata: { tenantId, purpose: "trial_card" },
      locale: lang,
      success_url: `${siteUrl()}/${lang}/billing?trial_card={CHECKOUT_SESSION_ID}`,
      cancel_url: `${siteUrl()}/${lang}/billing`,
    });
    if (!session.url) throw new ServiceUnavailableException("billing_not_configured");
    return { url: session.url };
  }

  /** After the setup Checkout returns: read the saved card and extend the trial. */
  async confirmTrialCard(db: TenantDb, tenantId: string, sessionId: string): Promise<{ ok: true; trialEndsAt: string | null }> {
    if (!cardTrialEnabled()) throw new ServiceUnavailableException("trial_card_disabled");
    const session = await this.stripe.checkout.sessions
      .retrieve(sessionId, { expand: ["setup_intent.payment_method"] })
      .catch(() => null);
    if (!session || session.mode !== "setup" || session.metadata?.tenantId !== tenantId || session.metadata?.purpose !== "trial_card") {
      throw new BadRequestException("trial_card_invalid_session");
    }
    const intent = session.setup_intent;
    const pm = intent && typeof intent !== "string" ? intent.payment_method : null;
    const fingerprint = pm && typeof pm !== "string" ? pm.card?.fingerprint : null;
    if (session.status !== "complete" || !intent || typeof intent === "string" || intent.status !== "succeeded" || !fingerprint) {
      throw new BadRequestException("trial_card_incomplete");
    }
    const outcome = await this.welcomeTrial.extendWithCard(db, tenantId, fingerprint);
    if (outcome !== "extended" && outcome !== "already_extended") throw new ConflictException(trialCardError(outcome));
    const t = await this.tenant(db, tenantId);
    return { ok: true, trialEndsAt: t.trialEndsAt?.toISOString() ?? null };
  }

  /** Stripe Customer Portal: change card, download invoices, cancel in one step. */
  async portal(db: TenantDb, tenantId: string, locale?: string): Promise<{ url: string }> {
    const t = await this.tenant(db, tenantId);
    // Paddle's own portal for a company that bought there, whatever BILLING_PROVIDER says now.
    if (t.paddleCustomerId && (t.paddleSubscriptionId || !t.stripeCustomerId)) {
      return { url: await this.paddle.portalUrl(t.paddleCustomerId, t.paddleSubscriptionId) };
    }
    if (!this.stripeConfigured) throw new ServiceUnavailableException("billing_not_configured");
    if (!t.stripeCustomerId) throw new BadRequestException("no_stripe_customer");
    const session = await this.stripe.billingPortal.sessions.create({
      customer: t.stripeCustomerId,
      return_url: `${siteUrl()}/${locale ?? "cs"}/billing`,
    });
    return { url: session.url };
  }

  /**
   * The company's live Stripe subscription. The stored id is checked against
   * the company's own customer, so a stale or foreign id can't be acted on;
   * without one (subscribed before 0063) the customer's subscriptions are
   * searched for the one still running. AddonsService adds its items to it.
   */
  async liveSubscription(db: TenantDb, tenantId: string) {
    if (!this.stripeConfigured) throw new ServiceUnavailableException("billing_not_configured");
    const t = await this.tenant(db, tenantId);
    if (!t.stripeCustomerId) throw new BadRequestException("no_stripe_customer");
    const running = (s: Stripe.Subscription) =>
      (s.status === "active" || s.status === "trialing" || s.status === "past_due") &&
      (typeof s.customer === "string" ? s.customer : s.customer.id) === t.stripeCustomerId;
    let sub: Stripe.Subscription | null = null;
    if (t.stripeSubscriptionId) {
      sub = await this.stripe.subscriptions.retrieve(t.stripeSubscriptionId).catch(() => null);
    }
    if (!sub || !running(sub)) {
      const list = await this.stripe.subscriptions.list({ customer: t.stripeCustomerId, status: "all", limit: 10 });
      sub = list.data.find(running) ?? null;
    }
    if (!sub) throw new BadRequestException("no_subscription");
    return { t, sub };
  }

  /** Writes what Stripe answered, so the panel is right before the webhook arrives. */
  private async saveSubscription(db: TenantDb, tenantId: string, sub: Stripe.Subscription) {
    const { subscriptionInterval, ...details } = stripeSubscriptionDetails(sub);
    await db
      .update(schema.tenants)
      .set({ ...details, ...(subscriptionInterval ? { subscriptionInterval } : {}), updatedAt: new Date() })
      .where(eq(schema.tenants.id, tenantId));
    return {
      interval: subscriptionInterval,
      currency: details.subscriptionCurrency,
      periodEnd: details.subscriptionPeriodEnd?.toISOString() ?? null,
      cancelAt: details.subscriptionCancelAt?.toISOString() ?? null,
    };
  }

  /**
   * Stop renewing (the plan runs to the end of the paid period) or take that
   * back. Nothing is refunded and nothing is charged.
   */
  async setCancelAtPeriodEnd(db: TenantDb, tenantId: string, cancel: boolean) {
    const t = await this.tenant(db, tenantId);
    if (t.paddleSubscriptionId) return this.setPaddleCancel(db, t, cancel);
    const { sub } = await this.liveSubscription(db, tenantId);
    // An end date set some other way (API, newer portal) is a plain cancel_at; clear that too.
    const plainCancelAt = !cancel && sub.cancel_at && !sub.cancel_at_period_end;
    const updated = await this.stripe.subscriptions.update(
      sub.id,
      plainCancelAt ? { cancel_at: "" } : { cancel_at_period_end: cancel },
    );
    this.logger.log(`tenant ${tenantId} ${cancel ? "set" : "cleared"} cancel at period end on ${sub.id}`);
    return this.saveSubscription(db, tenantId, updated);
  }

  /**
   * The Paddle twin of the above. The stored id came from a signed webhook;
   * Paddle's answer is still checked against the company's customer before
   * anything is written.
   */
  private async setPaddleCancel(db: TenantDb, t: typeof schema.tenants.$inferSelect, cancel: boolean) {
    const { id } = await this.livePaddleSubscription(t);
    const updated = cancel ? await this.paddle.cancelAtPeriodEnd(id) : await this.paddle.removeScheduledChange(id);
    this.logger.log(`tenant ${t.id} ${cancel ? "set" : "cleared"} cancel at period end on Paddle ${id}`);
    return this.savePaddleSubscription(db, t.id, updated);
  }

  /**
   * The company's running Paddle subscription. The stored id came from a
   * signed webhook; Paddle's answer is still checked against the company's
   * customer before anything is changed. AddonsService changes its items.
   */
  async livePaddleSubscription(t: typeof schema.tenants.$inferSelect): Promise<PaddleSubscription> {
    if (!t.paddleSubscriptionId) throw new BadRequestException("no_subscription");
    const current = await this.paddle.getSubscription(t.paddleSubscriptionId);
    if (t.paddleCustomerId && current.customer_id !== t.paddleCustomerId) throw new BadRequestException("no_subscription");
    if (current.status === "canceled") throw new BadRequestException("no_subscription");
    return current;
  }

  /** Writes what Paddle answered, so the panel is right before the webhook arrives. */
  async savePaddleSubscription(db: TenantDb, tenantId: string, updated: PaddleSubscription) {
    const u = paddleSubscriptionUpdate(updated, this.paddle.priceIds());
    await db
      .update(schema.tenants)
      .set({
        ...(u.subscriptionInterval ? { subscriptionInterval: u.subscriptionInterval } : {}),
        ...(u.subscriptionCurrency ? { subscriptionCurrency: u.subscriptionCurrency } : {}),
        subscriptionPeriodEnd: u.subscriptionPeriodEnd,
        subscriptionCancelAt: u.subscriptionCancelAt,
        updatedAt: new Date(),
      })
      .where(eq(schema.tenants.id, tenantId));
    return {
      interval: u.subscriptionInterval ?? null,
      currency: u.subscriptionCurrency ?? null,
      periodEnd: u.subscriptionPeriodEnd?.toISOString() ?? null,
      cancelAt: u.subscriptionCancelAt?.toISOString() ?? null,
    };
  }

  /**
   * Monthly <-> yearly on the same plan and currency. The subscription's own
   * product is reused with a new inline price at today's card rate, the same
   * way Checkout prices it, so no Stripe Price objects have to exist. Stripe
   * restarts the billing period on an interval change; the unused part of the
   * old one is credited on the invoice issued right away.
   */
  async changeInterval(db: TenantDb, tenantId: string, interval: BillingInterval) {
    const own = await this.tenant(db, tenantId);
    if (own.paddleSubscriptionId) return this.changePaddleInterval(db, own, interval);
    const { t, sub } = await this.liveSubscription(db, tenantId);
    const item = subscriptionItem(sub);
    if (!item) throw new BadRequestException("no_subscription");
    if (sub.status === "past_due") throw new ConflictException("subscription_past_due");
    if (item.price.recurring?.interval === interval) throw new ConflictException("same_interval");
    const metaPlan = sub.metadata?.plan;
    const plan = isPaidPlan(metaPlan) ? metaPlan : t.subscriptionPlan;
    const currency = cardCurrencyOf(item.price.currency);
    if (!isPaidPlan(plan) || !currency) throw new BadRequestException("subscription_not_changeable");
    const productOf = (i: Stripe.SubscriptionItem) => (typeof i.price.product === "string" ? i.price.product : i.price.product.id);
    // Stripe wants one interval per subscription, so add-on items move with the plan.
    const addons = cardAddonItems(sub);
    const addonItems = addons.map((a) => {
      const addonItem = sub.items.data.find((i) => i.id === a.stripeItemId)!;
      return {
        id: a.stripeItemId,
        price_data: {
          currency: item.price.currency,
          product: productOf(addonItem),
          unit_amount: cardAddonPeriodPriceMinor(a.addon, currency, interval),
          recurring: { interval },
        },
      };
    });
    const updated = await this.stripe.subscriptions.update(sub.id, {
      items: [
        {
          id: item.id,
          price_data: {
            currency: item.price.currency,
            product: productOf(item),
            unit_amount: cardPeriodPriceMinor(plan, currency, interval, subscriptionPriceTier(sub.metadata)),
            recurring: { interval },
          },
        },
        ...addonItems,
      ],
      proration_behavior: "always_invoice",
      metadata: { ...sub.metadata, interval },
    });
    this.logger.log(`tenant ${tenantId} switched ${sub.id} to ${interval}ly billing`);
    return this.saveSubscription(db, tenantId, updated);
  }

  /**
   * The Paddle twin: every item moves to its configured price for the other
   * interval (paddleIntervalChange), charged or credited at once like the
   * Stripe switch. A missing price id is refused before Paddle is called.
   */
  private async changePaddleInterval(db: TenantDb, t: typeof schema.tenants.$inferSelect, interval: BillingInterval) {
    const sub = await this.livePaddleSubscription(t);
    if (sub.status === "past_due") throw new ConflictException("subscription_past_due");
    // Paddle keeps a scheduled cancellation across an item change; switching a plan that is ending makes no sense.
    if (sub.scheduled_change) throw new BadRequestException("subscription_not_changeable");
    const change = paddleIntervalChange(sub, this.paddle.priceIds(), interval);
    if (!change.ok) throw paddleChangeError(change.error);
    const updated = await this.paddle.updateItems(sub.id, change.items, "now");
    this.logger.log(`tenant ${t.id} switched Paddle ${sub.id} to ${interval}ly billing`);
    return this.savePaddleSubscription(db, t.id, updated);
  }

  /**
   * Issues a proforma for a month or a year of `plan` payable by bank
   * transfer. It is a request for payment, not a tax document; the plan
   * starts (or the running prepaid period grows by `months`) when a platform
   * admin marks the payment received (`AdminBillingController`). Nothing
   * renews by itself: the next period is a new proforma, which
   * `PrepaidRemindersCron` issues ahead of the end with `dueDate` set.
   */
  async requestProforma(
    db: TenantDb,
    tenantId: string,
    userId: string | undefined,
    plan: PaidPlan,
    months: ProformaMonths,
    opts: { dueDate?: string; renewal?: boolean } = {},
  ) {
    const payee = platformBillingEntity();
    if (!payee) throw new ServiceUnavailableException("bank_transfer_not_configured");
    // A renewal leans on the check made for the first proforma (platform_ec_sales_list falls back to it),
    // and keeps a koruna period already bought even when the country now locks another currency.
    let evidence = null;
    if (!opts.renewal) {
      const t = await this.tenant(db, tenantId);
      if (!bankTransferOffered(t.country)) throw new BadRequestException("bank_transfer_not_offered");
      // Proformas are in koruna only, so for a company locked to its country's list a transfer would step around it.
      if (!offeredCheckoutCurrency("CZK", t.country)) throw new BadRequestException("currency_not_offered");
      evidence = await assertBusinessBuyer(t);
    }
    const amounts = proformaAmounts(plan, payee.vatRate, months);
    const number = await this.issueProforma(db, tenantId, userId, { kind: "plan", plan, months, ...amounts }, opts.dueDate);
    this.logger.log(`tenant ${tenantId} requested proforma ${number} (${plan}, ${months} months)`);
    const list = await this.proformas(db, tenantId);
    const proforma = list.find((p) => p.number === number) ?? null;
    if (evidence) await recordBuyerCheck(db, tenantId, evidence, "proforma", { proformaId: proforma?.id ?? null });
    return proforma;
  }

  /**
   * Writes a pending proforma and returns its number. Plan proformas and
   * pack or add-on ones are capped separately, so buying a pack never
   * blocks the plan's renewal proforma, or the other way round.
   */
  async issueProforma(
    db: TenantDb,
    tenantId: string,
    userId: string | undefined,
    item:
      | { kind: "plan"; plan: PaidPlan; months: ProformaMonths; amountMinor: number; totalMinor: number }
      | { kind: "pack" | "addon"; item: string; months: 0 | ProformaMonths; quantity: number; units: number | null; amountMinor: number; totalMinor: number },
    dueDate?: string,
  ): Promise<string> {
    const payee = platformBillingEntity();
    if (!payee) throw new ServiceUnavailableException("bank_transfer_not_configured");
    const [{ pending }] = await db
      .select({ pending: count() })
      .from(schema.platformProformas)
      .where(
        and(
          eq(schema.platformProformas.tenantId, tenantId),
          eq(schema.platformProformas.status, "pending"),
          item.kind === "plan" ? eq(schema.platformProformas.kind, "plan") : ne(schema.platformProformas.kind, "plan"),
        ),
      );
    if (pending >= MAX_PENDING_PROFORMAS) throw new ConflictException("too_many_pending_proformas");

    const [{ seq }] = await db.execute<{ seq: string }>(sql`SELECT nextval('platform_proforma_seq')::text AS seq`);
    const now = new Date();
    const ids = proformaIdentifiers(now.getUTCFullYear(), Number(seq));
    const due = new Date(now.getTime() + payee.dueDays * 86_400_000);
    await db.insert(schema.platformProformas).values({
      tenantId,
      number: ids.number,
      variableSymbol: ids.variableSymbol,
      kind: item.kind,
      plan: item.kind === "plan" ? item.plan : null,
      item: item.kind === "plan" ? null : item.item,
      quantity: item.kind === "plan" ? 1 : item.quantity,
      units: item.kind === "plan" ? null : item.units,
      months: item.months,
      currency: "CZK",
      amountMinor: item.amountMinor,
      vatRate: payee.vatRate,
      totalMinor: item.totalMinor,
      dueDate: dueDate ?? isoDate(due),
      createdByUserId: userId ?? null,
    });
    return ids.number;
  }

  /** Newest first; pending ones carry the payee's account and a QR Platba image. */
  async proformas(db: TenantDb, tenantId: string) {
    const rows = await db
      .select()
      .from(schema.platformProformas)
      .where(eq(schema.platformProformas.tenantId, tenantId))
      .orderBy(desc(schema.platformProformas.createdAt))
      .limit(20);
    const payee = platformBillingEntity();
    // The VAT note the final invoice will carry (reverse charge, outside the EU), shown on the proforma too.
    const [t] = rows.length
      ? await db.select({ country: schema.tenants.country, locale: schema.tenants.defaultLocale }).from(schema.tenants).where(eq(schema.tenants.id, tenantId)).limit(1)
      : [];
    const treatment = platformVatTreatment(t?.country);
    const vatNote = treatment ? platformInvoiceNote(treatment, invoiceLang(t?.locale), t?.country) : null;
    return Promise.all(
      rows.map(async (p) => {
        const base = {
          id: p.id,
          number: p.number,
          variableSymbol: p.variableSymbol,
          kind: p.kind,
          plan: p.plan,
          item: p.item,
          quantity: p.quantity,
          months: p.months,
          currency: p.currency,
          amountMinor: p.amountMinor,
          vatRate: p.vatRate,
          totalMinor: p.totalMinor,
          vatNote,
          status: p.status,
          dueDate: p.dueDate,
          paidAt: p.paidAt,
          createdAt: p.createdAt,
        };
        if (p.status !== "pending" || !payee) return { ...base, payment: null };
        const spayd = proformaSpayd(payee, p);
        return {
          ...base,
          payment: {
            payee: { name: payee.name, ico: payee.ico, dic: payee.dic, address: payee.address, email: payee.email },
            iban: payee.iban,
            bic: payee.bic,
            account: payee.account,
            qrDataUrl: await QRCode.toDataURL(spayd, { margin: 1, width: 240 }),
          },
        };
      }),
    );
  }
}
