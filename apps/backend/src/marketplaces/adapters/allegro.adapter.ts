import { allegroApp, allegroRedirectUrl, USER_AGENT } from "../marketplace-config";
import {
  MarketplaceApiError,
  type AdapterContext,
  type FetchedOrder,
  type FetchResult,
  type MarketplaceAdapter,
  type MarketplaceOrder,
  type ReviewReason,
  type UploadInput,
} from "../marketplace.types";

/**
 * Allegro REST API (developer.allegro.pl): OAuth authorization code flow,
 * paid orders from the order event journal, invoice PDF upload per order.
 * Allegro also runs allegro.cz/.sk/.hu on the same API.
 */
const SCOPES = "allegro:api:orders:read allegro:api:orders:write";
const ACCEPT = "application/vnd.allegro.public.v1+json";
const PAGE = 100;
/** A cursor meaning "the journal was empty when connected": read it from its start. */
const FROM_START = "start";

const authBase = (sandbox: boolean) => (sandbox ? "https://allegro.pl.allegrosandbox.pl" : "https://allegro.pl");
const apiBase = (sandbox: boolean) => (sandbox ? "https://api.allegro.pl.allegrosandbox.pl" : "https://api.allegro.pl");

function requireApp(sandbox: boolean) {
  const app = allegroApp(sandbox);
  if (!app) throw new MarketplaceApiError("marketplace_not_configured");
  return app;
}

export function allegroAuthorizeUrl(sandbox: boolean, state: string): string {
  const app = requireApp(sandbox);
  const params = new URLSearchParams({ response_type: "code", client_id: app.clientId, redirect_uri: allegroRedirectUrl(), state, scope: SCOPES });
  return `${authBase(sandbox)}/auth/oauth/authorize?${params}`;
}

export interface AllegroTokens extends Record<string, string> {
  accessToken: string;
  refreshToken: string;
  expiresAt: string;
}

