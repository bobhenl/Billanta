import { NextResponse } from 'next/server';

const BACKEND_URL = (process.env.BACKEND_URL ?? 'http://localhost:3000').replace(/\/$/, '');

/**
 * The site-wide banner for the browser. Read client-side so the static
 * marketing pages keep their own cache; the backend answer is shared for a
 * minute, so a new banner shows up within about that. Fails soft to "none".
 */
export async function GET() {
  try {
    const res = await fetch(`${BACKEND_URL}/api/v1/public/site-banner`, { next: { revalidate: 60 }, signal: AbortSignal.timeout(3000) });
    if (!res.ok) return NextResponse.json({ banner: null });
    return NextResponse.json(await res.json(), { headers: { 'cache-control': 'public, max-age=60' } });
  } catch {
    return NextResponse.json({ banner: null });
  }
}
