import { createHmac } from "node:crypto";
import { kauflandPartner, USER_AGENT } from "../marketplace-config";
import {
  MarketplaceApiError,
  type AdapterContext,
  type FetchedOrder,
  type FetchResult,
  type MarketplaceAdapter,
  type OrderLine,
  type UploadInput,
} from "../marketplace.types";

/**
 * Kaufland Seller API v2 (sellerapi.kaufland.com). Every request is signed
 * with the seller's key, and as a software partner also with ours. Orders
 * are read through their units, whose statuses say what is billable.
 */
const BASE = "https://sellerapi.kaufland.com/v2";
const PAGE = 100;
const MAX_PAGES = 50;
const BILLABLE = ["need_to_be_sent", "sent", "sent_and_autopaid", "received"];

/** hex HMAC-SHA256 of "METHOD\nURI\nBODY\nTIMESTAMP", the URI with its query exactly as sent. */
export function kauflandSignature(method: string, uri: string, body: string, timestamp: number, secretKey: string): string {
  return createHmac("sha256", secretKey).update([method, uri, body, String(timestamp)].join("\n")).digest("hex");
}

interface KauflandUnit {
  id_order_unit: number | string;
  id_order?: string;
  status: string;
  price: number;
  vat?: number | null;
  currency: string;
  shipping_rate?: number | null;
  id_offer?: number | string | null;
  product?: { title?: string | null; eans?: string[] | null } | null;
}
interface KauflandAddress {
  first_name?: string | null;
  last_name?: string | null;
  company_name?: string | null;
  street?: string | null;
  house_number?: string | null;
  postcode?: string | null;
  city?: string | null;
  phone?: string | null;
  country?: string | null;
}
export interface KauflandOrder {
  id_order: string;
  ts_created_iso?: string | null;
  is_marketplace_deemed_supplier?: boolean;
  buyer?: { email?: string | null } | null;
  billing_address?: KauflandAddress | null;
  order_units?: KauflandUnit[];
}

export function mapKauflandOrder(order: KauflandOrder): FetchedOrder {
  // Kaufland is then the seller towards the buyer and issues the invoice itself.
  if (order.is_marketplace_deemed_supplier) return { kind: "skip", skipped: { externalOrderId: order.id_order, reason: "marketplace_invoices" } };
  const units = (order.order_units ?? []).filter((u) => BILLABLE.includes(u.status));
  if (units.length === 0) {
    const cancelled = (order.order_units ?? []).every((u) => u.status === "cancelled");
    return { kind: "skip", skipped: { externalOrderId: order.id_order, reason: cancelled ? "cancelled" : "not_billable" } };
  }

  // A unit is one piece: same offer at the same price and rate makes one line.
  const lines = new Map<string, OrderLine>();
  for (const u of units) {
    const key = `${u.id_offer ?? u.product?.title}|${u.price}|${u.vat ?? ""}`;
    const line = lines.get(key);
    if (line) line.quantity += 1;
    else lines.set(key, { description: u.product?.title?.trim() || "Položka", quantity: 1, unitPrice: u.price / 100, vatRate: u.vat ?? null, code: u.product?.eans?.[0] ?? null });
  }
  const shipping = units.reduce((sum, u) => sum + (u.shipping_rate ?? 0), 0);
  const goods = units.reduce((sum, u) => sum + u.price, 0);
  const a = order.billing_address ?? {};
  const company = a.company_name?.trim() || null;
  const person = [a.first_name, a.last_name].filter(Boolean).join(" ").trim();
  const created = order.ts_created_iso ? new Date(order.ts_created_iso) : null;

  return {
    kind: "order",
    order: {
      externalOrderId: order.id_order,
      orderedAt: created,
      // Kaufland collects the payment before it releases an order to the seller.
      paidAt: created,
      currency: units[0].currency.toUpperCase(),
      buyer: {
        name: company ?? person,
        companyName: company,
        email: order.buyer?.email ?? null,
        phone: a.phone ?? null,
        street: [a.street, a.house_number].filter(Boolean).join(" ") || null,
        city: a.city ?? null,
        postalCode: a.postcode ?? null,
        country: a.country?.toUpperCase() ?? null,
        // Kaufland passes no buyer IDs, so a company name goes to review (company_without_vat_id).
        ico: null,
        dic: null,
      },
      lines: [...lines.values()],
      shipping: shipping > 0 ? { description: "Doprava", quantity: 1, unitPrice: shipping / 100, vatRate: null } : null,
      prices: "gross",
      expectedTotal: (goods + shipping) / 100,
      reviewReasons: [],
    },
  };
}

