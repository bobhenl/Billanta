import Script from 'next/script';

/**
 * Umami page-view statistics on the public pages, from the self-hosted
 * instance shared with VoxelRank. It sets no cookies and keeps no IP
 * addresses, so unlike Clarity and GA it is not consent-gated. It is
 * still not loaded in the dashboard, like the other analytics.
 * `data-domains` keeps local and preview hosts out of the numbers, and
 * `data-do-not-track` honours the browser's DNT setting.
 */
const UMAMI_WEBSITE_ID = 'b5a893df-9414-4a29-a18c-06cc6c38404f';

export function Umami() {
  return (
    <Script
      src="https://analytics.voxelrank.com/script.js"
      data-website-id={UMAMI_WEBSITE_ID}
      data-domains="billanta.com"
      data-do-not-track="true"
      strategy="afterInteractive"
    />
  );
}
