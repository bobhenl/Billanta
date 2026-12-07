import { NextResponse, type NextRequest } from 'next/server';
import { hasLocale } from 'next-intl';
import { routing } from '@/i18n/routing';
import { regionHeaders } from '@/lib/consent-region';
import { resolveMarketingCountry } from '@/lib/marketing-country';
import { pricingCountries } from '@/lib/pricing-caps';

// The open countries are an env value read at run time and the CDN header differs per visitor.
export const dynamic = 'force-dynamic';

/**
 * For the header's country picker (components/marketing-country.tsx): the
 * countries this deployment serves, the one the locale opens with, and a
 * guess from the CDN's country header. The marketing pages are static and
 * render the locale's default; the browser asks this once and switches the
 * view. The guess is only ever a starting point for display (never checkout,
 * which follows the registered country), is not stored, and is returned only
 * when it is a country we serve.
 */
export function GET(request: NextRequest) {
  const param = request.nextUrl.searchParams.get('locale') ?? '';
  const locale = hasLocale(routing.locales, param) ? param : routing.defaultLocale;
  const { countries, defaultCountry } = pricingCountries(locale);
  const fromHeader = resolveMarketingCountry({
    header: regionHeaders(request.headers).country,
    localeDefault: defaultCountry,
    supported: countries
  });
  return NextResponse.json(
    { countries, localeDefault: defaultCountry, guess: fromHeader.source === 'header' ? fromHeader.country : null },
    // Per visitor: never in a shared cache, never in an index.
    { headers: { 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex' } }
  );
}
