import { ForbiddenException, HttpException } from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";
import { ApiKeyOrJwtTenantContextMiddleware } from "./api-key-or-jwt-tenant-context.middleware";

const KEY = `sk_live_${"a".repeat(40)}`;

function setup(countRequest: () => Promise<void>, scopes: string[] = []) {
  const apiKeys = {
    validateKey: vi.fn(async () => ({ apiKeyId: "key-1", tenantId: "tenant-1", scopes })),
    countRequest: vi.fn(countRequest),
    touchLastUsed: vi.fn(),
  };
  const begin = vi.fn(async () => undefined);
  const jwt = { use: vi.fn() };
  const mw = new ApiKeyOrJwtTenantContextMiddleware(apiKeys as never, { sql: { begin } } as never, jwt as never);
  const req = { headers: { authorization: `Bearer ${KEY}` }, method: "GET", body: undefined };
  return { mw, apiKeys, begin, jwt, req };
}

describe("ApiKeyOrJwtTenantContextMiddleware – API quota", () => {
  it("counts every API-key request before it runs", async () => {
    const { mw, apiKeys, begin, req } = setup(async () => undefined);
    await mw.use(req as never, {} as never, vi.fn());
    expect(apiKeys.countRequest).toHaveBeenCalledWith("tenant-1");
    expect(begin).toHaveBeenCalled();
  });

  it("stops a request over the quota before the tenant transaction opens", async () => {
    const quota = new HttpException({ error: "api_quota_exceeded" }, 429);
    const { mw, begin, req } = setup(async () => {
      throw quota;
    });
    const next = vi.fn();
    await mw.use(req as never, {} as never, next);
    expect(next).toHaveBeenCalledWith(quota);
    expect(begin).not.toHaveBeenCalled();
  });

  it("leaves dashboard (JWT) requests uncounted", async () => {
    const { mw, apiKeys, jwt } = setup(async () => undefined);
    await mw.use({ headers: { authorization: "Bearer eyJhbGciOi.x.y" } } as never, {} as never, vi.fn());
    expect(jwt.use).toHaveBeenCalled();
    expect(apiKeys.countRequest).not.toHaveBeenCalled();
  });
});

describe("ApiKeyOrJwtTenantContextMiddleware – read-only keys", () => {
  const run = async (url: string) => {
    const { mw, begin, req } = setup(async () => undefined, ["read"]);
    const next = vi.fn();
    await mw.use({ ...req, method: "POST", originalUrl: url } as never, {} as never, next);
    return { begin, error: next.mock.calls[0]?.[0] };
  };

  it("refuses a write to a REST route", async () => {
    const { begin, error } = await run("/api/v1/invoices");
    expect(error).toBeInstanceOf(ForbiddenException);
    expect(begin).not.toHaveBeenCalled();
  });

  it("lets a POST to the MCP endpoint through, where each tool checks the scope", async () => {
    const { begin, error } = await run("/api/v1/mcp");
    expect(error).toBeUndefined();
    expect(begin).toHaveBeenCalled();
  });

  it("does not treat a path that only starts like the MCP one as MCP", async () => {
    const { begin, error } = await run("/api/v1/mcp-other");
    expect(error).toBeInstanceOf(ForbiddenException);
    expect(begin).not.toHaveBeenCalled();
  });
});

