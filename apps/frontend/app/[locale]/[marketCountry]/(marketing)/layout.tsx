import { setRequestLocale } from 'next-intl/server';
import { Clarity } from '@/components/clarity';
import { CookieConsent } from '@/components/cookie-consent';
import { GoogleAnalytics } from '@/components/google-analytics';
import { MarketingCountryProvider } from '@/components/marketing-country';
import { MarketingFooter } from '@/components/marketing-footer';
import { MarketingNavbar } from '@/components/marketing-navbar';
import { MarketingTabBar } from '@/components/marketing-tab-bar';
import { SiteBanner } from '@/components/site-banner';
import { AttributionCookie } from '@/components/signup-attribution';
import { Umami } from '@/components/umami';
import { intlLocale } from '@/i18n/locales';
import { countryResourcesFor } from '@/lib/country-links';
import { sortByName } from '@/lib/marketing-country';
import { isHomeMarket } from '@/lib/resource-scope';
import { pricingCountries } from '@/lib/pricing-caps';

/**
 * Shared chrome for every public, indexable page (home, pricing, about,
 * legal, invoicing): header, footer and the phone tab bar, so no public
 * page ships without navigation or internal links.
 *
 * Every layout and page here calls `setRequestLocale`, which lets Next
 * render them statically (ISR). Without it next-intl reads the locale from
 * the request headers and every visit renders on the server again.
 *
 * `marketCountry` is the visitor's country, chosen by the middleware
 * (lib/market-variant.ts). It goes to the client provider and nowhere else:
 * the pages' metadata and structured data never read it, so they are the
 * same in every country variant of a URL.
 */
export default async function MarketingLayout({
  children,
  params
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string; marketCountry: string }>;
}) {
  const { locale, marketCountry } = await params;
  setRequestLocale(locale);
  const { countries } = pricingCountries(locale);
  const display = new Intl.DisplayNames([intlLocale(locale)], { type: 'region' });
  const names = Object.fromEntries(countries.map((c) => [c, display.of(c) ?? c]));
  // The pages about a visitor's own country, so the hubs, menus and section tabs list them in the first HTML.
  const resources = isHomeMarket(marketCountry) ? null : await countryResourcesFor(marketCountry, locale);
  // The country context wraps everything, so the header picker and the page copy switch together.
  return (
    <MarketingCountryProvider initialCountry={marketCountry} initialCountries={sortByName(countries, names, locale)} names={names} resources={resources}>
      <div className="flex min-h-screen flex-col">
        <MarketingNavbar />
        {/* Empty until the browser has fetched an active banner, so the static HTML never carries one. */}
        <div className="container empty:hidden">
          <SiteBanner className="mt-3" />
        </div>
        <main className="flex-1">{children}</main>
        <div className="pb-tabbar">
          <MarketingFooter />
        </div>
        <MarketingTabBar />
        {/* Consent + analytics (Clarity, Google Analytics) live on the public
            pages only – never in the dashboard, where Clarity would record
            invoice contents. */}
        <CookieConsent />
        <Clarity />
        <GoogleAnalytics />
        <Umami />
        <AttributionCookie />
      </div>
    </MarketingCountryProvider>
  );
}
