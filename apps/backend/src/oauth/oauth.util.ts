import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { ISSUE_ORDERS_SCOPE } from "../api-keys/api-key.util";

/**
 * Billanta for platforms: OAuth 2.0 authorization code + PKCE (RFC 6749,
 * RFC 7636, the OAuth 2.1 profile). Every secret here is random and
 * machine-made, so it is stored as SHA-256 like API keys (see the note on
 * `hashApiKey`), and each kind has its own prefix so a leaked string says
 * what it is and the auth path can tell it from a JWT by shape.
 */
export const OAUTH_PREFIX = {
  clientId: "bcl_",
  clientSecret: "bcs_",
  code: "bac_",
  accessToken: "bat_",
  refreshToken: "brt_",
} as const;

/** Short: a leaked access token is useful for an hour at most. */
export const ACCESS_TOKEN_TTL_SECONDS = 60 * 60;
/** Each refresh rotates the pair and starts these 90 days again, so an app in use stays connected. */
export const REFRESH_TOKEN_TTL_SECONDS = 90 * 24 * 60 * 60;
/** The platform's server exchanges the code right after the redirect. */
export const AUTHORIZATION_CODE_TTL_SECONDS = 5 * 60;

/**
 * What a platform may ask for. They are the API key scopes, so a token
 * behaves exactly like an `sk_live_` key with the same scopes; the extra
 * `invoices:issue_orders` also needs the company's own switch in Settings.
 */
export const OAUTH_SCOPES = ["read", "write", ISSUE_ORDERS_SCOPE] as const;
export type OAuthScope = (typeof OAUTH_SCOPES)[number];

export function randomToken(prefix: string, bytes = 32): string {
  return `${prefix}${randomBytes(bytes).toString("base64url")}`;
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

/** Constant-time comparison of two hex digests (or any equal-length strings). */
export function sameSecret(a: string, b: string): boolean {
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b, "utf8");
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * Parses the space-separated `scope` parameter. Unknown scopes make the
 * whole request invalid rather than being dropped, so a platform never
 * believes it got something it didn't. Issuing needs write (it is a POST),
 * so asking for it brings write along; read is implied by either. Nothing
 * asked = what the app may have, minus issuing, which must be asked for.
 */
export function parseScopes(raw: string | undefined | null, allowed: readonly string[]): OAuthScope[] | null {
  const asked = (raw ?? "").split(/[\s+]+/).filter(Boolean);
  if (asked.some((s) => !(OAUTH_SCOPES as readonly string[]).includes(s))) return null;
  let scopes = new Set<string>(asked.length ? asked : allowed.filter((s) => s !== ISSUE_ORDERS_SCOPE));
  if (scopes.has(ISSUE_ORDERS_SCOPE)) scopes.add("write");
  if (scopes.has("write")) scopes.add("read");
  if (scopes.size === 0) return null;
  if ([...scopes].some((s) => !allowed.includes(s))) return null;
  scopes = new Set(OAUTH_SCOPES.filter((s) => scopes.has(s)));
  return [...scopes] as OAuthScope[];
}

/** RFC 7636 §4.2, S256 only: `plain` would let an intercepted code be redeemed. */
const CHALLENGE_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const VERIFIER_PATTERN = /^[A-Za-z0-9._~-]{43,128}$/;

export function validCodeChallenge(challenge: string | undefined, method: string | undefined): boolean {
  return method === "S256" && !!challenge && CHALLENGE_PATTERN.test(challenge);
}

export function pkceMatches(verifier: string | undefined, challenge: string): boolean {
  if (!verifier || !VERIFIER_PATTERN.test(verifier)) return false;
  const computed = createHash("sha256").update(verifier, "ascii").digest("base64url");
  return sameSecret(computed, challenge);
}

/**
 * A redirect URI an app may register: https, or plain http on the loopback
 * address for local development (RFC 8252 §7.3). No fragment, no userinfo.
 * At authorize time the match is exact, character for character.
 */
export function validRedirectUri(raw: string): boolean {
  if (raw.length > 500) return false;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.hash || url.username || url.password) return false;
  if (url.protocol === "https:") return true;
  return url.protocol === "http:" && (url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]");
}

/**
 * Schemes a browser must never be sent to, whatever an app registered:
 * they run code or read local data instead of opening an app.
 */
const FORBIDDEN_SCHEMES = new Set(["javascript:", "data:", "vbscript:", "file:", "blob:", "about:", "filesystem:", "ws:", "wss:", "ftp:", "http:"]);