describe("ApiKeyOrJwtTenantContextMiddleware – MCP sign-in (OAuth)", () => {
  const TOKEN = `bat_${"b".repeat(43)}`;
  /** Runs one request; `settings` holds the values of each SQL statement the tenant transaction ran. */
  const run = async (opts: { url: string; auth?: string; body?: unknown; found?: boolean; method?: string }) => {
    const apiKeys = {
      validateKey: vi.fn(async () =>
        opts.found === false ? null : { apiKeyId: "grant-1", tenantId: "tenant-a", scopes: ["read"], oauthClientId: "c-1", mcpOnly: true },
      ),
      countRequest: vi.fn(async () => undefined),
      touchLastUsed: vi.fn(),
    };
    const settings: unknown[][] = [];
    const tx = (_strings: TemplateStringsArray, ...values: unknown[]) => {
      settings.push(values);
      return Promise.resolve([]);
    };
    const begin = vi.fn(async (fn: (t: typeof tx) => Promise<void>) => fn(tx));
    const jwt = { use: vi.fn() };
    const mw = new ApiKeyOrJwtTenantContextMiddleware(apiKeys as never, { sql: { begin } } as never, jwt as never);
    const headers: Record<string, string> = {};
    // Ends the response as soon as the handler runs, so the transaction can finish.
    const res = {
      setHeader: vi.fn((k: string, v: string) => (headers[k] = v)),
      once: vi.fn((event: string, cb: () => void) => event === "finish" && setTimeout(cb, 0)),
    };
    const req: Record<string, unknown> = {
      headers: opts.auth ? { authorization: opts.auth } : {},
      method: opts.method ?? "POST",
      originalUrl: opts.url,
      body: opts.body,
    };
    const next = vi.fn();
    await mw.use(req as never, res as never, next);
    const error = next.mock.calls[0]?.[0] as HttpException | undefined;
    return { apiKeys, begin, jwt, req, headers, error, settings };
  };

  it("answers an MCP call without a token with 401 and where to sign in", async () => {
    const { error, headers, jwt, begin } = await run({ url: "/api/v1/mcp" });
    expect(error?.getStatus()).toBe(401);
    expect(headers["WWW-Authenticate"]).toMatch(/^Bearer resource_metadata="https?:\/\/[^"]+\/\.well-known\/oauth-protected-resource\/api\/v1\/mcp"$/);
    expect(jwt.use).not.toHaveBeenCalled();
    expect(begin).not.toHaveBeenCalled();
  });

  it("does not let a dashboard session onto the MCP endpoint", async () => {
    const { error, headers, jwt } = await run({ url: "/api/v1/mcp", auth: "Bearer eyJhbGciOi.x.y" });
    expect(error?.getStatus()).toBe(401);
    expect(headers["WWW-Authenticate"]).toContain('error="invalid_token"');
    expect(jwt.use).not.toHaveBeenCalled();
  });

  it("refuses an unknown, revoked or expired token with invalid_token", async () => {
    const { error, headers, begin } = await run({ url: "/api/v1/mcp", auth: `Bearer ${TOKEN}`, found: false });
    expect(error?.getStatus()).toBe(401);
    expect(headers["WWW-Authenticate"]).toContain('error="invalid_token"');
    expect(begin).not.toHaveBeenCalled();
  });

  it("tells the lookup whether the request is for MCP, so an assistant token is refused elsewhere", async () => {
    const mcp = await run({ url: "/api/v1/mcp", auth: `Bearer ${TOKEN}` });
    expect(mcp.apiKeys.validateKey).toHaveBeenCalledWith(TOKEN, { mcp: true });
    const rest = await run({ url: "/api/v1/invoices", auth: `Bearer ${TOKEN}`, method: "GET" });
    expect(rest.apiKeys.validateKey).toHaveBeenCalledWith(TOKEN, { mcp: false });
  });

  it("works in the token's own company, never in one the request names", async () => {
    const own = await run({ url: "/api/v1/mcp", auth: `Bearer ${TOKEN}` });
    expect(own.error).toBeUndefined();
    expect(own.settings[0]).toEqual(["tenant-a"]);
    expect((own.req.user as { tenantId: string }).tenantId).toBe("tenant-a");
    const other = await run({ url: "/api/v1/mcp", auth: `Bearer ${TOKEN}`, body: { tenant_id: "tenant-b" } });
    expect(other.error?.getStatus()).toBe(401);
    expect(other.begin).not.toHaveBeenCalled();
  });

  it("credits the assistant in the audit log on MCP, and the API key elsewhere", async () => {
    expect((await run({ url: "/api/v1/mcp", auth: `Bearer ${TOKEN}` })).settings[1]).toEqual(["assistant"]);
    expect((await run({ url: "/api/v1/invoices", auth: `Bearer ${TOKEN}`, method: "GET" })).settings[1]).toEqual(["api_key"]);
  });
});
