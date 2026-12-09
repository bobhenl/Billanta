import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { BadRequestException, ForbiddenException } from "@nestjs/common";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiKeysService } from "../api-keys/api-keys.service";
import { mcpChallenge, mcpResourceUrl, resourceAllowed } from "../mcp/mcp-auth";
import { OAuthError, OAuthService } from "./oauth.service";
import { parseRegistration, sha256Hex, validDynamicRedirectUri } from "./oauth.util";

const CALLBACK = "https://claude.ai/api/mcp/auth_callback";
const VERIFIER = "v".repeat(43) + "-verifier";
const CHALLENGE = createHash("sha256").update(VERIFIER, "ascii").digest("base64url");

/** A Drizzle chain that records every call and resolves to `result` however it ends. */
function chain(log: unknown[][], name: string, result: unknown) {
  const proxy: unknown = new Proxy(
    {},
    {
      get(_t, prop) {
        if (prop === "then") return (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve(result).then(ok, bad);
        return (...args: unknown[]) => {
          log.push([name, String(prop), ...args]);
          return proxy;
        };
      },
    },
  );
  return proxy;
}

/** A tenant transaction whose selects answer from `selects` in order. */
function fakeDb(selects: unknown[][]) {
  const log: unknown[][] = [];
  const db = {
    select: vi.fn(() => chain(log, "select", selects.shift() ?? [])),
    update: vi.fn(() => chain(log, "update", [])),
    insert: vi.fn(() => chain(log, "insert", [{ id: "grant-1", createdAt: new Date() }])),
  };
  return { db, log };
}

const client = {
  id: "client-row",
  clientId: "bcl_assistant",
  name: "Claude",
  redirectUris: [CALLBACK],
  allowedScopes: ["read", "write"],
  confidential: false,
  secretHash: null,
  disabledAt: null,
  dynamic: true,
};

function service(selects: unknown[][] = []) {
  const { db, log } = fakeDb(selects);
  const execute = vi.fn(async () => [{ tenant_id: "tenant-a" }]);
  const svc = new OAuthService({ db: { ...db, execute } } as never);
  // The token endpoint's tenant transaction, without a database.
  vi.spyOn(svc as unknown as { inTenant: (t: string, fn: (d: unknown) => unknown) => unknown }, "inTenant").mockImplementation((_t, fn) => fn(db) as never);
  return { svc, db, log };
}

afterEach(() => vi.restoreAllMocks());

describe("dynamic client registration (RFC 7591)", () => {
  it("accepts https, loopback and an app's own scheme", () => {
    for (const uri of [CALLBACK, "http://127.0.0.1:33418/callback", "http://localhost:6274/oauth/callback", "cursor://anysphere.cursor-retrieval/oauth/callback"]) {
      expect(validDynamicRedirectUri(uri)).toBe(true);
    }
  });

  it("refuses script, data and plain-http redirects", () => {
    for (const uri of ["javascript:alert(1)", "data:text/html,x", "vbscript:x", "file:///etc/passwd", "http://evil.example/cb", "https://u:p@claude.ai/cb", "https://claude.ai/cb#x"]) {
      expect(validDynamicRedirectUri(uri)).toBe(false);
    }
  });

  it("registers a public client by default, with read and write at most", () => {
    const reg = parseRegistration({ client_name: "Claude", redirect_uris: [CALLBACK] });
    expect(reg).toMatchObject({ name: "Claude", redirectUris: [CALLBACK], confidential: false, authMethod: "none" });
  });

  it("answers bad metadata with the RFC 7591 error codes", () => {
    expect(parseRegistration({})).toMatchObject({ error: "invalid_redirect_uri" });
    expect(parseRegistration({ redirect_uris: ["javascript:alert(1)"] })).toMatchObject({ error: "invalid_redirect_uri" });
    expect(parseRegistration({ redirect_uris: [CALLBACK], grant_types: ["client_credentials"] })).toMatchObject({ error: "invalid_client_metadata" });
    expect(parseRegistration({ redirect_uris: [CALLBACK], response_types: ["token"] })).toMatchObject({ error: "invalid_client_metadata" });
    expect(parseRegistration({ redirect_uris: [CALLBACK], scope: "read write issue" })).toMatchObject({ error: "invalid_client_metadata" });
  });

  it("stores the new app as an assistant (MCP-only tokens) with read and write", async () => {
    const { svc, log } = service();
    const out = await svc.registerDynamicClient({ name: "Claude", homepageUrl: null, redirectUris: [CALLBACK], confidential: false, authMethod: "none" });
    const values = log.find((c) => c[0] === "insert" && c[1] === "values")?.[2] as Record<string, unknown>;
    expect(values).toMatchObject({ dynamic: true, allowedScopes: ["read", "write"], secretHash: null });
    expect(out).toMatchObject({ client_id: expect.stringMatching(/^bcl_/), scope: "read write", token_endpoint_auth_method: "none" });
    expect(out).not.toHaveProperty("client_secret");
  });
});

describe("MCP resource and challenge", () => {
  it("accepts only the MCP endpoint as the token's audience", () => {
    expect(resourceAllowed(undefined)).toBe(true);
    expect(resourceAllowed(mcpResourceUrl())).toBe(true);
    expect(resourceAllowed(`${mcpResourceUrl()}/`)).toBe(true);
    expect(resourceAllowed("https://evil.example/api/v1/mcp")).toBe(false);
    expect(resourceAllowed(`${mcpResourceUrl()}x`)).toBe(false);
  });

  it("points the 401 at the protected-resource metadata", () => {
    expect(mcpChallenge()).toMatch(/^Bearer resource_metadata="[^"]+\/\.well-known\/oauth-protected-resource\/api\/v1\/mcp"$/);
    expect(mcpChallenge("invalid_token")).toContain(', error="invalid_token"');
  });
});

describe("consent (authorize)", () => {
  const owner = { id: "user-1", email: "", tenantId: "tenant-a", role: "owner" } as never;
  const dto = { client_id: client.clientId, redirect_uri: CALLBACK, scope: "read write", state: "s", code_challenge: CHALLENGE, code_challenge_method: "S256", decision: "allow" as const };
  const codeInserted = (log: unknown[][]) => log.some((c) => c[0] === "insert" && c[1] === "values" && (c[2] as { codeHash?: string }).codeHash);

  it("gives a code for S256 PKCE and stores only its hash", async () => {
    const { svc, db, log } = service([[client], []]);
    const { redirect } = await svc.authorize(db as never, owner, dto);
    const code = new URL(redirect).searchParams.get("code")!;
    expect(code).toMatch(/^bac_/);
    const stored = log.find((c) => c[0] === "insert" && (c[2] as { codeHash?: string })?.codeHash)?.[2] as { codeHash: string; codeChallenge: string };
    expect(stored.codeHash).toBe(sha256Hex(code));
    expect(stored.codeChallenge).toBe(CHALLENGE);
  });

  it.each([
    ["no PKCE", { code_challenge: undefined, code_challenge_method: undefined }],
    ["plain PKCE", { code_challenge_method: "plain" }],
  ])("refuses %s and issues no code", async (_name, patch) => {
    const { svc, db, log } = service([[client]]);
    const { redirect } = await svc.authorize(db as never, owner, { ...dto, ...patch });
    expect(new URL(redirect).searchParams.get("error")).toBe("invalid_request");
    expect(codeInserted(log)).toBe(false);
  });

  it("never redirects to an address the app did not register", async () => {
    const { svc, db } = service([[client]]);
    await expect(svc.authorize(db as never, owner, { ...dto, redirect_uri: `${CALLBACK}/x` })).rejects.toBeInstanceOf(BadRequestException);
  });

  it("refuses a token for another server", async () => {
    const { svc, db, log } = service([[client]]);
    const { redirect } = await svc.authorize(db as never, owner, { ...dto, resource: "https://evil.example/mcp" });
    expect(new URL(redirect).searchParams.get("error")).toBe("invalid_target");
    expect(codeInserted(log)).toBe(false);
  });

  it("lets only an owner or admin connect, never an API key", async () => {
    for (const user of [{ role: "accountant" }, { role: "service", apiKey: true }]) {
      const { svc, db } = service([[client]]);
      await expect(svc.authorize(db as never, { id: "u", email: "", tenantId: "tenant-a", ...user } as never, dto)).rejects.toBeInstanceOf(ForbiddenException);
    }
  });
});

describe("token endpoint", () => {
  const code = `bac_${"c".repeat(43)}`;
  const codeRow = (patch: Record<string, unknown> = {}) => ({
    code: { id: "code-1", usedAt: null, expiresAt: new Date(Date.now() + 60_000), redirectUri: CALLBACK, codeChallenge: CHALLENGE, scopes: ["read", "write"], ...patch },
    grant: { id: "grant-1", clientId: client.id, revokedAt: null },
  });
  const exchange = (row: unknown, body: Record<string, unknown>) => {
    const { svc, log } = service([[row]]);
    return { log, result: svc.token(client as never, { grant_type: "authorization_code", code, redirect_uri: CALLBACK, code_verifier: VERIFIER, ...body }) };
  };
  const issued = (log: unknown[][]) => log.filter((c) => c[0] === "insert" && Array.isArray(c[2]));

  it("swaps a code with the right verifier for hashed, short-lived tokens", async () => {
    const { result, log } = exchange(codeRow(), {});
    const tokens = await result;
    expect(tokens.access_token).toMatch(/^bat_/);
    expect(tokens.refresh_token).toMatch(/^brt_/);
    expect(tokens.expires_in).toBe(3600);
    const rows = issued(log)[0][2] as { tokenHash: string; kind: string }[];
    expect(rows.map((r) => r.tokenHash)).toEqual([sha256Hex(tokens.access_token), sha256Hex(tokens.refresh_token)]);
  });

  it.each([
    ["without a verifier", { code_verifier: undefined }],
    ["with a wrong verifier", { code_verifier: "w".repeat(43) }],
    ["with another redirect URI", { redirect_uri: "https://claude.ai/other" }],
    ["for another server", { resource: "https://evil.example/mcp" }],
  ])("refuses the code %s", async (_name, body) => {
    const { result, log } = exchange(codeRow(), body);
    await expect(result).rejects.toBeInstanceOf(OAuthError);
    expect(issued(log)).toHaveLength(0);
  });

  it("refuses an expired code", async () => {
    const { result, log } = exchange(codeRow({ expiresAt: new Date(Date.now() - 1) }), {});
    await expect(result).rejects.toBeInstanceOf(OAuthError);
    expect(issued(log)).toHaveLength(0);
  });

  it("rotates refresh tokens, and a reused one ends the whole connection", async () => {
    const raw = `brt_${"r".repeat(43)}`;
    const tokenRow = (patch: Record<string, unknown>) => ({
      token: { id: "t-1", grantId: "grant-1", kind: "refresh", rotatedAt: null, revokedAt: null, expiresAt: new Date(Date.now() + 60_000), scopes: ["read"], ...patch },
      grant: { id: "grant-1", clientId: client.id, revokedAt: null },
    });
    const fresh = service([[tokenRow({})]]);
    const pair = await fresh.svc.token(client as never, { grant_type: "refresh_token", refresh_token: raw });
    expect(pair.refresh_token).not.toBe(raw);
    expect(fresh.log.some((c) => c[0] === "update" && c[1] === "set" && (c[2] as { rotatedAt?: Date }).rotatedAt)).toBe(true);

    const reused = service([[tokenRow({ rotatedAt: new Date() })]]);
    await expect(reused.svc.token(client as never, { grant_type: "refresh_token", refresh_token: raw })).rejects.toBeInstanceOf(OAuthError);
    expect(reused.log.some((c) => c[0] === "update" && c[1] === "set" && (c[2] as { revokedAt?: Date }).revokedAt)).toBe(true);
    expect(issued(reused.log)).toHaveLength(0);
  });
});

describe("access token lookup", () => {
  const lookup = (row: Record<string, unknown> | undefined) => {
    const execute = vi.fn(async () => (row ? [row] : []));
    return new ApiKeysService({ db: { execute } } as never);
  };
  const row = { id: "t", tenant_id: "tenant-a", grant_id: "g", client_id: "c", scopes: ["read"], mcp_only: true };
  const TOKEN = `bat_${"a".repeat(43)}`;

  it("knows an assistant's token on the MCP endpoint only", async () => {
    expect(await lookup(row).validateKey(TOKEN, { mcp: true })).toMatchObject({ tenantId: "tenant-a", mcpOnly: true });
    expect(await lookup(row).validateKey(TOKEN, { mcp: false })).toBeNull();
    expect(await lookup(row).validateKey(TOKEN)).toBeNull();
    expect(await lookup({ ...row, mcp_only: false }).validateKey(TOKEN)).toMatchObject({ tenantId: "tenant-a" });
  });

  it("treats a token the database no longer finds (revoked, expired, disconnected) as unknown", async () => {
    expect(await lookup(undefined).validateKey(TOKEN, { mcp: true })).toBeNull();
  });

  // No database in unit tests: the SQL the lookup relies on is checked as text.
  const fn = (() => {
    const sqlText = readFileSync(join(__dirname, "../../drizzle/rls-policies.sql"), "utf8").replace(/\r\n/g, "\n");
    const start = sqlText.indexOf("CREATE FUNCTION find_active_oauth_access_token_by_hash");
    return sqlText.slice(start, sqlText.indexOf("$$;", start));
  })();

  it("finds only live tokens: not expired, revoked, disconnected or from a disabled app", () => {
    for (const cond of ["t.kind = 'access'", "t.revoked_at IS NULL", "t.expires_at > now()", "g.revoked_at IS NULL", "c.disabled_at IS NULL", "WHERE t.token_hash = p_token_hash"]) {
      expect(fn).toContain(cond);
    }
  });

  it("drops an assistant's token once the person who connected it is no longer owner or admin", () => {
    expect(fn).toMatch(/NOT c\.dynamic\s+OR EXISTS/);
    expect(fn).toContain("m.user_id = g.granted_by_user_id");
    expect(fn).toContain("m.tenant_id = t.tenant_id");
    expect(fn).toContain("m.role IN ('owner', 'admin')");
  });
});
