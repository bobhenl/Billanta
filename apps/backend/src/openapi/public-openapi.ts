import type { INestApplication, Type } from "@nestjs/common";
import { GUARDS_METADATA, METHOD_METADATA } from "@nestjs/common/constants";
import { DocumentBuilder, type OpenAPIObject, SwaggerModule } from "@nestjs/swagger";
import { dirname, join } from "node:path";
import { patchNestJsSwagger } from "nestjs-zod";
import { API_KEY_CONTROLLERS } from "../api-keys/api-key-controllers";
import { ISSUE_ORDERS_SCOPE } from "../api-keys/api-key.util";
import { CombinedAuthGuard } from "../auth/combined-auth.guard";
import { PACKS, PLAN_LIMITS } from "../billing/plans";
import { siteUrl } from "../invoices/brand-credit";
import { API_KEY_REFUSED } from "../invoices/api-key-limits";
import { NOTIFICATION_EVENTS } from "../notifications/notification-prefs";

/**
 * The public API reference: only what an `sk_live_` key or a `bat_` OAuth
 * token can call. The full document over every controller also lists the
 * platform-admin, billing-webhook and internal service routes. Those are
 * guarded, but a public map of them helps nobody except someone probing the
 * API, and a key holder reading it would try routes that answer 403.
 *
 * Which routes are public is read from the same metadata that decides it at
 * runtime: the controller is in API_KEY_CONTROLLERS (the middleware list),
 * the handler sits behind CombinedAuthGuard, and it is not marked
 * @ApiKeyRefused(). Nothing is listed by hand, so the docs cannot drift from
 * the guards.
 */

export const PUBLIC_SPEC_PATH = "/api/v1/openapi.json";

const HTTP_METHODS = ["get", "put", "post", "delete", "options", "head", "patch", "trace"] as const;

/** Swagger's default operationId for a handler: `<ControllerClass>_<method>`. */
export const defaultOperationId = (controllerKey: string, methodKey: string) => `${controllerKey}_${methodKey}`;

/** Handlers an API key may call, as Swagger's default operationIds. */
export function apiKeyOperationIds(controllers: readonly Type<unknown>[] = API_KEY_CONTROLLERS): Set<string> {
  const ids = new Set<string>();
  for (const controller of controllers) {
    const classGuards: unknown[] = Reflect.getMetadata(GUARDS_METADATA, controller) ?? [];
    const proto = controller.prototype as Record<string, unknown>;
    for (const name of Object.getOwnPropertyNames(proto)) {
      const handler = proto[name];
      if (name === "constructor" || typeof handler !== "function") continue;
      // RequestMethod.GET is 0, so test for presence, not truthiness.
      if (Reflect.getMetadata(METHOD_METADATA, handler) === undefined) continue;
      const guards = [...classGuards, ...((Reflect.getMetadata(GUARDS_METADATA, handler) as unknown[]) ?? [])];
      if (!guards.includes(CombinedAuthGuard)) continue;
      if (Reflect.getMetadata(API_KEY_REFUSED, handler)) continue;
      ids.add(defaultOperationId(controller.name, name));
    }
  }
  return ids;
}

const fmt = (n: number) => n.toLocaleString("en-US");

function description(): string {
  const limits = PLAN_LIMITS.api_requests;
  const pack = PACKS.api_requests;
  return [
    "The Billanta REST API for your own systems: read invoices, create and edit drafts, record payments, " +
      "track time and let AI pre-fill an invoice or read a receipt.",
    "",
    "## Authentication",
    "Create a key in **Settings › API keys** (owner or admin, two-factor sign-in, Start plan or higher) and send it " +
      "from your server as `Authorization: Bearer sk_live_…`. Apps that connect many companies use OAuth 2.0 " +
      "(see the developer page) and send the access token `bat_…` the same way.",
    "",
    "## Scopes",
    "- `read`: GET requests only. Any other method answers 403.",
    "- `write`: also creates and edits drafts, records payments, manages templates and time entries.",
    `- \`${ISSUE_ORDERS_SCOPE}\`: also lets \`POST /api/v1/invoices/from-order\` issue the invoice, only after the company switches order issuing on in Settings.`,
    "",
    "A key never issues, sends, cancels or deletes a document and never sees the client links. " +
      "Those stay in the dashboard. Drafts wait there for a person to issue them.",
    "",
    "## Limits",
    `Requests made with a key count against the plan's monthly allowance: Start ${fmt(limits.start)}, ` +
      `Plus ${fmt(limits.plus)}, Business ${fmt(limits.business)} (Free has no API access). ` +
      `A one-off pack adds ${fmt(pack.units)} requests and is used after the monthly allowance. ` +
      "Over the limit the API answers `429` with `error: api_quota_exceeded`. " +
      "Requests refused for a bad key or a read-only scope are not counted. " +
      "AI routes also spend one AI credit each when the company uses Billanta's AI key.",
    "",
    "## Errors",
    "Errors are JSON with an HTTP status. Most carry a stable snake_case code you can branch on, " +
      "either as `error` (`{ \"error\": \"not_available_via_api_key\" }`) or as `message` " +
      "(`{ \"statusCode\": 404, \"message\": \"invoice_not_found\", \"error\": \"Not Found\" }`). " +
      "Validation errors are `400` with `errors` listing the fields.",
    "",
    "## Lists",
    "List endpoints return a plain JSON array with every match; there is no paging. " +
      "Invoices and time entries come newest first. " +
      "Narrow big lists with the filters, e.g. `date_field=issue&from=2026-01-01&to=2026-01-31`. " +
      "Time entries return at most 1,000 rows.",
    "",
    "## Retries",
    "`POST /api/v1/invoices` accepts an `Idempotency-Key` header: a retry with the same key returns the draft " +
      "the first request created. `from-order` is idempotent per order id on its own.",
    "",
    "## Versioning",
    "Every path is under `/api/v1`. Within v1 we only add: new endpoints, new optional fields, new response fields. " +
      "Ignore fields you don't know. Changes are announced in the changelog.",
  ].join("\n");
}

