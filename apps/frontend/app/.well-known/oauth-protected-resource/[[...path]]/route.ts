import { METADATA_HEADERS, protectedResourceMetadata } from '@/lib/mcp-oauth';

// RFC 9728: clients ask for /.well-known/oauth-protected-resource with the
// resource path appended (/api/v1/mcp, what the backend 401 points to) or
// without it. There is one protected resource; any other path is not ours.
export async function GET(_request: Request, { params }: { params: Promise<{ path?: string[] }> }) {
  const path = (await params).path?.join('/') ?? '';
  if (path !== '' && path !== 'api/v1/mcp') return new Response('Not found', { status: 404 });
  return Response.json(protectedResourceMetadata(), { headers: METADATA_HEADERS });
}
