'use client';

import { useEffect } from 'react';
import { usePathname } from '@/i18n/navigation';
import { isNoAnalyticsPath } from '@/lib/consent';
import { startGoogleAnalytics, trackPageView } from '@/lib/google-analytics';

const GA_ID = process.env.NEXT_PUBLIC_GA_ID;

/**
 * Google Analytics 4, loaded on the same terms as Clarity (clarity.tsx):
 * only with `NEXT_PUBLIC_GA_ID` set, only once analytics is on, and never on
 * the pupils' pages. Mounted on the public marketing pages only
 * (app/[locale]/[marketCountry]/(marketing)/layout.tsx), never in the dashboard.
 *
 * The App Router does not reload between pages, so each new path sends its
 * own page_view; the first one is sent when the tag loads. The logic lives
 * in lib/google-analytics.ts.
 */
export function GoogleAnalytics() {
  const pathname = usePathname();
  const blocked = isNoAnalyticsPath(pathname);

  useEffect(() => startGoogleAnalytics(GA_ID, window.location.pathname), [blocked]);

  useEffect(() => {
    trackPageView(GA_ID);
  }, [pathname]);

  return null;
}
