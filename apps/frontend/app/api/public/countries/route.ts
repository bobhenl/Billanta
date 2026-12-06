import { NextResponse } from 'next/server';
import { openCountries, openPackCountries } from '@/lib/open-countries';

// The switch is an env value read at runtime, and the marketing pages that ask are static.
export const dynamic = 'force-dynamic';

/** The open pack countries for the public samples and the guest invoice; `soon` only for a "coming soon" hint. */
export function GET() {
  return NextResponse.json(
    { open: openPackCountries(), soon: openCountries().filter((c) => !c.active).map((c) => c.code) },
    { headers: { 'cache-control': 'public, max-age=300' } }
  );
}
