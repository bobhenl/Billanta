import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MarketplaceApiError, type AdapterContext } from "../marketplace.types";
import { AllegroAdapter, allegroLogin, mapAllegroOrder, type AllegroCheckoutForm } from "./allegro.adapter";
import { EmagAdapter, emagTime, mapEmagOrder, type EmagOrder } from "./emag.adapter";
import { KauflandAdapter, kauflandSignature, mapKauflandOrder, type KauflandOrder } from "./kaufland.adapter";

/**
 * Fixtures follow the payload examples in each marketplace's API docs. No
 * test talks to a real marketplace: fetch is a recorder that answers by URL.
 */
type Route = (url: string, init: RequestInit) => { status?: number; body?: unknown } | undefined;

function fakeFetch(route: Route) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = vi.fn(async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input);
    calls.push({ url, init });
    const answer = route(url, init);
    if (!answer) return new Response("not found", { status: 404 });
    return new Response(answer.body === undefined ? null : JSON.stringify(answer.body), { status: answer.status ?? 200, headers: { "Content-Type": "application/json" } });
  });
  return { fn: fn as unknown as typeof fetch, calls };
}

function context(fetchFn: typeof fetch, patch: Partial<AdapterContext> = {}): AdapterContext {
  return {
    credentials: {},
    sandbox: false,
    region: null,
    fetch: fetchFn,
    now: () => new Date("2026-12-05T10:00:00Z"),
    saveCredentials: vi.fn(async () => undefined),
    isKnown: vi.fn(async () => false),
    ...patch,
  };
}

const env = { ...process.env };
beforeEach(() => {
  process.env.ALLEGRO_CLIENT_ID = "test-client";
  process.env.ALLEGRO_CLIENT_SECRET = "test-secret";
  process.env.KAUFLAND_PARTNER_CLIENT_KEY = "partner-key";
  process.env.KAUFLAND_PARTNER_SECRET_KEY = "partner-secret";
});
afterEach(() => {
  process.env = { ...env };
});

// ------------------------------------------------------------------ Allegro

const allegroForm = (patch: Partial<AllegroCheckoutForm> = {}): AllegroCheckoutForm => ({
  id: "29738e61-7f6a-11e8-ac45-09db60ede9d6",
  status: "READY_FOR_PROCESSING",
  buyer: { email: "pf8b8ml5+1a1d1a1@allegromail.pl", login: "User_1", firstName: "Jan", lastName: "Kowalski", companyName: null, phoneNumber: "+48 123 123 123", address: { street: "Grunwaldzka 182", city: "Poznań", postCode: "60-166", countryCode: "PL" } },
  payment: { type: "ONLINE", finishedAt: "2026-12-04T12:00:00.000Z", paidAmount: { amount: "135.98", currency: "PLN" } },
  delivery: { method: { name: "Allegro Paczkomaty InPost" }, cost: { amount: "11.99", currency: "PLN" } },
  invoice: { required: false, address: null },
  lineItems: [{ offer: { name: "Kabel USB-C", external: { id: "SKU-1" } }, quantity: 2, price: { amount: "61.99", currency: "PLN" }, tax: { rate: "23.00" }, boughtAt: "2026-12-04T11:58:00.000Z" }],
  summary: { totalToPay: { amount: "135.97", currency: "PLN" } },
  ...patch,
});

