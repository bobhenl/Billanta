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

/**
 * Shared chrome for every public, indexable page (home, pricing, about,
 * legal, invoicing): header, footer and the phone tab bar, so no public
 * page ships without navigation or internal links.
 *
 * Every layout and page here calls `setRequestLocale`, which lets Next
 * render them statically (ISR). Without it next-intl reads the locale from
 * the request headers and every visit renders on the server again.
 */
export default async function MarketingLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  setRequestLocale((await params).locale);
  // The country context wraps everything, so the header picker and the page copy switch together.
  return (
    <MarketingCountryProvider>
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