async function tokenRequest(fetchFn: typeof fetch, sandbox: boolean, body: Record<string, string>, now: Date): Promise<AllegroTokens> {
  const app = requireApp(sandbox);
  const res = await fetchFn(`${authBase(sandbox)}/auth/oauth/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${app.clientId}:${app.clientSecret}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
      "User-Agent": USER_AGENT,
    },
    body: new URLSearchParams(body).toString(),
  });
  // 400/401 here means the code or refresh token is spent: the seller has to connect again.
  if (!res.ok) throw new MarketplaceApiError(res.status === 400 || res.status === 401 ? "auth_expired" : `http_${res.status}`, res.status, res.status === 400 || res.status === 401);
  const json = (await res.json()) as { access_token?: string; refresh_token?: string; expires_in?: number };
  if (!json.access_token || !json.refresh_token) throw new MarketplaceApiError("auth_failed", res.status, true);
  return {
    accessToken: json.access_token,
    refreshToken: json.refresh_token,
    expiresAt: new Date(now.getTime() + (json.expires_in ?? 43_200) * 1000).toISOString(),
  };
}

/** The code is valid for only a few seconds, so the callback exchanges it at once. */
export function allegroExchangeCode(fetchFn: typeof fetch, sandbox: boolean, code: string, now: Date): Promise<AllegroTokens> {
  return tokenRequest(fetchFn, sandbox, { grant_type: "authorization_code", code, redirect_uri: allegroRedirectUrl() }, now);
}

/** The seller's Allegro login from the access token's `user_name` claim, for the connection label. */
export function allegroLogin(accessToken: string): string | null {
  try {
    const payload = JSON.parse(Buffer.from(accessToken.split(".")[1] ?? "", "base64url").toString("utf8")) as { user_name?: unknown };
    return typeof payload.user_name === "string" ? payload.user_name.slice(0, 100) : null;
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------ order shape (only what we read)

interface Money {
  amount: string;
  currency: string;
}
interface AllegroAddress {
  street?: string | null;
  city?: string | null;
  postCode?: string | null;
  zipCode?: string | null;
  countryCode?: string | null;
}
export interface AllegroCheckoutForm {
  id: string;
  status: string;
  updatedAt?: string;
  buyer?: { email?: string | null; login?: string | null; firstName?: string | null; lastName?: string | null; companyName?: string | null; phoneNumber?: string | null; address?: AllegroAddress | null };
  payment?: { type?: string | null; finishedAt?: string | null; paidAmount?: Money | null } | null;
  delivery?: { method?: { name?: string | null } | null; cost?: Money | null } | null;
  invoice?: {
    required?: boolean;
    address?: (AllegroAddress & { company?: { name?: string | null; ids?: { type: string; value: string }[] | null; taxId?: string | null } | null; naturalPerson?: { firstName?: string | null; lastName?: string | null } | null }) | null;
  } | null;
  lineItems?: { offer?: { name?: string | null; external?: { id?: string | null } | null }; quantity: number; price: Money; tax?: { rate?: string | null } | null; discounts?: unknown[] | null; boughtAt?: string | null }[];
  surcharges?: unknown[] | null;
  summary?: { totalToPay?: Money | null } | null;
}

const prefixed = (prefix: string, value: string) => {
  const v = value.replace(/[\s-]/g, "").toUpperCase();
  return /^[A-Z]{2}/.test(v) ? v : `${prefix}${v}`;
};

/** Buyer IDs as Allegro labels them; OTHER stays out, so the order goes to review as a company without an ID. */
function buyerIds(ids: { type: string; value: string }[]): { ico: string | null; dic: string | null } {
  let ico: string | null = null;
  let dic: string | null = null;
  for (const { type, value } of ids) {
    if (!value?.trim()) continue;
    if (type === "CZ_ICO" || type === "SK_ICO") ico ??= value.replace(/\s/g, "");
    else if (type === "CZ_DIC") dic ??= prefixed("CZ", value);
    else if (type === "SK_IC_DPH") dic ??= prefixed("SK", value);
    else if (type === "PL_NIP") dic ??= prefixed("PL", value);
    else if (type === "HU_ADOSZAM") dic ??= prefixed("HU", value.replace(/\D/g, "").slice(0, 8));
    else if (type === "VAT_EU") dic ??= prefixed("", value);
  }
  return { ico, dic };
}

export function mapAllegroOrder(form: AllegroCheckoutForm): FetchedOrder {
  if (form.status === "CANCELLED") return { kind: "skip", skipped: { externalOrderId: form.id, reason: "cancelled" } };
  if (form.status !== "READY_FOR_PROCESSING") return { kind: "skip", skipped: { externalOrderId: form.id, reason: "not_billable" } };

  const reasons: ReviewReason[] = [];
  const invoiceAddress = form.invoice?.required ? form.invoice.address : null;
  const address = invoiceAddress ?? form.buyer?.address ?? null;
  const company = invoiceAddress?.company ?? null;
  const ids = buyerIds([...(company?.ids ?? []), ...(company?.taxId ? [{ type: "VAT_EU", value: company.taxId }] : [])]);
  const person = invoiceAddress?.naturalPerson ?? form.buyer;
  const personName = [person?.firstName, person?.lastName].filter(Boolean).join(" ").trim();
  const companyName = company?.name?.trim() || (invoiceAddress ? null : form.buyer?.companyName?.trim()) || null;

  const lines = (form.lineItems ?? []).map((item) => ({
    description: item.offer?.name?.trim() || "Položka",
    quantity: item.quantity,
    unitPrice: Number(item.price.amount),
    vatRate: item.tax?.rate != null && item.tax.rate !== "" ? Number(item.tax.rate) : null,
    code: item.offer?.external?.id ?? null,
  }));
  if ((form.lineItems ?? []).some((item) => (item.discounts?.length ?? 0) > 0)) reasons.push("discount_applied");
  const shippingCost = Number(form.delivery?.cost?.amount ?? 0);
  const total = form.summary?.totalToPay;
  const paid = form.payment?.type !== "CASH_ON_DELIVERY" && form.payment?.finishedAt ? new Date(form.payment.finishedAt) : null;

  const order: MarketplaceOrder = {
    externalOrderId: form.id,
    orderedAt: form.lineItems?.[0]?.boughtAt ? new Date(form.lineItems[0].boughtAt) : form.updatedAt ? new Date(form.updatedAt) : null,
    paidAt: paid,
    currency: (total?.currency ?? form.lineItems?.[0]?.price.currency ?? "PLN").toUpperCase(),
    buyer: {
      name: companyName ?? personName,
      companyName,
      email: form.buyer?.email ?? null,
      phone: form.buyer?.phoneNumber ?? null,
      street: address?.street ?? null,
      city: address?.city ?? null,
      postalCode: address?.zipCode ?? address?.postCode ?? null,
      country: address?.countryCode?.toUpperCase() ?? null,
      ico: ids.ico,
      dic: ids.dic,
    },
    lines,
    shipping: shippingCost > 0 ? { description: form.delivery?.method?.name ? `Doprava (${form.delivery.method.name})` : "Doprava", quantity: 1, unitPrice: shippingCost, vatRate: null } : null,
    prices: "gross",
    expectedTotal: total ? Number(total.amount) : null,
    reviewReasons: reasons,
  };
  return { kind: "order", order };
}

// ------------------------------------------------------------------ adapter

export class AllegroAdapter implements MarketplaceAdapter {
  readonly id = "allegro" as const;

  private async token(ctx: AdapterContext): Promise<string> {
    const creds = ctx.credentials as AllegroTokens;
    if (!creds.accessToken || !creds.refreshToken) throw new MarketplaceApiError("auth_expired", null, true);
    if (new Date(creds.expiresAt).getTime() - ctx.now().getTime() > 5 * 60_000) return creds.accessToken;
    // Allegro rotates the refresh token: store the new pair before using it.
    const next = await tokenRequest(ctx.fetch, ctx.sandbox, { grant_type: "refresh_token", refresh_token: creds.refreshToken, redirect_uri: allegroRedirectUrl() }, ctx.now());
    await ctx.saveCredentials(next);
    ctx.credentials = next;
    return next.accessToken;
  }

  private async call<T>(ctx: AdapterContext, path: string, init: RequestInit = {}): Promise<T> {
    const res = await ctx.fetch(`${apiBase(ctx.sandbox)}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${await this.token(ctx)}`, Accept: ACCEPT, "User-Agent": USER_AGENT, ...(init.headers as Record<string, string> | undefined) },
    });
    if (res.status === 401) throw new MarketplaceApiError("auth_expired", 401, true);
    if (res.status === 403) throw new MarketplaceApiError("forbidden", 403, true);
    if (res.status === 429) throw new MarketplaceApiError("rate_limited", 429);
    if (!res.ok) throw new MarketplaceApiError(`http_${res.status}`, res.status);
    return (res.status === 204 ? {} : await res.json()) as T;
  }

  async fetchOrders(ctx: AdapterContext, cursor: string | null): Promise<FetchResult> {
    if (cursor == null) {
      const stats = await this.call<{ latestEvent?: { id?: string } | null }>(ctx, "/order/event-stats");
      return { orders: [], cursor: stats.latestEvent?.id ?? FROM_START, more: false };
    }
    const params = new URLSearchParams({ type: "READY_FOR_PROCESSING", limit: String(PAGE) });
    if (cursor !== FROM_START) params.set("from", cursor);
    const { events = [] } = await this.call<{ events?: { id: string; order?: { checkoutForm?: { id?: string } } }[] }>(ctx, `/order/events?${params}`);
    const ids = [...new Set(events.map((e) => e.order?.checkoutForm?.id).filter((id): id is string => Boolean(id)))];
    const orders: FetchedOrder[] = [];
    for (const id of ids) {
      if (await ctx.isKnown(id)) continue;
      orders.push(mapAllegroOrder(await this.call<AllegroCheckoutForm>(ctx, `/order/checkout-forms/${encodeURIComponent(id)}`)));
    }
    return { orders, cursor: events.length ? events[events.length - 1].id : cursor, more: events.length === PAGE };
  }

  async uploadInvoice(ctx: AdapterContext, input: UploadInput): Promise<{ documentId: string | null }> {
    const form = new FormData();
    form.append("invoiceNumber", input.invoiceNumber);
    form.append("file", new Blob([new Uint8Array(input.pdf)], { type: "application/pdf" }), input.filename);
    try {
      const res = await this.call<{ id?: string }>(ctx, `/order/${encodeURIComponent(input.externalOrderId)}/billing-documents/files`, { method: "POST", body: form });
      return { documentId: res.id ?? null };
    } catch (error) {
      // 409: this order already has an invoice file, e.g. from an earlier attempt that timed out.
      if (error instanceof MarketplaceApiError && error.status === 409) return { documentId: null };
      if (error instanceof MarketplaceApiError && error.status === 422) throw new MarketplaceApiError("upload_not_allowed", 422);
      if (error instanceof MarketplaceApiError && error.status === 413) throw new MarketplaceApiError("file_too_large", 413);
      throw error;
    }
  }
}