describe("mapAllegroOrder", () => {
  it("maps a paid order with shipping as its own line", () => {
    const result = mapAllegroOrder(allegroForm());
    expect(result.kind).toBe("order");
    if (result.kind !== "order") return;
    const o = result.order;
    expect(o).toMatchObject({ currency: "PLN", prices: "gross", expectedTotal: 135.97, reviewReasons: [] });
    expect(o.buyer).toMatchObject({ name: "Jan Kowalski", country: "PL", postalCode: "60-166", ico: null, dic: null });
    expect(o.lines).toEqual([{ description: "Kabel USB-C", quantity: 2, unitPrice: 61.99, vatRate: 23, code: "SKU-1" }]);
    expect(o.shipping).toEqual({ description: "Doprava (Allegro Paczkomaty InPost)", quantity: 1, unitPrice: 11.99, vatRate: null });
    expect(o.paidAt?.toISOString()).toBe("2026-12-04T12:00:00.000Z");
  });

  it("takes the invoice address and typed IDs when the buyer asked for an invoice", () => {
    const result = mapAllegroOrder(
      allegroForm({
        invoice: {
          required: true,
          address: { street: "Náměstí 5", city: "Brno", zipCode: "60200", countryCode: "CZ", company: { name: "Firma s.r.o.", ids: [{ type: "CZ_ICO", value: "27082440" }, { type: "CZ_DIC", value: "27082440" }] } },
        },
      }),
    );
    if (result.kind !== "order") throw new Error("expected an order");
    expect(result.order.buyer).toMatchObject({ name: "Firma s.r.o.", companyName: "Firma s.r.o.", ico: "27082440", dic: "CZ27082440", country: "CZ", city: "Brno" });
  });

  it("treats cash on delivery as unpaid and notes discounts", () => {
    const form = allegroForm({ payment: { type: "CASH_ON_DELIVERY", finishedAt: null } });
    form.lineItems![0].discounts = [{ type: "COUPON" }];
    const result = mapAllegroOrder(form);
    if (result.kind !== "order") throw new Error("expected an order");
    expect(result.order.paidAt).toBeNull();
    expect(result.order.reviewReasons).toEqual(["discount_applied"]);
  });

  it("skips cancelled and not yet paid orders", () => {
    expect(mapAllegroOrder(allegroForm({ status: "CANCELLED" }))).toMatchObject({ kind: "skip", skipped: { reason: "cancelled" } });
    expect(mapAllegroOrder(allegroForm({ status: "BOUGHT" }))).toMatchObject({ kind: "skip", skipped: { reason: "not_billable" } });
  });
});

describe("AllegroAdapter", () => {
  const fresh = { accessToken: "a.eyJ1c2VyX25hbWUiOiJzZWxsZXIifQ.s", refreshToken: "r1", expiresAt: "2026-12-05T20:00:00Z" };

  it("only remembers where the journal ends on the first sync", async () => {
    const { fn, calls } = fakeFetch((url) => (url.endsWith("/order/event-stats") ? { body: { latestEvent: { id: "123", occurredAt: "2026-12-05T09:00:00Z" } } } : undefined));
    const result = await new AllegroAdapter().fetchOrders(context(fn, { credentials: fresh }), null);
    expect(result).toEqual({ orders: [], cursor: "123", more: false });
    expect(calls).toHaveLength(1);
  });

  it("reads paid orders after the cursor and skips the ones already recorded", async () => {
    const { fn, calls } = fakeFetch((url) => {
      if (url.includes("/order/events?")) {
        return { body: { events: [
          { id: "124", order: { checkoutForm: { id: "known" } } },
          { id: "125", order: { checkoutForm: { id: "new" } } },
        ] } };
      }
      if (url.endsWith("/order/checkout-forms/new")) return { body: allegroForm({ id: "new" }) };
      return undefined;
    });
    const ctx = context(fn, { credentials: fresh, isKnown: vi.fn(async (id: string) => id === "known") });
    const result = await new AllegroAdapter().fetchOrders(ctx, "123");
    expect(new URL(calls[0].url).searchParams.get("from")).toBe("123");
    expect(new URL(calls[0].url).searchParams.get("type")).toBe("READY_FOR_PROCESSING");
    expect(result.cursor).toBe("125");
    expect(result.more).toBe(false);
    expect(result.orders.map((o) => (o.kind === "order" ? o.order.externalOrderId : null))).toEqual(["new"]);
    expect(calls.some((c) => c.url.endsWith("/checkout-forms/known"))).toBe(false);
  });

  it("refreshes an expiring token and stores the rotated pair before using it", async () => {
    const { fn, calls } = fakeFetch((url) => {
      if (url === "https://allegro.pl/auth/oauth/token") return { body: { access_token: "new-access", refresh_token: "r2", expires_in: 43_199 } };
      if (url.endsWith("/order/event-stats")) return { body: { latestEvent: null } };
      return undefined;
    });
    const ctx = context(fn, { credentials: { ...fresh, expiresAt: "2026-12-05T10:02:00Z" } });
    const result = await new AllegroAdapter().fetchOrders(ctx, null);
    expect(result.cursor).toBe("start");
    expect(ctx.saveCredentials).toHaveBeenCalledWith(expect.objectContaining({ accessToken: "new-access", refreshToken: "r2" }));
    expect(String(calls[0].init.body)).toContain("grant_type=refresh_token");
    expect((calls[1].init.headers as Record<string, string>).Authorization).toBe("Bearer new-access");
  });

  it("marks a spent refresh token as an auth error", async () => {
    const { fn } = fakeFetch((url) => (url.endsWith("/auth/oauth/token") ? { status: 400, body: { error: "invalid_grant" } } : undefined));
    const error = await new AllegroAdapter().fetchOrders(context(fn, { credentials: { ...fresh, expiresAt: "2026-12-05T10:00:00Z" } }), "1").catch((e) => e);
    expect(error).toBeInstanceOf(MarketplaceApiError);
    expect(error).toMatchObject({ code: "auth_expired", auth: true });
  });

  it("uploads the PDF as multipart and treats an existing file as done", async () => {
    let status = 201;
    const { fn, calls } = fakeFetch((url) => (url.endsWith("/billing-documents/files") ? { status, body: status === 201 ? { id: "doc-1" } : { errors: [] } } : undefined));
    const adapter = new AllegroAdapter();
    const input = { externalOrderId: "o-1", invoiceNumber: "2026001", pdf: Buffer.from("%PDF-1.4"), filename: "2026001.pdf", publicPdfUrl: "https://x" };
    expect(await adapter.uploadInvoice(context(fn, { credentials: fresh }), input)).toEqual({ documentId: "doc-1" });
    expect(calls[0].url).toBe("https://api.allegro.pl/order/o-1/billing-documents/files");
    expect(calls[0].init.body).toBeInstanceOf(FormData);
    status = 409;
    expect(await adapter.uploadInvoice(context(fn, { credentials: fresh }), input)).toEqual({ documentId: null });
    status = 422;
    await expect(adapter.uploadInvoice(context(fn, { credentials: fresh }), input)).rejects.toMatchObject({ code: "upload_not_allowed" });
  });

  it("refuses without app credentials", async () => {
    delete process.env.ALLEGRO_CLIENT_ID;
    const { fn } = fakeFetch(() => undefined);
    await expect(new AllegroAdapter().fetchOrders(context(fn, { credentials: { ...fresh, expiresAt: "2026-12-05T10:00:00Z" } }), "1")).rejects.toMatchObject({ code: "marketplace_not_configured" });
  });

  it("reads the seller login from the token", () => {
    expect(allegroLogin(fresh.accessToken)).toBe("seller");
    expect(allegroLogin("garbage")).toBeNull();
  });
});

