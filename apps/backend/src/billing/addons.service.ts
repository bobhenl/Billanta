import { BadRequestException, ConflictException, Inject, Injectable, Logger, ServiceUnavailableException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type Stripe from "stripe";
import * as schema from "../../drizzle/schema";
import { addonHoldings, syncCardAddons } from "./addons.repository";
import { addonProformaAmounts, bankTransferOffered, platformBillingEntity, type ProformaMonths } from "./bank-transfer";
import { assertBusinessBuyer, businessBuyerStatus, type BuyerEvidence } from "./business-buyer";
import { checkoutNoticeParams, recordBuyerCheck, stripeInvoiceSettings } from "./buyer-evidence";
import { planSummary } from "./plan-access";
import {
  PACKS,
  PACK_KEYS,
  RECURRING_ADDON_KEYS,
  addonOnPlan,
  packOnPlan,
  type PackKey,
  type RecurringAddonKey,
} from "./plans";
import {
  addonPriceListFor,
  cardAddonPeriodPriceMinor,
  cardAddonUnitPriceMinor,
  cardCurrencyOf,
  checkoutTerms,
  offeredCheckoutCurrency,
  type CardCurrency,
} from "./plan-currencies";
import { paddleAddonChange, paddlePackCheckout, paddleSubscriptionAddons } from "./paddle";
import { PaddleClient } from "./paddle.client";
import { STRIPE_CLIENT } from "./stripe-client.provider";
import { cardAddonItems, subscriptionItem } from "./stripe-subscription";
import { SubscriptionService, paddleChangeError } from "./subscription.service";
import { usageDay } from "./usage";
import { packBalances } from "./usage.repository";

type TenantDb = PostgresJsDatabase<typeof schema>;

/** UI languages; Stripe gets the ones it has, the rest fall back to "auto". */
const SITE_LOCALES = ["cs", "sk", "en", "de", "pl", "uk", "hu", "ro", "fr", "es", "it", "nl", "pt"] as const;
const STRIPE_LOCALES = new Set(["cs", "sk", "en", "de", "pl", "hu", "ro", "fr", "es", "it", "nl", "pt"]);

const PACK_NAMES: Record<PackKey, string> = {
  documents: "Billanta: 10 documents",
  ai_credits: "Billanta: 50 AI credits",
  api_requests: "Billanta: 10,000 API requests",
  vat_filings: "Billanta: VAT filing download",
  accounting_export: "Billanta: accountant export",
};
const ADDON_NAMES: Record<RecurringAddonKey, string> = {
  extra_user: "Billanta: extra user",
  extra_partner: "Billanta: extra net-income partner",
  company_slots: "Billanta: 10 more companies",
};

/** An error answered by the Stripe API (a declined card, a failed payment), not one of ours. */
function isStripeError(err: unknown): boolean {
  const type = (err as { type?: unknown } | null)?.type;
  return typeof type === "string" && type.startsWith("Stripe");
}

function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3100").replace(/\/$/, "");
}

function siteLocale(locale: string | undefined): string {
  return (SITE_LOCALES as readonly string[]).includes(locale ?? "") ? locale! : "cs";
}

/**
 * Packs (one-off, kept until used up) and recurring add-ons (extra users,
 * partners, company slots). Card packs are a Checkout in payment mode and
 * are credited by the webhook; card add-ons are extra items of the live
 * subscription; both can be paid by transfer through a proforma, credited
 * when a platform admin marks it paid. Sold to businesses only, like plans.
 */
@Injectable()
export class AddonsService {
  private readonly logger = new Logger(AddonsService.name);

  constructor(
    @Inject(STRIPE_CLIENT) private readonly stripe: Stripe,
    private readonly subscriptions: SubscriptionService,
    private readonly paddle: PaddleClient,
    private readonly config: ConfigService,
  ) {}

