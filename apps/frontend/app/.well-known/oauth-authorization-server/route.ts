import { authorizationServerMetadata, METADATA_HEADERS } from '@/lib/mcp-oauth';

/** RFC 8414 authorization-server metadata; the issuer is the site origin, so there is no path variant. */
export function GET() {
  return Response.json(authorizationServerMetadata(), { headers: METADATA_HEADERS });
}
