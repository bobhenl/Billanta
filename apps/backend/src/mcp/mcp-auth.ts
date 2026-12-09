import { siteUrl } from "../invoices/brand-credit";

/**
 * OAuth for the MCP endpoint (MCP authorization spec, 2025-06-18). The
 * metadata documents are served by the frontend (apps/frontend/app/.well-known),
 * because Caddy sends everything outside /api/v1 there; these are the URLs
 * both sides agree on.
 */
export function mcpResourceUrl(): string {
  return `${siteUrl()}/api/v1/mcp`;
}

export function mcpResourceMetadataUrl(): string {
  return `${siteUrl()}/.well-known/oauth-protected-resource/api/v1/mcp`;
}

/**
 * The `WWW-Authenticate` value of an MCP 401 (RFC 9728 section 5.1): it tells
 * a client such as Claude where to find the authorization server, which is
 * what starts the sign-in flow on its side.
 */
export function mcpChallenge(error?: "invalid_token"): string {
  const parts = [`resource_metadata="${mcpResourceMetadataUrl()}"`];
  if (error) parts.push(`error="${error}"`);
  return `Bearer ${parts.join(", ")}`;
}

/**
 * RFC 8707 `resource`: a client may name the server it wants a token for.
 * Only the MCP endpoint is a valid target; a trailing slash is tolerated
 * because clients differ there. Absent = fine (older clients don't send it).
 */
export function resourceAllowed(resource: string | undefined): boolean {
  if (resource === undefined || resource === "") return true;
  return resource.replace(/\/+$/, "") === mcpResourceUrl();
}