  async status(db: TenantDb, tenantId: string) {
    const t = await this.subscriptions.tenant(db, tenantId);
    const summary = planSummary(t, new Date());
    const today = usageDay();
    const payee = platformBillingEntity();
    const holdings = await addonHoldings(db, tenantId, today);
    const onCard = summary.source === "subscription" && Boolean(t.stripeSubscriptionId || t.paddleSubscriptionId);
    // Packs and add-ons are sold in the currencies the company may buy a plan in, on the same terms.
    const terms = checkoutTerms(t.country);
    return {
      plan: summary.plan,
      // The registered country, so the page words the buyer terms for it.
      country: t.country,
      prices: addonPriceListFor(terms.currencies),
      currencies: terms.currencies,
      defaultCurrency: terms.defaultCurrency,
      currencyLocked: terms.locked,
      balances: await packBalances(db, tenantId),
      packs: holdings.packs.map((p) => ({ ...p, left: p.units - p.used })),
      addons: holdings.addons,
      card: {
        // A Paddle subscription takes add-ons whatever BILLING_PROVIDER says now, like its portal and cancel.
        enabled: this.subscriptions.cardConfigured || Boolean(onCard && t.paddleSubscriptionId),
        // Card add-ons ride on the plan's subscription, in its currency and interval.
        // `status`: a trialing one takes no extra units until it is paid (addon_needs_active_subscription).
        subscription: onCard ? { currency: t.subscriptionCurrency, interval: t.subscriptionInterval, status: t.subscriptionStatus } : null,
        // Configured Paddle keys (pack.*, addon.*); null with Stripe, which prices everything itself.
        priceKeys: this.subscriptions.cardPriceKeys(terms.tier),
      },
      bankTransfer: payee && bankTransferOffered(t.country)
        ? {
            enabled: true,
            vatRate: payee.vatRate,
            packs: Object.fromEntries(PACK_KEYS.map((k) => [k, addonProformaAmounts({ kind: "pack", key: k }, 1, payee.vatRate)])),
            monthly: Object.fromEntries(
              RECURRING_ADDON_KEYS.map((k) => [k, addonProformaAmounts({ kind: "addon", key: k, months: 1 }, 1, payee.vatRate)]),
            ),
            yearly: Object.fromEntries(
              RECURRING_ADDON_KEYS.map((k) => [k, addonProformaAmounts({ kind: "addon", key: k, months: 12 }, 1, payee.vatRate)]),
            ),
          }
        : { enabled: false },
      buyer: businessBuyerStatus(t),
    };
  }

  /** The tenant, refused unless it may buy `item` on its current plan. */
  private async buyer(db: TenantDb, tenantId: string, item: { kind: "pack"; key: PackKey } | { kind: "addon"; key: RecurringAddonKey }) {
    const t = await this.subscriptions.tenant(db, tenantId);
    const plan = planSummary(t, new Date()).plan;
    const fits = item.kind === "pack" ? packOnPlan(item.key, plan) : addonOnPlan(item.key, plan);
    if (!fits) throw new ConflictException(item.kind === "pack" ? "pack_not_on_plan" : "addon_not_on_plan");
    const evidence = await assertBusinessBuyer(t);
    return { t, evidence };
  }

  /** `buyer` for a proforma, which only Czech and Slovak companies get. */
  private async transferBuyer(db: TenantDb, tenantId: string, item: { kind: "pack"; key: PackKey } | { kind: "addon"; key: RecurringAddonKey }) {
    const t = await this.subscriptions.tenant(db, tenantId);
    if (!bankTransferOffered(t.country)) throw new BadRequestException("bank_transfer_not_offered");
    return this.buyer(db, tenantId, item);
  }