export class KauflandAdapter implements MarketplaceAdapter {
  readonly id = "kaufland" as const;

  private async call<T>(ctx: AdapterContext, method: "GET" | "POST", pathAndQuery: string, body?: unknown): Promise<T> {
    const partner = kauflandPartner();
    if (!partner) throw new MarketplaceApiError("marketplace_not_configured");
    const { clientKey, secretKey } = ctx.credentials;
    if (!clientKey || !secretKey) throw new MarketplaceApiError("auth_failed", null, true);
    const uri = `${BASE}${pathAndQuery}`;
    const payload = body === undefined ? "" : JSON.stringify(body);
    const timestamp = Math.floor(ctx.now().getTime() / 1000);
    const res = await ctx.fetch(uri, {
      method,
      headers: {
        Accept: "application/json",
        "User-Agent": USER_AGENT,
        "Shop-Client-Key": clientKey,
        "Shop-Timestamp": String(timestamp),
        "Shop-Signature": kauflandSignature(method, uri, payload, timestamp, secretKey),
        "Shop-Partner-Client-Key": partner.clientKey,
        "Shop-Partner-Signature": kauflandSignature(method, uri, payload, timestamp, partner.secretKey),
        ...(payload ? { "Content-Type": "application/json" } : {}),
      },
      ...(payload ? { body: payload } : {}),
    });
    if (res.status === 401 || res.status === 403) throw new MarketplaceApiError("auth_failed", res.status, true);
    if (res.status === 429) throw new MarketplaceApiError("rate_limited", 429);
    if (!res.ok) throw new MarketplaceApiError(`http_${res.status}`, res.status);
    return (res.status === 204 ? {} : await res.json()) as T;
  }

  /** Cheap signed call to check new keys before they are saved. */
  async verify(ctx: AdapterContext): Promise<void> {
    await this.call(ctx, "GET", "/order-units?limit=1");
  }

  async fetchOrders(ctx: AdapterContext, cursor: string | null): Promise<FetchResult> {
    const started = ctx.now();
    if (cursor == null) return { orders: [], cursor: started.toISOString(), more: false };

    const orderIds = new Set<string>();
    let more = false;
    for (let page = 0; ; page++) {
      if (page === MAX_PAGES) {
        more = true;
        break;
      }
      const params = new URLSearchParams();
      for (const status of BILLABLE) params.append("status", status);
      params.set("ts_updated_from_iso", cursor);
      if (ctx.region) params.set("storefront", ctx.region);
      params.set("limit", String(PAGE));
      params.set("offset", String(page * PAGE));
      const res = await this.call<{ data?: KauflandUnit[]; pagination?: { total?: number } }>(ctx, "GET", `/order-units?${params}`);
      for (const unit of res.data ?? []) if (unit.id_order) orderIds.add(unit.id_order);
      const total = res.pagination?.total ?? 0;
      if ((page + 1) * PAGE >= total || !(res.data ?? []).length) break;
    }

    const orders: FetchedOrder[] = [];
    for (const id of orderIds) {
      if (await ctx.isKnown(id)) continue;
      const { data } = await this.call<{ data: KauflandOrder }>(ctx, "GET", `/orders/${encodeURIComponent(id)}`);
      orders.push(mapKauflandOrder(data));
    }
    // A minute of overlap for units updated while we read; the order key drops the repeats.
    // With more pages than we read, stay put and read the rest next time.
    return { orders, cursor: more ? cursor : new Date(started.getTime() - 60_000).toISOString(), more };
  }

  async uploadInvoice(ctx: AdapterContext, input: UploadInput): Promise<{ documentId: string | null }> {
    const res = await this.call<{ data?: { id_invoice?: number | string } }>(ctx, "POST", `/order-invoices/${encodeURIComponent(input.externalOrderId)}`, {
      original_name: input.filename,
      mime_type: "application/pdf",
      data: input.pdf.toString("base64"),
    });
    return { documentId: res.data?.id_invoice != null ? String(res.data.id_invoice) : null };
  }
}
