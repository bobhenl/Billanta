import { NextResponse } from 'next/server';

const BACKEND_URL = (process.env.BACKEND_URL ?? 'http://localhost:3000').replace(/\/$/, '');

/**
 * The PDF's fonts for pages that draw a PDF without a session (the /i/ page
 * of an encrypted document, the guest generator's preview): DejaVu in
 * `?family=serif|mono` (Sans without it), or with `?script=ja|th` that
 * script's font.
 */
export async function GET(request: Request, props: { params: Promise<{ weight: string }> }) {
  const { weight } = await props.params;
  if (weight !== 'regular' && weight !== 'bold') return NextResponse.json({ error: 'not_found' }, { status: 404 });
  const script = new URL(request.url).searchParams.get('script');
  if (script !== null && script !== 'ja' && script !== 'th') return NextResponse.json({ error: 'not_found' }, { status: 404 });
  const family = new URL(request.url).searchParams.get('family');
  if (family !== null && family !== 'serif' && family !== 'mono') return NextResponse.json({ error: 'not_found' }, { status: 404 });
  let upstream: Response;
  try {
    const query = script ? `?script=${script}` : family ? `?family=${family}` : '';
    upstream = await fetch(`${BACKEND_URL}/api/v1/public/invoices/pdf-fonts/${weight}${query}`, { signal: AbortSignal.timeout(15000) });
  } catch {
    return NextResponse.json({ error: 'unavailable' }, { status: 502 });
  }
  if (!upstream.ok) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  const type = upstream.headers.get('content-type');
  return new NextResponse(upstream.body, {
    status: 200,
    headers: {
      'content-type': type === 'font/otf' ? 'font/otf' : 'font/ttf',
      'cache-control': 'public, max-age=604800, immutable',
      'x-content-type-options': 'nosniff',
    },
  });
}