function config(site: string) {
  return new DocumentBuilder()
    .setTitle("Billanta API")
    .setDescription(description())
    .setVersion("1")
    .addServer(site)
    .setContact("Billanta", `${site}/en/contact`, "")
    .addBearerAuth({ type: "http", scheme: "bearer", bearerFormat: "sk_live_…", description: "API key from Settings › API keys." }, "apiKey")
    .addOAuth2(
      {
        type: "oauth2",
        description: "Billanta for platforms: authorization code flow with PKCE (S256). The access token starts with bat_.",
        flows: {
          authorizationCode: {
            authorizationUrl: `${site}/en/oauth/authorize`,
            tokenUrl: `${site}/api/v1/oauth/token`,
            refreshUrl: `${site}/api/v1/oauth/token`,
            scopes: {
              read: "Read invoices, templates and time tracking",
              write: "Create and edit drafts; includes read",
              [ISSUE_ORDERS_SCOPE]: "Issue invoices for paid orders through from-order; includes write",
            },
          },
        },
      },
      "oauth2",
    )
    .addTag("invoices", "Invoices, proformas, credit notes and quotes: list, read, drafts, payments.")
    .addTag("invoice-templates", "Saved invoice templates and bulk drafts from a template.")
    .addTag("time-tracking", "Projects, timers and time entries, and drafts from unbilled time.")
    .addTag("ai", "AI pre-fill: free text to invoice fields, a receipt photo to expense fields. Nothing is saved.")
    .build();
}

type Operation = {
  operationId?: string;
  description?: string;
  parameters?: { name: string; in: string; required?: boolean; description?: string }[];
  responses?: Record<string, unknown>;
  security?: Record<string, string[]>[];
  tags?: string[];
  [key: string]: unknown;
};

