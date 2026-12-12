import { NextResponse } from 'next/server';
import { clientIp } from '@/lib/client-ip';

const BACKEND_URL = (process.env.BACKEND_URL ?? 'http://localhost:3000').replace(/\/$/, '');

/**
 * The guest invoice's PDF model, for the live preview the browser draws
 * itself. Same body as the PDF route; the backend stores nothing and limits
 * it per visitor IP (`x-guest-ip`), apart from the PDF downloads.
 */
export async function POST(request: Request) {
  const body = await request.text();
  if (body.length > 100_000) return NextResponse.json({ error: 'too_large' }, { status: 413 });
  const ip = clientIp(request);
  let upstream: Response;
  try {
    upstream = await fetch(`${BACKEND_URL}/api/v1/public/guest-invoice/model`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(ip ? { 'x-guest-ip': ip } : {}) },
      body,
      cache: 'no-store',
      signal: AbortSignal.timeout(15000)
    });
  } catch {
    return NextResponse.json({ error: 'unavailable' }, { status: 502 });
  }
  return new NextResponse(await upstream.text(), {
    status: upstream.status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }
  });
}
