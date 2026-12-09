import { SITE_URL } from '@/lib/site';

/**
 * OAuth metadata for the MCP endpoint (MCP authorization spec 2025-06-18):
 * RFC 9728 protected-resource metadata and RFC 8414 authorization-server
 * metadata. Served from /.well-known by this app because Caddy sends
 * everything outside /api/v1 here; the backend points its 401 challenge at
 * the same URLs (apps/backend/src/mcp/mcp-auth.ts). The consent screen is
 * ours (/oauth/authorize), the token, registration and revocation endpoints
 * are the backend's.
 */
export function protectedResourceMetadata(origin: string = SITE_URL) {
  return {
    resource: `${origin}/api/v1/mcp`,
    authorization_servers: [origin],
    scopes_supported: ['read', 'write'],
    bearer_methods_supported: ['header'],
    resource_name: 'Billanta MCP',
    resource_documentation: `${origin}/developers`
  };
}

export function authorizationServerMetadata(origin: string = SITE_URL) {
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/api/v1/oauth/token`,
    registration_endpoint: `${origin}/api/v1/oauth/register`,
    revocation_endpoint: `${origin}/api/v1/oauth/revoke`,
    scopes_supported: ['read', 'write'],
    response_types_supported: ['code'],
    response_modes_supported: ['query'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    // Public clients (PKCE) and confidential ones registered by staff.
    token_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
    revocation_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
    // S256 only: "plain" would hand the verifier to anyone who sees the authorization URL.
    code_challenge_methods_supported: ['S256'],
    service_documentation: `${origin}/developers`
  };
}

/** Metadata is public and the same for everyone; clients fetch it cross-origin from browsers too. */
export const METADATA_HEADERS = {
  'Cache-Control': 'public, max-age=3600',
  'Access-Control-Allow-Origin': '*'
};