const ERROR_RESPONSES = {
  Unauthorized: { description: "Missing, unknown or revoked key", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
  Forbidden: {
    description: "The key's scope or the plan does not allow this, or the route is dashboard-only (not_available_via_api_key)",
    content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
  },
  QuotaExceeded: { description: "The monthly API allowance is used up", content: { "application/json": { schema: { $ref: "#/components/schemas/QuotaError" } } } },
};

const ERROR_SCHEMAS = {
  Error: {
    type: "object",
    properties: {
      statusCode: { type: "integer", example: 403 },
      message: { oneOf: [{ type: "string" }, { type: "array", items: { type: "string" } }], example: "This API key is read-only" },
      error: { type: "string", example: "not_available_via_api_key", description: "A stable code, or the HTTP reason phrase" },
    },
  },
  QuotaError: {
    type: "object",
    properties: {
      error: { type: "string", enum: ["api_quota_exceeded"] },
      message: { type: "string" },
      limit: { type: "integer", nullable: true, description: "Monthly allowance of the plan" },
      used: { type: "integer" },
      plan: { type: "string", nullable: true, description: "The cheapest plan with a higher allowance" },
      pack: { type: "string", nullable: true, enum: ["api_requests"], description: "The top-up pack this plan can buy, or null" },
    },
  },
  WebhookEvent: {
    type: "object",
    description:
      "Body of a JSON webhook (Settings › Integrations). Header X-Billanta-Event carries the event, and " +
      "X-Billanta-Signature is sha256= plus the HMAC-SHA256 of the raw body with the webhook's secret. " +
      "Delivery is best effort: one try, 5 s timeout, no retries.",
    required: ["event", "title", "sentAt"],
    properties: {
      event: { type: "string", enum: [...NOTIFICATION_EVENTS, "test"] },
      title: { type: "string" },
      body: { type: "string", nullable: true },
      url: { type: "string", nullable: true, description: "Link to the record in the Billanta dashboard" },
      company: { type: "string" },
      sentAt: { type: "string", format: "date-time" },
    },
  },
};

/** "InvoicesController_list" → "invoices_list". */
function publicOperationId(id: string): string {
  const [controller, method] = id.split("_");
  const base = controller.replace(/Controller$/, "");
  return `${base.charAt(0).toLowerCase()}${base.slice(1)}_${method}`;
}

/** Drops every component schema no remaining path (or kept schema) refers to. */
function pruneSchemas(doc: OpenAPIObject, keep: string[]) {
  const schemas = doc.components?.schemas ?? {};
  const used = new Set<string>(keep);
  const queue: unknown[] = [doc.paths];
  for (const name of keep) queue.push(schemas[name]);
  while (queue.length) {
    const node = queue.pop();
    if (!node || typeof node !== "object") continue;
    for (const [key, value] of Object.entries(node)) {
      if (key === "$ref" && typeof value === "string" && value.startsWith("#/components/schemas/")) {
        const name = value.slice("#/components/schemas/".length);
        if (!used.has(name)) {
          used.add(name);
          queue.push(schemas[name]);
        }
      } else if (value && typeof value === "object") {
        queue.push(value);
      }
    }
  }
  doc.components = { ...doc.components, schemas: Object.fromEntries(Object.entries(schemas).filter(([name]) => used.has(name))) };
}

/**
 * Narrows a full document to `allowed` operations and adds what a key
 * holder needs: the scope per operation, both security schemes, the shared
 * error responses and the webhook payload. Pure, so the spec tests it.
 */
export function toPublicDocument(full: OpenAPIObject, allowed: Set<string>): OpenAPIObject {
  const doc = structuredClone(full) as OpenAPIObject;
  const paths: OpenAPIObject["paths"] = {};
  for (const [path, item] of Object.entries(doc.paths)) {
    const kept: Record<string, unknown> = {};
    for (const method of HTTP_METHODS) {
      const op = (item as Record<string, Operation | undefined>)[method];
      if (!op?.operationId || !allowed.has(op.operationId)) continue;
      const scope = method === "get" ? "read" : "write";
      op.operationId = publicOperationId(op.operationId);
      op.security = [{ apiKey: [] }, { oauth2: [scope] }];
      op["x-billanta-scope"] = scope;
      op.description = [op.description, `Scope: \`${scope}\`.`].filter(Boolean).join("\n\n");
      for (const param of op.parameters ?? []) {
        if (param.in === "header" && param.name.toLowerCase() === "idempotency-key") {
          param.required = false;
          param.description = "Any unique string. A retry with the same key returns the draft the first request created.";
        }
      }
      op.responses = {
        ...op.responses,
        "401": { $ref: "#/components/responses/Unauthorized" },
        "403": { $ref: "#/components/responses/Forbidden" },
        "429": { $ref: "#/components/responses/QuotaExceeded" },
      };
      kept[method] = op;
    }
    if (Object.keys(kept).length) paths[path] = kept;
  }
  doc.paths = paths;

  const usedTags = new Set(Object.values(paths).flatMap((item) => Object.values(item as Record<string, Operation>).flatMap((op) => op.tags ?? [])));
  doc.tags = (doc.tags ?? []).filter((tag) => usedTags.has(tag.name));
  doc.components = {
    ...doc.components,
    schemas: { ...doc.components?.schemas, ...(ERROR_SCHEMAS as NonNullable<NonNullable<OpenAPIObject["components"]>["schemas"]>) },
    responses: { ...doc.components?.responses, ...ERROR_RESPONSES },
  };
  // Swagger's addBearerAuth() leftover from controllers' @ApiBearerAuth(); our schemes replace it.
  if (doc.components.securitySchemes) delete doc.components.securitySchemes.bearer;
  pruneSchemas(doc, Object.keys(ERROR_SCHEMAS));

  // OpenAPI 3.0 has no `webhooks` (3.1 does); Redoc and others read this extension.
  (doc as unknown as Record<string, unknown>)["x-webhooks"] = {
    event: {
      post: {
        summary: "A JSON webhook delivery",
        description: `Events: ${NOTIFICATION_EVENTS.join(", ")}. A test message from Settings sends "test".`,
        requestBody: { content: { "application/json": { schema: { $ref: "#/components/schemas/WebhookEvent" } } } },
        responses: { "2XX": { description: "Any 2xx counts as delivered" } },
      },
    },
  };
  return doc;
}

/**
 * Without the patch every createZodDto body is an empty object in the docs.
 * nestjs-zod 3 finds the factory through a deep import that @nestjs/swagger 11
 * no longer exports (it throws), so hand it the class by file path instead.
 */
function patchZodDtos(): void {
  const dist = dirname(require.resolve("@nestjs/swagger"));
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  patchNestJsSwagger(require(join(dist, "services", "schema-object-factory")).SchemaObjectFactory);
}

/** The full document over every controller: local development only. */
export function buildFullDocument(app: INestApplication): OpenAPIObject {
  patchZodDtos();
  return SwaggerModule.createDocument(app, new DocumentBuilder().setTitle("Billanta API (internal, all routes)").addBearerAuth().build(), {
    operationIdFactory: defaultOperationId,
  });
}

export function buildPublicDocument(app: INestApplication, site = siteUrl()): OpenAPIObject {
  patchZodDtos();
  const full = SwaggerModule.createDocument(app, config(site), { operationIdFactory: defaultOperationId });
  return toPublicDocument(full, apiKeyOperationIds());
}