/**
 * A redirect URI an AI assistant may register for itself (RFC 7591): what
 * `validRedirectUri` allows, plus a desktop app's own scheme such as
 * `cursor://...` (RFC 8252 §7.1). Plain http stays loopback-only.
 */
export function validDynamicRedirectUri(raw: string): boolean {
  if (validRedirectUri(raw)) return true;
  if (raw.length > 500) return false;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.hash || url.username || url.password) return false;
  return /^[a-z][a-z0-9+.-]*:$/.test(url.protocol) && !FORBIDDEN_SCHEMES.has(url.protocol);
}

export type DynamicRegistration = {
  name: string;
  homepageUrl: string | null;
  redirectUris: string[];
  confidential: boolean;
  authMethod: "none" | "client_secret_post" | "client_secret_basic";
};

/**
 * Checks an RFC 7591 registration request. Only what this server does is
 * accepted: the code flow with refresh tokens, and read/write at most.
 * Returns the RFC 7591 §3.2.2 error otherwise.
 */
export function parseRegistration(body: unknown): DynamicRegistration | { error: string; error_description: string } {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const bad = (error: string, error_description: string) => ({ error, error_description });
  const uris = b.redirect_uris;
  if (!Array.isArray(uris) || uris.length === 0 || uris.length > 10) return bad("invalid_redirect_uri", "redirect_uris: 1 to 10 are required");
  if (!uris.every((u) => typeof u === "string" && validDynamicRedirectUri(u))) {
    return bad("invalid_redirect_uri", "Each redirect URI must be https, http on the loopback address, or an app's own scheme");
  }
  const method = b.token_endpoint_auth_method ?? "none";
  if (method !== "none" && method !== "client_secret_post" && method !== "client_secret_basic") {
    return bad("invalid_client_metadata", "token_endpoint_auth_method must be none, client_secret_post or client_secret_basic");
  }
  const grantTypes = b.grant_types ?? ["authorization_code"];
  if (!Array.isArray(grantTypes) || !grantTypes.every((g) => g === "authorization_code" || g === "refresh_token")) {
    return bad("invalid_client_metadata", "Only authorization_code and refresh_token are supported");
  }
  const responseTypes = b.response_types ?? ["code"];
  if (!Array.isArray(responseTypes) || !responseTypes.every((r) => r === "code")) {
    return bad("invalid_client_metadata", "Only response_type code is supported");
  }
  if (b.scope !== undefined && (typeof b.scope !== "string" || !parseScopes(b.scope, ["read", "write"]))) {
    return bad("invalid_client_metadata", "scope may be read and write");
  }
  const rawName = typeof b.client_name === "string" ? b.client_name.replace(/[\u0000-\u001f\u007f]/g, "").trim() : "";
  const homepage = typeof b.client_uri === "string" && b.client_uri.length <= 500 && /^https:\/\//.test(b.client_uri) ? b.client_uri : null;
  return {
    name: (rawName || "MCP client").slice(0, 100),
    homepageUrl: homepage,
    redirectUris: [...new Set(uris as string[])],
    confidential: method !== "none",
    authMethod: method,
  };
}

/** Where the browser goes back to, with the result as query parameters. */
export function redirectWith(redirectUri: string, params: Record<string, string | undefined>): string {
  const url = new URL(redirectUri);
  for (const [key, value] of Object.entries(params)) if (value !== undefined) url.searchParams.set(key, value);
  return url.toString();
}

/**
 * `Authorization: Basic base64(client_id:client_secret)` (RFC 6749 §2.3.1,
 * both parts form-urlencoded) or the same two fields in the body.
 */
export function clientCredentials(
  authorization: string | undefined,
  body: { client_id?: unknown; client_secret?: unknown },
): { clientId: string | null; clientSecret: string | null } {
  if (authorization?.startsWith("Basic ")) {
    const decoded = Buffer.from(authorization.slice(6).trim(), "base64").toString("utf8");
    const colon = decoded.indexOf(":");
    if (colon > 0) {
      const decode = (s: string) => {
        try {
          return decodeURIComponent(s.replace(/\+/g, " "));
        } catch {
          return s;
        }
      };
      return { clientId: decode(decoded.slice(0, colon)), clientSecret: decode(decoded.slice(colon + 1)) };
    }
  }
  return {
    clientId: typeof body.client_id === "string" ? body.client_id : null,
    clientSecret: typeof body.client_secret === "string" ? body.client_secret : null,
  };
}
