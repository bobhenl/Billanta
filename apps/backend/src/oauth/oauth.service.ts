import { BadRequestException, ForbiddenException, HttpException, HttpStatus, Injectable, NotFoundException, Optional } from "@nestjs/common";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "../../drizzle/schema";
import { AuditService } from "../audit/audit.service";
import { DbService } from "../db/db.service";
import { drizzleTx } from "../db/drizzle-tx";
import type { AuthenticatedUser } from "../tenancy/tenant-context.middleware";
import type { AuthorizeDto, CreateOAuthClientDto, UpdateOAuthClientDto } from "./dto/oauth.dto";
import {
  ACCESS_TOKEN_TTL_SECONDS,
  AUTHORIZATION_CODE_TTL_SECONDS,
  OAUTH_PREFIX,
  REFRESH_TOKEN_TTL_SECONDS,
  parseScopes,
  pkceMatches,
  randomToken,
  redirectWith,
  sameSecret,
  sha256Hex,
  validCodeChallenge,
  type DynamicRegistration,
} from "./oauth.util";
import { resourceAllowed } from "../mcp/mcp-auth";

/** What the consent screen names as the place the browser returns to: a host, or an app's own scheme. */
function redirectTarget(redirectUri: string): string {
  try {
    const url = new URL(redirectUri);
    return url.host || url.protocol.replace(/:$/, "");
  } catch {
    return redirectUri;
  }
}

type Db = PostgresJsDatabase<typeof schema>;
type ClientRow = typeof schema.oauthClients.$inferSelect;

/** RFC 6749 §5.2 error body; `invalid_client` is a 401, the rest 400. */
export class OAuthError extends HttpException {
  constructor(error: string, description?: string) {
    super({ error, ...(description && { error_description: description }) }, error === "invalid_client" ? HttpStatus.UNAUTHORIZED : HttpStatus.BAD_REQUEST);
  }
}

export interface TokenResponse {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  refresh_token: string;
  scope: string;
}

/** The token endpoint's input, form or JSON. */
export interface TokenRequest {
  grant_type?: unknown;
  code?: unknown;
  redirect_uri?: unknown;
  code_verifier?: unknown;
  refresh_token?: unknown;
  scope?: unknown;
  resource?: unknown;
}

const str = (v: unknown) => (typeof v === "string" ? v : undefined);

/**
 * Billanta for platforms: the OAuth server. Apps (`oauth_clients`) are
 * global and kept by staff; everything a company grants (the grant, codes,
 * tokens) is tenant-scoped under RLS. The token endpoint has no session, so
 * it finds the company of a code or token through the narrow SECURITY
 * DEFINER lookups in rls-policies.sql and then works in that company's own
 * transaction, like the API key path.
 */
@Injectable()
export class OAuthService {
  constructor(
    private readonly dbService: DbService,
    @Optional() private readonly audit?: AuditService,
  ) {}

  // ------------------------------------------------------------ apps (staff, pool, global table)

  listClients() {
    return this.dbService.db
      .select({
        id: schema.oauthClients.id,
        clientId: schema.oauthClients.clientId,
        name: schema.oauthClients.name,
        homepageUrl: schema.oauthClients.homepageUrl,
        redirectUris: schema.oauthClients.redirectUris,
        confidential: schema.oauthClients.confidential,
        secretPrefix: schema.oauthClients.secretPrefix,
        allowedScopes: schema.oauthClients.allowedScopes,
        createdAt: schema.oauthClients.createdAt,
        disabledAt: schema.oauthClients.disabledAt,
      })
      .from(schema.oauthClients)
      .orderBy(desc(schema.oauthClients.createdAt));
  }

  /** The secret is in this response only; the table keeps its SHA-256. */
  async createClient(dto: CreateOAuthClientDto, createdByUserId: string | null) {
    const clientId = randomToken(OAUTH_PREFIX.clientId, 12);
    const secret = dto.confidential ? randomToken(OAUTH_PREFIX.clientSecret) : null;
    const [row] = await this.dbService.db
      .insert(schema.oauthClients)
      .values({
        clientId,
        name: dto.name,
        homepageUrl: dto.homepage_url ?? null,
        redirectUris: dto.redirect_uris,
        confidential: dto.confidential,
        secretHash: secret ? sha256Hex(secret) : null,
        secretPrefix: secret ? secret.slice(0, 10) : null,
        allowedScopes: dto.allowed_scopes,
        createdByUserId,
      })
      .returning({ id: schema.oauthClients.id, clientId: schema.oauthClients.clientId, name: schema.oauthClients.name });
    return { ...row, clientSecret: secret };
  }

