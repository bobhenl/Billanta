import { hasLocale } from 'next-intl';
import { notFound } from 'next/navigation';
import { routing } from '@/i18n/routing';
import { pricingCountries } from '@/lib/pricing-caps';

/**
 * The country variant of the public pages (lib/market-variant.ts). The
 * middleware rewrites `/en/pricing` to `/en/US/pricing`; nobody links to the
 * internal path, and a request for it is rewritten once more and 404s.
 *
 * Only the locale's default country is prerendered at build time. The other
 * countries render on their first visit and stay in the ISR cache, so the
 * build does not grow with the number of open countries.
 */
export function generateStaticParams({ params }: { params: { locale: string } }) {
  return [{ marketCountry: pricingCountries(params.locale).defaultCountry }];
}

export default async function MarketCountryLayout({
  children,
  params
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string; marketCountry: string }>;
}) {
  const { locale, marketCountry } = await params;
  // A path the middleware did not rewrite (an unknown section such as /en/foo) lands here with
  // the section as the "country"; so does a country that has closed since the page was cached.
  if (!hasLocale(routing.locales, locale) || !pricingCountries(locale).countries.includes(marketCountry)) notFound();
  return children;
}
