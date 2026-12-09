import "reflect-metadata";
import { Module, type INestApplication } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { OpenAPIObject } from "@nestjs/swagger";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { API_KEY_CONTROLLERS } from "../api-keys/api-key-controllers";
import { ApiKeysController } from "../api-keys/api-keys.controller";
import { AdminBillingController } from "../billing/admin-billing.controller";
import { BillingController } from "../billing/billing.controller";
import { ChannelLinksServiceController } from "../channel-links/channel-links.controller";
import { ContactsController } from "../contacts/contacts.controller";
import { OAuthController } from "../oauth/oauth.controller";
import { apiKeyOperationIds, buildFullDocument, buildPublicDocument, toPublicDocument } from "./public-openapi";

/**
 * The key controllers next to internal ones the public document must not
 * show: admin, payment webhooks, the AI service's internal routes, key
 * management, OAuth and a dashboard-only tenant controller.
 */
const INTERNAL_CONTROLLERS = [AdminBillingController, BillingController, ChannelLinksServiceController, ApiKeysController, OAuthController, ContactsController];

const operations = (doc: OpenAPIObject) =>
  Object.entries(doc.paths).flatMap(([path, item]) =>
    Object.entries(item as Record<string, { operationId?: string }>)
      .filter(([method]) => ["get", "post", "put", "patch", "delete"].includes(method))
      .map(([method, op]) => ({ route: `${method.toUpperCase()} ${path}`, op })),
  );

describe("public OpenAPI document", () => {
  let app: INestApplication;
  let full: OpenAPIObject;
  let pub: OpenAPIObject;

  beforeAll(async () => {
    @Module({ controllers: [...API_KEY_CONTROLLERS, ...INTERNAL_CONTROLLERS] })
    class ApiSurfaceModule {}
    // Preview mode scans routes without building the services behind them.
    app = await NestFactory.create(ApiSurfaceModule, { logger: false, abortOnError: false, preview: true });
    app.setGlobalPrefix("api");
    full = buildFullDocument(app);
    pub = buildPublicDocument(app, "https://billanta.test");
  }, 600_000);

  afterAll(async () => {
    await app?.close();
  });

  it("lists the routes an API key can call", () => {
    const routes = operations(pub).map((o) => o.route);
    for (const route of [
      "GET /api/v1/invoices",
      "POST /api/v1/invoices",
      "POST /api/v1/invoices/drafts",
      "POST /api/v1/invoices/from-order",
      "GET /api/v1/invoices/{id}/detail",
      "PATCH /api/v1/invoices/{id}",
      "POST /api/v1/invoices/{id}/mark-paid",
      "GET /api/v1/invoices/exchange-rate",
      "POST /api/v1/ai/invoice-suggestion",
      "GET /api/v1/invoice-templates",
      "GET /api/v1/projects",
      "POST /api/v1/time-entries",
    ]) {
      expect(routes).toContain(route);
    }
  });

  it("leaves out admin, billing, webhook, auth and internal routes that the full document has", () => {
    const fullRoutes = operations(full).map((o) => o.route);
    const routes = operations(pub).map((o) => o.route);
    // The full document does have them, so the filter is what keeps them out.
    expect(fullRoutes.some((r) => r.includes("/api/v1/admin/"))).toBe(true);
    expect(fullRoutes).toContain("POST /api/v1/billing/paddle/webhook");
    expect(fullRoutes).toContain("POST /api/v1/internal/channel-links/verify");
    for (const route of routes) {
      expect(route).not.toMatch(/\/admin\/|\/internal\/|webhook|\/billing|\/oauth|\/api-keys|\/auth|\/tenants|\/contacts|\/mcp/);
      expect(route).toMatch(/^[A-Z]+ \/api\/v1\/(invoices|ai|invoice-templates|projects|time-entries)\b/);
    }
  });

  it("leaves out key routes that refuse a key and the dashboard-only invoice routes", () => {
    const routes = operations(pub).map((o) => o.route);
    for (const route of [
      "DELETE /api/v1/invoices/{id}",
      "POST /api/v1/invoices/{id}/cancel",
      "POST /api/v1/invoices/{id}/refresh-parties",
      "POST /api/v1/invoices/{id}/public-link/rotate",
      "PATCH /api/v1/invoices/{id}/public-link",
      "POST /api/v1/invoices/{id}/issue",
      "POST /api/v1/invoices/{id}/send",
      "GET /api/v1/invoices/{id}/pdf",
      "PUT /api/v1/ai/settings",
    ]) {
      expect(fullRoutes()).toContain(route);
      expect(routes).not.toContain(route);
    }
    function fullRoutes() {
      return operations(full).map((o) => o.route);
    }
  });

  it("matches the handlers the guards let a key through, one for one", () => {
    const ids = operations(pub).map((o) => o.op.operationId);
    expect(ids).toHaveLength(apiKeyOperationIds().size);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("tells the scope, both auth schemes and the error shapes", () => {
    const list = (pub.paths["/api/v1/invoices"] as Record<string, Record<string, unknown>>).get;
    const create = (pub.paths["/api/v1/invoices"] as Record<string, Record<string, unknown>>).post;
    expect(list["x-billanta-scope"]).toBe("read");
    expect(create["x-billanta-scope"]).toBe("write");
    expect(create.security).toEqual([{ apiKey: [] }, { oauth2: ["write"] }]);
    expect(Object.keys(pub.components?.securitySchemes ?? {}).sort()).toEqual(["apiKey", "oauth2"]);
    expect(pub.components?.schemas).toHaveProperty("QuotaError");
    expect(pub.servers).toEqual([{ url: "https://billanta.test" }]);
  });

  // Vitest compiles without decorator metadata, so the Nest-built documents
  // above carry no request bodies. Pruning is checked on a hand-made one.
  it("keeps only the schemas the public routes reference, also through nesting", () => {
    const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
    const body = (name: string) => ({ content: { "application/json": { schema: ref(name) } } });
    const doc = toPublicDocument(
      {
        openapi: "3.0.0",
        info: { title: "t", version: "1" },
        paths: {
          "/api/v1/invoices": { post: { operationId: "pub", requestBody: body("CreateInvoiceDto"), responses: {} } },
          "/api/v1/admin/promo": { post: { operationId: "admin", requestBody: body("AdminPromoDto"), responses: {} } },
        },
        components: {
          schemas: {
            CreateInvoiceDto: { type: "object", properties: { line_items: { type: "array", items: ref("LineItemDto") } } },
            LineItemDto: { type: "object" },
            AdminPromoDto: { type: "object" },
          },
        },
      },
      new Set(["pub"]),
    );
    expect(Object.keys(doc.paths)).toEqual(["/api/v1/invoices"]);
    const names = Object.keys(doc.components?.schemas ?? {});
    expect(names).toEqual(expect.arrayContaining(["CreateInvoiceDto", "LineItemDto", "Error", "QuotaError", "WebhookEvent"]));
    expect(names).not.toContain("AdminPromoDto");
  });

  it("keeps no schema of the excluded internal routes", () => {
    for (const name of Object.keys(pub.components?.schemas ?? {})) expect(name).not.toMatch(/Admin|Webhook(?!Event)|Partner|Promo|Billing|ApiKey/);
  });
});