  async updateClient(id: string, dto: UpdateOAuthClientDto) {
    const [row] = await this.dbService.db
      .update(schema.oauthClients)
      .set({
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.homepage_url !== undefined && { homepageUrl: dto.homepage_url }),
        ...(dto.redirect_uris !== undefined && { redirectUris: dto.redirect_uris }),
        ...(dto.allowed_scopes !== undefined && { allowedScopes: dto.allowed_scopes }),
        ...(dto.disabled !== undefined && { disabledAt: dto.disabled ? new Date() : null }),
        updatedAt: new Date(),
      })
      .where(eq(schema.oauthClients.id, id))
      .returning({ id: schema.oauthClients.id });
    if (!row) throw new NotFoundException("oauth_client_not_found");
    return row;
  }

  /** A new secret; the old one stops working at once. */
  async rotateSecret(id: string) {
    const [client] = await this.dbService.db.select().from(schema.oauthClients).where(eq(schema.oauthClients.id, id)).limit(1);
    if (!client) throw new NotFoundException("oauth_client_not_found");
    if (!client.confidential) throw new BadRequestException("public_client_has_no_secret");
    const secret = randomToken(OAUTH_PREFIX.clientSecret);
    await this.dbService.db
      .update(schema.oauthClients)
      .set({ secretHash: sha256Hex(secret), secretPrefix: secret.slice(0, 10), updatedAt: new Date() })
      .where(eq(schema.oauthClients.id, id));
    return { id, clientSecret: secret };
  }

  /**
   * RFC 7591 dynamic client registration, for AI assistants that connect to
   * the MCP endpoint (MCP authorization spec). Anyone may register, so what
   * they get is deliberately small: read/write at most, tokens that only work
   * on MCP (find_active_oauth_access_token_by_hash), and nothing until an
   * owner or admin says yes on the consent screen.
   */
  async registerDynamicClient(reg: DynamicRegistration) {
    const clientId = randomToken(OAUTH_PREFIX.clientId, 12);
    const secret = reg.confidential ? randomToken(OAUTH_PREFIX.clientSecret) : null;
    const [row] = await this.dbService.db
      .insert(schema.oauthClients)
      .values({
        clientId,
        name: reg.name,
        homepageUrl: reg.homepageUrl,
        redirectUris: reg.redirectUris,
        confidential: reg.confidential,
        secretHash: secret ? sha256Hex(secret) : null,
        secretPrefix: secret ? secret.slice(0, 10) : null,
        allowedScopes: ["read", "write"],
        dynamic: true,
        createdByUserId: null,
      })
      .returning({ createdAt: schema.oauthClients.createdAt });
    return {
      client_id: clientId,
      ...(secret ? { client_secret: secret, client_secret_expires_at: 0 } : {}),
      client_id_issued_at: Math.floor(row.createdAt.getTime() / 1000),
      client_name: reg.name,
      ...(reg.homepageUrl ? { client_uri: reg.homepageUrl } : {}),
      redirect_uris: reg.redirectUris,
      token_endpoint_auth_method: reg.authMethod,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      scope: "read write",
    };
  }

  private async clientByPublicId(db: Db, clientId: string): Promise<ClientRow | null> {
    const [client] = await db.select().from(schema.oauthClients).where(eq(schema.oauthClients.clientId, clientId)).limit(1);
    return client && !client.disabledAt ? client : null;
  }

  // ------------------------------------------------------------ consent screen (dashboard session)

  /** What the consent screen shows; refuses before showing anything a redirect could abuse. */
  async describeClient(clientId: string, redirectUri: string, scope: string | undefined) {
    const client = await this.clientByPublicId(this.dbService.db, clientId);
    if (!client) throw new NotFoundException("oauth_client_not_found");
    if (!client.redirectUris.includes(redirectUri)) throw new BadRequestException("invalid_redirect_uri");
    const scopes = parseScopes(scope, client.allowedScopes);
    return {
      name: client.name,
      homepageUrl: client.homepageUrl,
      scopes,
      scopeValid: scopes !== null,
      // A self-registered assistant: the name is whatever it chose, so the screen
      // also shows where the browser goes back to, which it can't fake.
      dynamic: client.dynamic,
      redirectTarget: redirectTarget(redirectUri),
    };
  }

  /**
   * Allow or Deny on the consent screen, as the chosen company. Only an
   * owner or admin can connect an app: the token acts as the whole company,
   * like an API key. Returns where to send the browser.
   */
  async authorize(db: Db, user: AuthenticatedUser, dto: AuthorizeDto): Promise<{ redirect: string }> {
    if (user.apiKey || (user.role !== "owner" && user.role !== "admin")) throw new ForbiddenException("owner_or_admin_required");
    const client = await this.clientByPublicId(db, dto.client_id);
    if (!client) throw new NotFoundException("oauth_client_not_found");
    // Never redirect to an address the app didn't register (RFC 6749 §4.1.2.1).
    if (!client.redirectUris.includes(dto.redirect_uri)) throw new BadRequestException("invalid_redirect_uri");
    const back = (params: Record<string, string>) => ({ redirect: redirectWith(dto.redirect_uri, { ...params, state: dto.state }) });

    if (dto.decision === "deny") return back({ error: "access_denied" });
    if (!resourceAllowed(dto.resource)) return back({ error: "invalid_target" });
    const scopes = parseScopes(dto.scope, client.allowedScopes);
    if (!scopes) return back({ error: "invalid_scope" });
    if (!validCodeChallenge(dto.code_challenge, dto.code_challenge_method)) {
      return back({ error: "invalid_request", error_description: "PKCE with code_challenge_method=S256 is required" });
    }

    const tenantId = user.tenantId;
    const [live] = await db
      .select()
      .from(schema.oauthGrants)
      .where(and(eq(schema.oauthGrants.clientId, client.id), isNull(schema.oauthGrants.revokedAt)))
      .limit(1);
    let grantId: string;
    if (live) {
      grantId = live.id;
      await db.update(schema.oauthGrants).set({ scopes, grantedByUserId: user.id, updatedAt: new Date() }).where(eq(schema.oauthGrants.id, live.id));
    } else {
      const [created] = await db
        .insert(schema.oauthGrants)
        .values({ tenantId, clientId: client.id, grantedByUserId: user.id, scopes })
        .returning({ id: schema.oauthGrants.id });
      grantId = created.id;
    }
    await this.audit?.record(db, tenantId, {
      entityType: "oauth_app",
      entityId: grantId,
      entityLabel: client.name,
      action: "oauth_granted",
      changes: [{ field: "scopes", from: live?.scopes.join(" ") ?? null, to: scopes.join(" ") }],
    });

    const code = randomToken(OAUTH_PREFIX.code);
    await db.insert(schema.oauthAuthorizationCodes).values({
      tenantId,
      grantId,
      codeHash: sha256Hex(code),
      redirectUri: dto.redirect_uri,
      scopes,
      codeChallenge: dto.code_challenge!,
      expiresAt: new Date(Date.now() + AUTHORIZATION_CODE_TTL_SECONDS * 1000),
    });
    return back({ code });
  }

  // ------------------------------------------------------------ token endpoint (no session)

  /** Client authentication: a confidential app must send its secret; a public one relies on PKCE. */
  async authenticateClient(clientId: string | null, clientSecret: string | null): Promise<ClientRow> {
    if (!clientId) throw new OAuthError("invalid_client");
    const client = await this.clientByPublicId(this.dbService.db, clientId);
    if (!client) throw new OAuthError("invalid_client");
    if (client.confidential) {
      if (!clientSecret || !client.secretHash || !sameSecret(sha256Hex(clientSecret), client.secretHash)) throw new OAuthError("invalid_client");
    }
    return client;
  }

  async token(client: ClientRow, body: TokenRequest): Promise<TokenResponse> {
    const grantType = str(body.grant_type);
    if (!resourceAllowed(str(body.resource))) throw new OAuthError("invalid_target");
    if (grantType === "authorization_code") return this.exchangeCode(client, body);
    if (grantType === "refresh_token") return this.refresh(client, body);
    throw new OAuthError("unsupported_grant_type");
  }

  private async exchangeCode(client: ClientRow, body: TokenRequest): Promise<TokenResponse> {
    const code = str(body.code);
    if (!code?.startsWith(OAUTH_PREFIX.code)) throw new OAuthError("invalid_grant");
    const codeHash = sha256Hex(code);
    const tenantId = await this.tenantOf(sql`SELECT find_oauth_code_tenant(${codeHash}) AS tenant_id`);
    if (!tenantId) throw new OAuthError("invalid_grant");

    // Errors come back as values: the revocation after a replayed code must commit.
    const outcome = await this.inTenant(tenantId, async (db) => {
      const [row] = await db
        .select({ code: schema.oauthAuthorizationCodes, grant: schema.oauthGrants })
        .from(schema.oauthAuthorizationCodes)
        .innerJoin(schema.oauthGrants, eq(schema.oauthGrants.id, schema.oauthAuthorizationCodes.grantId))
        .where(eq(schema.oauthAuthorizationCodes.codeHash, codeHash))
        .for("update")
        .limit(1);
      if (!row || row.grant.clientId !== client.id) return { error: "invalid_grant" } as const;
      if (row.code.usedAt) {
        // A code used twice was likely stolen (RFC 6749 §4.1.2): what it gave out is withdrawn.
        await this.revokeGrantTokens(db, row.grant.id);
        return { error: "invalid_grant" } as const;
      }
      await db.update(schema.oauthAuthorizationCodes).set({ usedAt: new Date() }).where(eq(schema.oauthAuthorizationCodes.id, row.code.id));
      if (row.code.expiresAt.getTime() <= Date.now() || row.grant.revokedAt) return { error: "invalid_grant" } as const;
      if (str(body.redirect_uri) !== row.code.redirectUri) return { error: "invalid_grant", description: "redirect_uri does not match" } as const;
      if (!pkceMatches(str(body.code_verifier), row.code.codeChallenge)) return { error: "invalid_grant", description: "code_verifier does not match" } as const;
      return { tokens: await this.issuePair(db, tenantId, row.grant.id, row.code.scopes) };
    });
    if ("error" in outcome) throw new OAuthError(outcome.error ?? "invalid_grant", "description" in outcome ? outcome.description : undefined);
    return outcome.tokens;
  }

  private async refresh(client: ClientRow, body: TokenRequest): Promise<TokenResponse> {
    const raw = str(body.refresh_token);
    if (!raw?.startsWith(OAUTH_PREFIX.refreshToken)) throw new OAuthError("invalid_grant");
    const tokenHash = sha256Hex(raw);
    const tenantId = await this.tenantOf(sql`SELECT find_oauth_token_tenant(${tokenHash}) AS tenant_id`);
    if (!tenantId) throw new OAuthError("invalid_grant");

    const outcome = await this.inTenant(tenantId, async (db) => {
      const [row] = await db
        .select({ token: schema.oauthTokens, grant: schema.oauthGrants })
        .from(schema.oauthTokens)
        .innerJoin(schema.oauthGrants, eq(schema.oauthGrants.id, schema.oauthTokens.grantId))
        .where(and(eq(schema.oauthTokens.tokenHash, tokenHash), eq(schema.oauthTokens.kind, "refresh")))
        .for("update")
        .limit(1);
      if (!row || row.grant.clientId !== client.id) return { error: "invalid_grant" } as const;
      if (row.token.rotatedAt) {
        // An old refresh token came back: either side may be a thief, so both lose access (RFC 9700 §4.14.2).
        await this.revokeGrantTokens(db, row.grant.id);
        return { error: "invalid_grant" } as const;
      }
      if (row.token.revokedAt || row.grant.revokedAt || row.token.expiresAt.getTime() <= Date.now()) return { error: "invalid_grant" } as const;
      // A narrower scope may be asked for; never a wider one.
      let scopes = row.token.scopes;
      const asked = str(body.scope);
      if (asked) {
        const narrowed = parseScopes(asked, row.token.scopes);
        if (!narrowed) return { error: "invalid_scope" } as const;
        scopes = narrowed;
      }
      await db.update(schema.oauthTokens).set({ rotatedAt: new Date() }).where(eq(schema.oauthTokens.id, row.token.id));
      return { tokens: await this.issuePair(db, tenantId, row.grant.id, scopes) };
    });
    if ("error" in outcome) throw new OAuthError(outcome.error ?? "invalid_grant");
    return outcome.tokens;
  }

  /** RFC 7009. Always 200, also for unknown tokens, so it can't be used to probe them. */
  async revokeToken(client: ClientRow, rawToken: string | undefined): Promise<void> {
    if (!rawToken || !(rawToken.startsWith(OAUTH_PREFIX.accessToken) || rawToken.startsWith(OAUTH_PREFIX.refreshToken))) return;
    const tokenHash = sha256Hex(rawToken);
    const tenantId = await this.tenantOf(sql`SELECT find_oauth_token_tenant(${tokenHash}) AS tenant_id`);
    if (!tenantId) return;
    await this.inTenant(tenantId, async (db) => {
      const [row] = await db
        .select({ token: schema.oauthTokens, clientId: schema.oauthGrants.clientId })
        .from(schema.oauthTokens)
        .innerJoin(schema.oauthGrants, eq(schema.oauthGrants.id, schema.oauthTokens.grantId))
        .where(eq(schema.oauthTokens.tokenHash, tokenHash))
        .limit(1);
      if (!row || row.clientId !== client.id) return;
      // A refresh token stands for the whole session of the app, so its access tokens go with it.
      if (row.token.kind === "refresh") await this.revokeGrantTokens(db, row.token.grantId);
      else await db.update(schema.oauthTokens).set({ revokedAt: new Date() }).where(eq(schema.oauthTokens.id, row.token.id));
    });
  }

  private async issuePair(db: Db, tenantId: string, grantId: string, scopes: string[]): Promise<TokenResponse> {
    const access = randomToken(OAUTH_PREFIX.accessToken);
    const refresh = randomToken(OAUTH_PREFIX.refreshToken);
    const now = Date.now();
    await db.insert(schema.oauthTokens).values([
      { tenantId, grantId, kind: "access", tokenHash: sha256Hex(access), scopes, expiresAt: new Date(now + ACCESS_TOKEN_TTL_SECONDS * 1000) },
      { tenantId, grantId, kind: "refresh", tokenHash: sha256Hex(refresh), scopes, expiresAt: new Date(now + REFRESH_TOKEN_TTL_SECONDS * 1000) },
    ]);
    await db.update(schema.oauthGrants).set({ lastUsedAt: new Date(now) }).where(eq(schema.oauthGrants.id, grantId));
    return { access_token: access, token_type: "Bearer", expires_in: ACCESS_TOKEN_TTL_SECONDS, refresh_token: refresh, scope: scopes.join(" ") };
  }

  private async revokeGrantTokens(db: Db, grantId: string) {
    await db
      .update(schema.oauthTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(schema.oauthTokens.grantId, grantId), isNull(schema.oauthTokens.revokedAt)));
  }

  private async tenantOf(query: ReturnType<typeof sql>): Promise<string | null> {
    const rows = await this.dbService.db.execute<{ tenant_id: string | null }>(query);
    return rows[0]?.tenant_id ?? null;
  }

  private inTenant<T>(tenantId: string, fn: (db: Db) => Promise<T>): Promise<T> {
    return this.dbService.sql.begin(async (tx) => {
      await tx`SELECT set_config('app.current_tenant_id', ${tenantId}, true), set_config('app.current_actor', 'api_key', true)`;
      return fn(drizzleTx(tx, schema));
    }) as Promise<T>;
  }

  // ------------------------------------------------------------ Settings → Connected apps (dashboard session)

  /** Live connections of the company, with the app's name. */
  listConnections(db: Db) {
    return db
      .select({
        id: schema.oauthGrants.id,
        appName: schema.oauthClients.name,
        homepageUrl: schema.oauthClients.homepageUrl,
        scopes: schema.oauthGrants.scopes,
        createdAt: schema.oauthGrants.createdAt,
        updatedAt: schema.oauthGrants.updatedAt,
        lastUsedAt: schema.oauthGrants.lastUsedAt,
        appDisabled: sql<boolean>`${schema.oauthClients.disabledAt} IS NOT NULL`,
        // AI assistants are listed in Settings → Integrations → AI assistant, the rest under Apps.
        assistant: schema.oauthClients.dynamic,
        grantedByUserId: schema.oauthGrants.grantedByUserId,
      })
      .from(schema.oauthGrants)
      .innerJoin(schema.oauthClients, eq(schema.oauthClients.id, schema.oauthGrants.clientId))
      .where(isNull(schema.oauthGrants.revokedAt))
      .orderBy(desc(schema.oauthGrants.createdAt));
  }

  /** Disconnect: the grant and every token it gave out stop at once. */
  async revokeConnection(db: Db, user: AuthenticatedUser, grantId: string) {
    if (user.apiKey || (user.role !== "owner" && user.role !== "admin")) throw new ForbiddenException("owner_or_admin_required");
    const [grant] = await db
      .update(schema.oauthGrants)
      .set({ revokedAt: new Date(), revokedByUserId: user.id, updatedAt: new Date() })
      .where(and(eq(schema.oauthGrants.id, grantId), isNull(schema.oauthGrants.revokedAt)))
      .returning({ id: schema.oauthGrants.id, clientId: schema.oauthGrants.clientId });
    if (!grant) throw new NotFoundException("connection_not_found");
    await this.revokeGrantTokens(db, grant.id);
    await db
      .update(schema.oauthAuthorizationCodes)
      .set({ usedAt: new Date() })
      .where(and(eq(schema.oauthAuthorizationCodes.grantId, grant.id), isNull(schema.oauthAuthorizationCodes.usedAt)));
    const [client] = await db.select({ name: schema.oauthClients.name }).from(schema.oauthClients).where(eq(schema.oauthClients.id, grant.clientId)).limit(1);
    await this.audit?.record(db, user.tenantId, { entityType: "oauth_app", entityId: grant.id, entityLabel: client?.name ?? null, action: "oauth_revoked" });
    return { id: grant.id, revoked: true };
  }
}