  /** Stripe Checkout in payment mode; the webhook credits the pack once it is paid. */
  async packCheckout(
    db: TenantDb,
    tenantId: string,
    email: string | undefined,
    input: { pack: PackKey; quantity: number; currency: CardCurrency; locale?: string },
  ): Promise<{ url: string }> {
    if (!this.subscriptions.cardConfigured) throw new ServiceUnavailableException("billing_not_configured");
    const { t, evidence } = await this.buyer(db, tenantId, { kind: "pack", key: input.pack });
    if (!offeredCheckoutCurrency(input.currency, t.country)) throw new BadRequestException("currency_not_offered");
    if (this.subscriptions.provider === "paddle") return this.paddlePackCheckout(db, t, evidence, input);
    const lang = siteLocale(input.locale);
    const customer = await this.subscriptions.billingCustomer(db, t, email, evidence, input.locale);
    const invoice = stripeInvoiceSettings(evidence, input.locale ?? t.defaultLocale);
    const metadata = { tenantId, purpose: "pack", pack: input.pack, quantity: String(input.quantity) };
    const session = await this.stripe.checkout.sessions.create({
      mode: "payment",
      client_reference_id: tenantId,
      metadata,
      payment_intent_data: { metadata },
      line_items: [
        {
          quantity: input.quantity,
          price_data: {
            currency: input.currency.toLowerCase(),
            unit_amount: cardAddonUnitPriceMinor({ kind: "pack", key: input.pack }, input.currency),
            product_data: { name: PACK_NAMES[input.pack] },
          },
        },
      ],
      // Verified tax IDs are on the customer and Checkout collects none (see SubscriptionService.checkout).
      customer,
      customer_update: { address: "auto", name: "auto" },
      // A paid invoice is the tax document for a one-off payment; the VAT note and IDs go on it explicitly.
      invoice_creation: {
        enabled: true,
        invoice_data: {
          metadata,
          ...(invoice.footer ? { footer: invoice.footer } : {}),
          ...(invoice.customFields.length ? { custom_fields: invoice.customFields } : {}),
        },
      },
      billing_address_collection: "required",
      locale: STRIPE_LOCALES.has(lang) ? (lang as Stripe.Checkout.SessionCreateParams.Locale) : "auto",
      ...checkoutNoticeParams(evidence),
      success_url: `${siteUrl()}/${lang}/billing?pack=success#addons`,
      cancel_url: `${siteUrl()}/${lang}/billing?pack=canceled#addons`,
    });
    if (!session.url) throw new ServiceUnavailableException("billing_not_configured");
    await recordBuyerCheck(db, tenantId, evidence, "pack", { stripeSessionId: session.id });
    return { url: session.url };
  }

  /**
   * A one-time Paddle transaction for the pack's configured price. Paddle
   * collects the buyer's details and tax as merchant of record; the
   * `transaction.completed` webhook credits the pack (PaddleBillingService).
   */
  private async paddlePackCheckout(
    db: TenantDb,
    t: { id: string; paddleCustomerId: string | null },
    evidence: BuyerEvidence,
    input: { pack: PackKey; quantity: number; currency: CardCurrency; locale?: string },
  ): Promise<{ url: string }> {
    const secret = this.config.get<string>("PADDLE_WEBHOOK_SECRET");
    if (!secret) throw new ServiceUnavailableException("billing_not_configured");
    const body = paddlePackCheckout(this.paddle.priceIds(), secret, t.id, input);
    if (!body.ok) throw body.error === "price_not_configured" ? new ServiceUnavailableException(body.error) : new BadRequestException(body.error);
    // /pay is routed in cs, sk and en only, like the plan checkout.
    const lang = input.locale === "sk" || input.locale === "en" ? input.locale : "cs";
    const txn = await this.paddle.createTransaction({
      items: body.items,
      currency: input.currency,
      customData: body.customData,
      checkoutUrl: `${siteUrl()}/${lang}/pay/pack`,
      customerId: t.paddleCustomerId,
    });
    const url = txn.checkout?.url;
    if (!url) throw new ServiceUnavailableException("billing_provider_unavailable");
    await recordBuyerCheck(db, t.id, evidence, "pack");
    return { url };
  }

