import { NextResponse, type NextRequest } from 'next/server';
import { hasLocale } from 'next-intl';
import { routing } from '@/i18n/routing';
import { countryResourcesFor } from '@/lib/country-links';
import { cleanCountry } from '@/lib/marketing-country';

// The open countries are an env value read at run time; the resource hubs are static.
export const dynamic = 'force-dynamic';

/**
 * The public pages about one pack country (lib/country-links.ts), labelled
 * in `locale`, for components/country-resources.tsx once the visitor picks
 * another country in the browser (the first HTML already has them, from the
 * marketing layout). Empty for CZ, SK and any country this deployment does
 * not serve. Depends only on the query, so a shared cache may keep it.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const raw = params.get('locale') ?? '';
  const locale = hasLocale(routing.locales, raw) ? raw : routing.defaultLocale;
  return NextResponse.json(await countryResourcesFor(cleanCountry(params.get('country')), locale), {
    headers: { 'cache-control': 'public, max-age=600, s-maxage=3600' }
  });
}