// ------------------------------------------------------------------ Kaufland

const kauflandOrder = (patch: Partial<KauflandOrder> = {}): KauflandOrder => ({
  id_order: "MQ4RBYX",
  ts_created_iso: "2026-12-04T08:00:00Z",
  is_marketplace_deemed_supplier: false,
  buyer: { email: "buyer@kaufland-marketplace.cz" },
  billing_address: { first_name: "Petr", last_name: "Svoboda", company_name: null, street: "Hlavní", house_number: "12", postcode: "60200", city: "Brno", phone: null, country: "CZ" },
  order_units: [
    { id_order_unit: 1, status: "need_to_be_sent", price: 24200, vat: 21, currency: "CZK", shipping_rate: 9900, id_offer: 7, product: { title: "Hrnek", eans: ["8590000000001"] } },
    { id_order_unit: 2, status: "need_to_be_sent", price: 24200, vat: 21, currency: "CZK", shipping_rate: 0, id_offer: 7, product: { title: "Hrnek", eans: ["8590000000001"] } },
    { id_order_unit: 3, status: "cancelled", price: 5000, vat: 21, currency: "CZK", shipping_rate: 0, id_offer: 8, product: { title: "Zrušeno" } },
  ],
  ...patch,
});

describe("kauflandSignature", () => {
  it("matches the example in the Seller API docs", () => {
    expect(kauflandSignature("POST", "https://sellerapi.kaufland.com/v2/units/", "", 1411055926, "a7d0cb1da1ddbc86c96ee5fedd341b7d8ebfbb2f5c83cfe0909f4e57f05dd403")).toBe(
      "da0b65f51c0716c1d3fa658b7eaf710583630a762a98c9af8e9b392bd9df2e2a",
    );
  });
});