  /** A proforma for `quantity` packs, with the transfer surcharge; credited when paid. */
  async packTransfer(db: TenantDb, tenantId: string, userId: string | undefined, pack: PackKey, quantity: number) {
    const payee = platformBillingEntity();
    if (!payee) throw new ServiceUnavailableException("bank_transfer_not_configured");
    const { evidence } = await this.transferBuyer(db, tenantId, { kind: "pack", key: pack });
    const amounts = addonProformaAmounts({ kind: "pack", key: pack }, quantity, payee.vatRate);
    const number = await this.subscriptions.issueProforma(db, tenantId, userId, {
      kind: "pack",
      item: pack,
      months: 0,
      quantity,
      units: PACKS[pack].units * quantity,
      ...amounts,
    });
    this.logger.log(`tenant ${tenantId} requested proforma ${number} (${quantity}x ${pack} pack)`);
    return this.proforma(db, tenantId, number, evidence);
  }

  /** A proforma for `quantity` units of an add-on for a month or a year. */
  async addonTransfer(db: TenantDb, tenantId: string, userId: string | undefined, addon: RecurringAddonKey, quantity: number, months: ProformaMonths) {
    const payee = platformBillingEntity();
    if (!payee) throw new ServiceUnavailableException("bank_transfer_not_configured");
    const { evidence } = await this.transferBuyer(db, tenantId, { kind: "addon", key: addon });
    const amounts = addonProformaAmounts({ kind: "addon", key: addon, months }, quantity, payee.vatRate);
    const number = await this.subscriptions.issueProforma(db, tenantId, userId, {
      kind: "addon",
      item: addon,
      months,
      quantity,
      units: null,
      ...amounts,
    });
    this.logger.log(`tenant ${tenantId} requested proforma ${number} (${quantity}x ${addon}, ${months} months)`);
    return this.proforma(db, tenantId, number, evidence);
  }

  private async proforma(db: TenantDb, tenantId: string, number: string, evidence: BuyerEvidence) {
    const list = await this.subscriptions.proformas(db, tenantId);
    const proforma = list.find((p) => p.number === number) ?? null;
    await recordBuyerCheck(db, tenantId, evidence, "proforma", { proformaId: proforma?.id ?? null });
    return proforma;
  }

  /**
   * Sets how many units of a recurring add-on the card subscription carries;
   * 0 removes it. More units are charged right away for the rest of the
   * period; fewer are credited on the next invoice. Cancelling is always
   * allowed, even when the plan no longer takes the add-on.
   */
  async setCardAddon(db: TenantDb, tenantId: string, addon: RecurringAddonKey, quantity: number) {
    if (quantity > 0) await this.buyer(db, tenantId, { kind: "addon", key: addon });
    const own = await this.subscriptions.tenant(db, tenantId);
    if (own.paddleSubscriptionId) return this.setPaddleAddon(db, own, addon, quantity);
    const { sub } = await this.subscriptions.liveSubscription(db, tenantId);
    if (sub.status === "past_due") throw new ConflictException("subscription_past_due");
    const plan = subscriptionItem(sub);
    const currency = cardCurrencyOf(plan?.price.currency);
    const rawInterval: string | undefined = plan?.price.recurring?.interval;
    const interval = rawInterval === "month" || rawInterval === "year" ? rawInterval : null;
    if (!plan || !currency || !interval) {
      throw new BadRequestException("subscription_not_changeable");
    }
    const current = sub.items.data.find((i) => i.metadata?.addon === addon) ?? null;
    const was = current?.quantity ?? 0;
    if (quantity === was) throw new ConflictException("addon_unchanged");
    const increase = quantity > was;
    // More units are charged at once, so only a subscription that is being
    // paid takes them: a trial would invoice 0 for the rest of the period.
    if (increase && sub.status !== "active") throw new ConflictException("addon_needs_active_subscription");
    const proration_behavior = increase ? "always_invoice" : "create_prorations";
    // The default (allow_incomplete) keeps the new quantity even when the card
    // is declined; error_if_incomplete makes Stripe roll the change back.
    const pay = increase ? { payment_behavior: "error_if_incomplete" as const } : {};

    try {
      await this.changeAddonItem(sub.id, current, quantity, proration_behavior, pay, async () => ({
        currency: plan.price.currency,
        product: await this.addonProduct(addon),
        unit_amount: cardAddonPeriodPriceMinor(addon, currency, interval),
        recurring: { interval },
      }), addon);
    } catch (err) {
      if (increase && isStripeError(err)) {
        this.logger.warn(`tenant ${tenantId}: ${addon} to ${quantity} refused by Stripe (${(err as { code?: string }).code ?? "no code"})`);
        throw new ConflictException("addon_payment_failed");
      }
      throw err;
    }
    const updated = await this.stripe.subscriptions.retrieve(sub.id);
    // The webhook does the same; writing now keeps the page right before it arrives.
    await syncCardAddons(db, tenantId, cardAddonItems(updated), usageDay());
    this.logger.log(`tenant ${tenantId} set ${addon} to ${quantity} on ${sub.id}`);
    return this.status(db, tenantId);
  }

