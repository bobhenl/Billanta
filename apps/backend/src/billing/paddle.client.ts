import { Injectable, Logger, ServiceUnavailableException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import {
  paddleApiBase,
  parsePaddlePriceIds,
  type PaddleItem,
  type PaddlePriceIds,
  type PaddleSubscription,
  type PaddleTransaction,
} from "./paddle";

/** Paddle answers in well under a second; a hung call must not hold the request's DB transaction. */
const TIMEOUT_MS = 15_000;

/**
 * Paddle Billing API v1 over plain fetch (no SDK dependency). The base URL
 * follows PADDLE_ENV (sandbox or live). Errors are logged with Paddle's
 * error code only, never the key or the request body.
 */
@Injectable()
export class PaddleClient {
  private readonly logger = new Logger(PaddleClient.name);

  constructor(private readonly config: ConfigService) {}

  get configured(): boolean {
    return Boolean(this.config.get<string>("PADDLE_API_KEY")) && this.priceIds().size > 0;
  }

  priceIds(): PaddlePriceIds {
    return parsePaddlePriceIds(this.config.get<string>("PADDLE_PRICE_IDS"));
  }

  private async request<T>(method: "GET" | "POST" | "PATCH", path: string, body?: unknown): Promise<T> {
    const key = this.config.get<string>("PADDLE_API_KEY");
    if (!key) throw new ServiceUnavailableException("billing_not_configured");
    const res = await fetch(`${paddleApiBase(process.env)}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        "Paddle-Version": "1",
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch((err: Error) => {
      this.logger.error(`Paddle ${method} ${path.split("/")[1]} failed: ${err.message}`);
      throw new ServiceUnavailableException("billing_provider_unavailable");
    });
    const json = (await res.json().catch(() => null)) as { data?: T; error?: { code?: string } } | null;
    if (!res.ok || !json?.data) {
      this.logger.error(`Paddle ${method} ${path.split("/")[1]} answered ${res.status} ${json?.error?.code ?? ""}`.trim());
      throw new ServiceUnavailableException("billing_provider_unavailable");
    }
    return json.data;
  }

  /**
   * A ready transaction for one price; Paddle.js on `checkoutUrl` (an
   * approved domain) opens the checkout for it through `?_ptxn=`.
   */
  createTransaction(input: {
    items: PaddleItem[];
    currency: string;
    customData: Record<string, string>;
    checkoutUrl: string;
    customerId?: string | null;
  }): Promise<PaddleTransaction> {
    return this.request<PaddleTransaction>("POST", "/transactions", {
      items: input.items,
      currency_code: input.currency,
      custom_data: input.customData,
      checkout: { url: input.checkoutUrl },
      ...(input.customerId ? { customer_id: input.customerId } : {}),
    });
  }

  getTransaction(id: string): Promise<PaddleTransaction> {
    return this.request<PaddleTransaction>("GET", `/transactions/${encodeURIComponent(id)}`);
  }

  getSubscription(id: string): Promise<PaddleSubscription> {
    return this.request<PaddleSubscription>("GET", `/subscriptions/${encodeURIComponent(id)}`);
  }

  /**
   * Replaces the subscription's items. Paddle wants the whole list. More is
   * charged at once (`prorated_immediately`) and with `prevent_change` a
   * declined payment leaves the subscription as it was; less is credited on
   * the next bill.
   */
  updateItems(id: string, items: PaddleItem[], charge: "now" | "next_bill"): Promise<PaddleSubscription> {
    return this.request<PaddleSubscription>("PATCH", `/subscriptions/${encodeURIComponent(id)}`, {
      items,
      ...(charge === "now"
        ? { proration_billing_mode: "prorated_immediately", on_payment_failure: "prevent_change" }
        : { proration_billing_mode: "prorated_next_billing_period" }),
    });
  }

  /** Ends the subscription now, for a refunded first payment. Refunding itself is done in Paddle. */
  cancelNow(id: string): Promise<PaddleSubscription> {
    return this.request<PaddleSubscription>("POST", `/subscriptions/${encodeURIComponent(id)}/cancel`, { effective_from: "immediately" });
  }

  /** Stops renewal at the end of the paid period; nothing is refunded. */
  cancelAtPeriodEnd(id: string): Promise<PaddleSubscription> {
    return this.request<PaddleSubscription>("POST", `/subscriptions/${encodeURIComponent(id)}/cancel`, {
      effective_from: "next_billing_period",
    });
  }

  /** Takes back a scheduled cancellation. */
  removeScheduledChange(id: string): Promise<PaddleSubscription> {
    return this.request<PaddleSubscription>("PATCH", `/subscriptions/${encodeURIComponent(id)}`, { scheduled_change: null });
  }

  /** Paddle's customer portal: payment method, invoices, cancellation. The link is short-lived. */
  async portalUrl(customerId: string, subscriptionId: string | null): Promise<string> {
    const session = await this.request<{ urls?: { general?: { overview?: string } } }>(
      "POST",
      `/customers/${encodeURIComponent(customerId)}/portal-sessions`,
      subscriptionId ? { subscription_ids: [subscriptionId] } : {},
    );
    const url = session.urls?.general?.overview;
    if (!url) throw new ServiceUnavailableException("billing_provider_unavailable");
    return url;
  }
}
