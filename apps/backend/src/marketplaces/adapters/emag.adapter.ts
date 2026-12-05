import { USER_AGENT } from "../marketplace-config";
import {
  MarketplaceApiError,
  type AdapterContext,
  type FetchedOrder,
  type FetchResult,
  type MarketplaceAdapter,
  type OrderLine,
  type ReviewReason,
  type UploadInput,
} from "../marketplace.types";

/**
 * eMAG Marketplace API 3 (marketplace-api.emag.ro/api-doc), one host per
 * country. HTTP Basic with the seller's API user; eMAG also checks the
 * caller's IP against the seller's whitelist. The invoice is attached by
 * URL, which eMAG downloads itself.
 */
export const EMAG_REGIONS = ["ro", "hu", "bg"] as const;
const ZONES: Record<string, string> = { ro: "Europe/Bucharest", hu: "Europe/Budapest", bg: "Europe/Sofia" };
const PAGE = 100;
const MAX_PAGES = 20;
/** 3 = prepared, 4 = finalized: the order is confirmed and goes to the buyer. */
const BILLABLE_STATUSES = [3, 4];

const base = (region: string | null) => `https://marketplace-api.emag.${EMAG_REGIONS.includes(region as never) ? region : "ro"}/api-3`;

/** eMAG filters take "YYYY-MM-DD HH:mm:ss" in the marketplace's local time. */
export function emagTime(date: Date, region: string | null): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: ZONES[region ?? "ro"] ?? ZONES.ro, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`;
}

interface EmagProduct {
  name?: string | null;
  part_number?: string | null;
  quantity: number;
  sale_price: string | number;
  currency?: string | null;
  status?: number;
  vat?: string | number | null;
}
export interface EmagOrder {
  id: number | string;
  status: number;
  date?: string | null;
  payment_status?: number | null;
  currency?: string | null;
  shipping_tax?: string | number | null;
  customer?: {
    name?: string | null;
    company?: string | null;
    legal_entity?: number | null;
    is_vat_payer?: number | null;
    registration_number?: string | null;
    email?: string | null;
    phone_1?: string | null;
    billing_name?: string | null;
    billing_country?: string | null;
    billing_city?: string | null;
    billing_street?: string | null;
    billing_postal_code?: string | null;
  } | null;
  products?: EmagProduct[];
  vouchers?: { voucher_name?: string | null; sale_price?: string | number | null; vat?: string | number | null }[] | null;
}

/** eMAG writes the rate as a fraction ("0.2100"); older payloads as a percentage. */
const percent = (vat: string | number | null | undefined): number | null => {
  if (vat == null || vat === "") return null;
  const n = Number(vat);
  if (!Number.isFinite(n)) return null;
  return n > 0 && n < 1 ? Math.round(n * 10_000) / 100 : n;
};

export function mapEmagOrder(order: EmagOrder, region: string | null): FetchedOrder {
  const id = String(order.id);
  if (order.status === 0 || order.status === 5) return { kind: "skip", skipped: { externalOrderId: id, reason: "cancelled" } };
  const c = order.customer ?? {};
  const reasons: ReviewReason[] = [];
  const lines: OrderLine[] = (order.products ?? [])
    .filter((p) => p.status !== 0)
    .map((p) => ({ description: p.name?.trim() || "Položka", quantity: Number(p.quantity), unitPrice: Number(p.sale_price), vatRate: percent(p.vat), code: p.part_number ?? null }));
  for (const v of order.vouchers ?? []) {
    reasons.push("discount_applied");
    const amount = Number(v.sale_price ?? 0);
    if (amount) lines.push({ description: v.voucher_name?.trim() || "Voucher", quantity: 1, unitPrice: amount, vatRate: percent(v.vat) });
  }
  const company = c.legal_entity === 1 ? c.company?.trim() || null : null;
  const country = (c.billing_country ?? region ?? "").trim().toUpperCase().slice(0, 2) || null;
  const regNo = c.registration_number?.replace(/\s/g, "").toUpperCase() || null;
  const shipping = Number(order.shipping_tax ?? 0);

  return {
    kind: "order",
    order: {
      externalOrderId: id,
      orderedAt: order.date ? new Date(order.date.replace(" ", "T")) : null,
      paidAt: order.payment_status === 1 && order.date ? new Date(order.date.replace(" ", "T")) : null,
      currency: (order.currency ?? order.products?.[0]?.currency ?? "RON").toUpperCase(),
      buyer: {
        name: company ?? (c.billing_name?.trim() || c.name?.trim() || ""),
        companyName: company,
        email: c.email ?? null,
        phone: c.phone_1 ?? null,
        street: c.billing_street ?? null,
        city: c.billing_city ?? null,
        postalCode: c.billing_postal_code ?? null,
        country,
        ico: null,
        // Only a VAT-registered company's number is a VAT ID; other numbers stay out (review instead).
        dic: company && c.is_vat_payer === 1 && regNo ? (/^[A-Z]{2}/.test(regNo) ? regNo : `${country ?? ""}${regNo}`) : null,
      },
      lines,
      // The docs do not say whether shipping_tax includes VAT, so it is taken as net and left to review.
      shipping: shipping > 0 ? { description: "Doprava", quantity: 1, unitPrice: shipping, vatRate: null } : null,
      prices: "net",
      expectedTotal: null,
      reviewReasons: shipping > 0 ? [...reasons, "vat_rate_missing"] : reasons,
    },
  };
}

export class EmagAdapter implements MarketplaceAdapter {
  readonly id = "emag" as const;

  private async call<T>(ctx: AdapterContext, path: string, body: unknown): Promise<T> {
    const { username, password } = ctx.credentials;
    if (!username || !password) throw new MarketplaceApiError("auth_failed", null, true);
    const res = await ctx.fetch(`${base(ctx.region)}${path}`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${username}:${password}`).toString("base64")}`,
        "Content-Type": "application/json",
        Accept: "application/json",
        "User-Agent": USER_AGENT,
      },
      body: JSON.stringify(body),
    });
    if (res.status === 401 || res.status === 403) throw new MarketplaceApiError("auth_failed", res.status, true);
    if (res.status === 429) throw new MarketplaceApiError("rate_limited", 429);
    if (!res.ok) throw new MarketplaceApiError(`http_${res.status}`, res.status);
    // eMAG answers 200 with isError for refused calls, including a wrong IP or password.
    const json = (await res.json()) as { isError?: boolean; messages?: unknown[]; results?: unknown };
    if (json.isError) {
      const text = JSON.stringify(json.messages ?? []).toLowerCase();
      throw new MarketplaceApiError(text.includes("ip") || text.includes("auth") || text.includes("password") ? "auth_failed" : "api_error", res.status, text.includes("auth") || text.includes("password"));
    }
    return json.results as T;
  }

  async verify(ctx: AdapterContext): Promise<void> {
    await this.call(ctx, "/order/count", {});
  }

  async fetchOrders(ctx: AdapterContext, cursor: string | null): Promise<FetchResult> {
    const started = ctx.now();
    if (cursor == null) return { orders: [], cursor: started.toISOString(), more: false };
    const seen = new Map<string, EmagOrder>();
    let more = false;
    for (const status of BILLABLE_STATUSES) {
      for (let page = 1; ; page++) {
        if (page > MAX_PAGES) {
          more = true;
          break;
        }
        const results = await this.call<EmagOrder[]>(ctx, "/order/read", { status, modifiedAfter: emagTime(new Date(cursor), ctx.region), currentPage: page, itemsPerPage: PAGE });
        for (const order of results ?? []) seen.set(String(order.id), order);
        if ((results ?? []).length < PAGE) break;
      }
    }
    const orders: FetchedOrder[] = [];
    for (const [id, order] of seen) {
      if (await ctx.isKnown(id)) continue;
      orders.push(mapEmagOrder(order, ctx.region));
    }
    return { orders, cursor: more ? cursor : new Date(started.getTime() - 60_000).toISOString(), more };
  }

  async uploadInvoice(ctx: AdapterContext, input: UploadInput): Promise<{ documentId: string | null }> {
    await this.call(ctx, "/order/attachments/save", {
      data: [{ order_id: Number(input.externalOrderId), order_type: 3, name: input.filename, url: input.publicPdfUrl, type: 1 }],
    });
    return { documentId: null };
  }
}
