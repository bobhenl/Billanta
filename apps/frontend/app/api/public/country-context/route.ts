import { NextResponse, type NextRequest } from 'next/server';
import { hasLocale } from 'next-intl';
import { routing } from '@/i18n/routing';
import { regionHeaders } from '@/lib/consent-region';
import { fitsLocale } from '@/lib/market-variant';
import { cleanCountry, resolveMarketingCountry } from '@/lib/marketing-country';
import { pricingCountries } from '@/lib/pricing-caps';

// The open countries are an env value read at run time and the CDN header differs per visitor.
export const dynamic = 'force-dynamic';

/**
 * For the header's country picker (components/marketing-country.tsx): the
 * countries this deployment serves, the one the locale opens with, and a
 * guess from the CDN's country header. The page already arrives in the
 * visitor's country (middleware.ts, lib/market-variant.ts), so the browser
 * only refreshes the list here: a page cached before a country opened would
 * otherwise miss it. The guess follows the middleware's language rule
 * (fitsLocale), is only ever a starting point for display (never checkout,
 * which follows the registered country), is not stored, and is returned only
 * when it is a country we serve.
 */
export function GET(request: NextRequest) {
  const param = request.nextUrl.searchParams.get('locale') ?? '';
  const locale = hasLocale(routing.locales, param) ? param : routing.defaultLocale;
  const { countries, defaultCountry } = pricingCountries(locale);
  const header = cleanCountry(regionHeaders(request.headers).country);
  const fromHeader = resolveMarketingCountry({
    header: header && fitsLocale(locale, header) ? header : null,
    localeDefault: defaultCountry,
    supported: countries
  });
  return NextResponse.json(
    { countries, localeDefault: defaultCountry, guess: fromHeader.source === 'header' ? fromHeader.country : null },
    // Per visitor: never in a shared cache, never in an index.
    { headers: { 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex' } }
  );
}
