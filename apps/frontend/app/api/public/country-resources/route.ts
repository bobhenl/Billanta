import { NextResponse, type NextRequest } from 'next/server';
import { hasLocale } from 'next-intl';
import { routing } from '@/i18n/routing';
import { intlLocale } from '@/i18n/locales';
import { labelledCountryLinks } from '@/lib/country-links';
import { cleanCountry } from '@/lib/marketing-country';
import { isOpenPackCountry } from '@/lib/open-countries';
import { countryInText, countryName } from '@/lib/tool-countries';

// The open countries are an env value read at run time; the resource hubs are static.
export const dynamic = 'force-dynamic';

/**
 * The public pages about one pack country (lib/country-links.ts), labelled
 * in `locale`, for components/country-resources.tsx: the glossary, guides,
 * blog and calculator hubs and the Resources menu lead with these for a
 * visitor from outside Czechia and Slovakia. Empty for CZ, SK and any
 * country this deployment does not serve. Depends only on the query, so a
 * shared cache may keep it.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const raw = params.get('locale') ?? '';
  const locale = hasLocale(routing.locales, raw) ? raw : routing.defaultLocale;
  const code = cleanCountry(params.get('country'));
  const open = code != null && isOpenPackCountry(code);
  const name = open ? countryName(code, intlLocale(locale)) : null;
  return NextResponse.json(
    {
      country: open ? code : null,
      name,
      inText: open ? countryInText(code, locale, name!) : null,
      links: open ? await labelledCountryLinks(code, locale) : []
    },
    { headers: { 'cache-control': 'public, max-age=600, s-maxage=3600' } }
  );
}