describe("mapKauflandOrder", () => {
  it("groups units into lines in major units and drops cancelled ones", () => {
    const result = mapKauflandOrder(kauflandOrder());
    if (result.kind !== "order") throw new Error("expected an order");
    expect(result.order.lines).toEqual([{ description: "Hrnek", quantity: 2, unitPrice: 242, vatRate: 21, code: "8590000000001" }]);
    expect(result.order.shipping).toMatchObject({ unitPrice: 99 });
    expect(result.order.expectedTotal).toBe(583);
    expect(result.order.buyer).toMatchObject({ name: "Petr Svoboda", street: "Hlavní 12", country: "CZ" });
  });

  it("leaves deemed-supplier and fully cancelled orders to Kaufland", () => {
    expect(mapKauflandOrder(kauflandOrder({ is_marketplace_deemed_supplier: true }))).toMatchObject({ kind: "skip", skipped: { reason: "marketplace_invoices" } });
    expect(mapKauflandOrder(kauflandOrder({ order_units: [{ id_order_unit: 1, status: "cancelled", price: 1, currency: "CZK" }] }))).toMatchObject({ kind: "skip", skipped: { reason: "cancelled" } });
  });
});

describe("KauflandAdapter", () => {
  it("signs every request with the seller's and the partner's key", async () => {
    const { fn, calls } = fakeFetch((url) => (url.includes("/order-units?") ? { body: { data: [], pagination: { total: 0 } } } : undefined));
    await new KauflandAdapter().verify(context(fn, { credentials: { clientKey: "seller-key", secretKey: "seller-secret" } }));
    const headers = calls[0].init.headers as Record<string, string>;
    const ts = Number(headers["Shop-Timestamp"]);
    expect(headers["Shop-Client-Key"]).toBe("seller-key");
    expect(headers["Shop-Signature"]).toBe(kauflandSignature("GET", calls[0].url, "", ts, "seller-secret"));
    expect(headers["Shop-Partner-Signature"]).toBe(kauflandSignature("GET", calls[0].url, "", ts, "partner-secret"));
  });

  it("reads changed units since the cursor, then each new order once", async () => {
    const { fn, calls } = fakeFetch((url) => {
      if (url.includes("/order-units?")) return { body: { data: [{ id_order: "MQ4RBYX" }, { id_order: "MQ4RBYX" }, { id_order: "OLD" }], pagination: { total: 3 } } };
      if (url.endsWith("/orders/MQ4RBYX")) return { body: { data: kauflandOrder() } };
      return undefined;
    });
    const ctx = context(fn, { credentials: { clientKey: "k", secretKey: "s" }, region: "cz", isKnown: vi.fn(async (id: string) => id === "OLD") });
    const result = await new KauflandAdapter().fetchOrders(ctx, "2026-12-05T09:00:00.000Z");
    const query = new URL(calls[0].url).searchParams;
    expect(query.getAll("status")).toEqual(["need_to_be_sent", "sent", "sent_and_autopaid", "received"]);
    expect(query.get("storefront")).toBe("cz");
    expect(calls.filter((c) => c.url.includes("/orders/"))).toHaveLength(1);
    expect(result.orders).toHaveLength(1);
    // A minute of overlap before this sync started.
    expect(result.cursor).toBe("2026-12-05T09:59:00.000Z");
  });

  it("refuses without the partner keys and reports bad seller keys as auth errors", async () => {
    const { fn } = fakeFetch(() => ({ status: 401, body: {} }));
    await expect(new KauflandAdapter().verify(context(fn, { credentials: { clientKey: "k", secretKey: "s" } }))).rejects.toMatchObject({ code: "auth_failed", auth: true });
    delete process.env.KAUFLAND_PARTNER_SECRET_KEY;
    await expect(new KauflandAdapter().verify(context(fn, { credentials: { clientKey: "k", secretKey: "s" } }))).rejects.toMatchObject({ code: "marketplace_not_configured" });
  });
});

// ------------------------------------------------------------------ eMAG

const emagOrder = (patch: Partial<EmagOrder> = {}): EmagOrder => ({
  id: 4512345,
  status: 4,
  date: "2026-12-04 10:15:00",
  payment_status: 1,
  currency: "RON",
  shipping_tax: "19.99",
  customer: { name: "Ion Popescu", company: "", legal_entity: 0, is_vat_payer: 0, email: "x@emag.ro", phone_1: "0722000000", billing_name: "Ion Popescu", billing_country: "RO", billing_city: "București", billing_street: "Str. Exemplu 1", billing_postal_code: "010101" },
  products: [{ name: "Cana", part_number: "CANA-1", quantity: 2, sale_price: "50.4202", currency: "RON", status: 1, vat: "0.2100" }],
  vouchers: [],
  ...patch,
});