  /**
   * The Paddle twin of the above: the add-on is an item of the Paddle
   * subscription on its configured price for the plan's interval and
   * currency. More units are charged at once and a declined payment leaves
   * the subscription unchanged; fewer are credited on the next bill. The
   * webhook syncs the rows too.
   */
  private async setPaddleAddon(db: TenantDb, t: Parameters<SubscriptionService["livePaddleSubscription"]>[0], addon: RecurringAddonKey, quantity: number) {
    const sub = await this.subscriptions.livePaddleSubscription(t);
    if (sub.status === "past_due") throw new ConflictException("subscription_past_due");
    const ids = this.paddle.priceIds();
    const change = paddleAddonChange(sub, ids, addon, quantity);
    if (!change.ok) throw paddleChangeError(change.error);
    const increase = quantity > (change.was ?? 0);
    if (increase && sub.status !== "active") throw new ConflictException("addon_needs_active_subscription");
    const updated = await this.paddle.updateItems(sub.id, change.items, increase ? "now" : "next_bill");
    await syncCardAddons(db, t.id, paddleSubscriptionAddons(updated, ids), usageDay());
    this.logger.log(`tenant ${t.id} set ${addon} to ${quantity} on Paddle ${sub.id}`);
    return this.status(db, t.id);
  }

  private async changeAddonItem(
    subscription: string,
    current: Stripe.SubscriptionItem | null,
    quantity: number,
    proration_behavior: "always_invoice" | "create_prorations",
    pay: { payment_behavior?: "error_if_incomplete" },
    priceData: () => Promise<Stripe.SubscriptionItemCreateParams.PriceData>,
    addon: RecurringAddonKey,
  ) {
    if (!current) {
      await this.stripe.subscriptionItems.create({
        subscription,
        quantity,
        metadata: { addon },
        price_data: await priceData(),
        proration_behavior,
        ...pay,
      });
    } else if (quantity === 0) {
      await this.stripe.subscriptionItems.del(current.id, { proration_behavior });
    } else {
      await this.stripe.subscriptionItems.update(current.id, { quantity, proration_behavior, ...pay });
    }
  }

  /**
   * One Stripe product per add-on with a fixed id, created the first time
   * it is sold, so no price or product ids have to be configured.
   */
  private async addonProduct(addon: RecurringAddonKey): Promise<string> {
    const id = `billanta_addon_${addon}`;
    const existing = await this.stripe.products.retrieve(id).catch(() => null);
    if (existing) return existing.id;
    try {
      return (await this.stripe.products.create({ id, name: ADDON_NAMES[addon], metadata: { addon } })).id;
    } catch (err) {
      // Created by a parallel request in the meantime.
      const again = await this.stripe.products.retrieve(id).catch(() => null);
      if (again) return again.id;
      throw err;
    }
  }
}