describe("mapEmagOrder", () => {
  it("maps net prices, converts the fractional rate and leaves shipping VAT to review", () => {
    const result = mapEmagOrder(emagOrder(), "ro");
    if (result.kind !== "order") throw new Error("expected an order");
    expect(result.order.prices).toBe("net");
    expect(result.order.lines).toEqual([{ description: "Cana", quantity: 2, unitPrice: 50.4202, vatRate: 21, code: "CANA-1" }]);
    expect(result.order.reviewReasons).toEqual(["vat_rate_missing"]);
    expect(result.order.buyer).toMatchObject({ name: "Ion Popescu", companyName: null, dic: null, country: "RO" });
    expect(result.order.paidAt).not.toBeNull();
  });

  it("uses a VAT-registered company's number as its VAT ID and books vouchers as lines", () => {
    const result = mapEmagOrder(
      emagOrder({
        customer: { company: "SC Firma SRL", legal_entity: 1, is_vat_payer: 1, registration_number: "RO 123456", billing_country: "RO" },
        vouchers: [{ voucher_name: "Reducere", sale_price: "-10", vat: "0.21" }],
        shipping_tax: 0,
      }),
      "ro",
    );
    if (result.kind !== "order") throw new Error("expected an order");
    expect(result.order.buyer).toMatchObject({ name: "SC Firma SRL", dic: "RO123456" });
    expect(result.order.lines[1]).toMatchObject({ description: "Reducere", unitPrice: -10, vatRate: 21 });
    expect(result.order.reviewReasons).toEqual(["discount_applied"]);
  });

  it("skips cancelled orders and treats cash on delivery as unpaid", () => {
    expect(mapEmagOrder(emagOrder({ status: 0 }), "ro")).toMatchObject({ kind: "skip", skipped: { reason: "cancelled" } });
    const result = mapEmagOrder(emagOrder({ payment_status: 0 }), "ro");
    expect(result.kind === "order" && result.order.paidAt).toBeNull();
  });
});

describe("EmagAdapter", () => {
  it("formats filters in the marketplace's local time", () => {
    expect(emagTime(new Date("2026-12-05T10:00:00Z"), "ro")).toBe("2026-12-05 12:00:00");
    expect(emagTime(new Date("2026-07-05T10:00:00Z"), "hu")).toBe("2026-07-05 12:00:00");
  });

  it("reads prepared and finalized orders on the region's host", async () => {
    const { fn, calls } = fakeFetch((url, init) => {
      const body = JSON.parse(String(init.body)) as { status: number };
      if (url === "https://marketplace-api.emag.hu/api-3/order/read") return { body: { isError: false, results: body.status === 4 ? [emagOrder({ id: 1 })] : [emagOrder({ id: 2, status: 3 })] } };
      return undefined;
    });
    const result = await new EmagAdapter().fetchOrders(context(fn, { credentials: { username: "u", password: "p" }, region: "hu" }), "2026-12-05T09:00:00.000Z");
    expect(calls.map((c) => JSON.parse(String(c.init.body)).status)).toEqual([3, 4]);
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe(`Basic ${Buffer.from("u:p").toString("base64")}`);
    expect(result.orders).toHaveLength(2);
  });

  it("turns eMAG's isError answers into errors", async () => {
    const { fn } = fakeFetch(() => ({ body: { isError: true, messages: ["Invalid vendor ip [1.2.3.4]"] } }));
    await expect(new EmagAdapter().verify(context(fn, { credentials: { username: "u", password: "p" }, region: "ro" }))).rejects.toMatchObject({ code: "auth_failed" });
  });

  it("attaches the invoice by its public URL", async () => {
    const { fn, calls } = fakeFetch(() => ({ body: { isError: false, results: [] } }));
    await new EmagAdapter().uploadInvoice(context(fn, { credentials: { username: "u", password: "p" }, region: "ro" }), {
      externalOrderId: "4512345",
      invoiceNumber: "2026001",
      pdf: Buffer.from(""),
      filename: "2026001.pdf",
      publicPdfUrl: "https://app.example.test/api/v1/public/invoices/tok/pdf",
    });
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ data: [{ order_id: 4512345, order_type: 3, name: "2026001.pdf", url: "https://app.example.test/api/v1/public/invoices/tok/pdf", type: 1 }] });
  });
});
