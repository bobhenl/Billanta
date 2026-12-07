import { CONSENT_CHANGED_EVENT, isNoAnalyticsPath, resolveConsent, type ConsentState } from '@/lib/consent';

/**
 * Google Analytics 4 (gtag.js), the plain-DOM half of
 * components/google-analytics.tsx, kept free of React so it can be tested
 * with fake globals (lib/google-analytics.test.ts).
 *
 * The same gates as Clarity: an ID, analytics consent (or the region
 * default, lib/consent.ts) and a page that is not a pupil's
 * (isNoAnalyticsPath). Google Consent Mode v2 starts with everything denied;
 * only `analytics_storage` is ever granted. We run no ads, so the three ad
 * signals stay denied and Google signals are off.
 *
 * What is sent is the page and nothing else: page_view with a cleaned URL
 * (cleanUrl) and no user ID, email or invoice data. Enhanced measurement in
 * the GA property must have "page changes based on browser history events"
 * off, as page views on client-side navigation are sent from here.
 */

export const GA_SCRIPT_ID = 'google-gtag';
/** 13 months instead of GA's default two years: the CNIL limit for analytics cookies. */
export const GA_COOKIE_EXPIRES_SECONDS = 60 * 60 * 24 * 395;
/** Query parameters a page_view keeps: campaign tags only, nothing a visitor typed. */
const KEPT_PARAMS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'utm_id'];

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    [key: `ga-disable-${string}`]: boolean | undefined;
  }
}

/** The path last reported, so the first page is never counted twice. Module state survives client-side navigation. */
let lastPath: string | null = null;
/** The page's URL before the current one, as a referrer for client-side page views. */
let lastLocation: string | null = null;

/**
 * The URL without anything a visitor could have put in it: no fragment and
 * no query except utm_* tags. /search?q= carries free text, and a link from
 * a mail client could carry an email address.
 */
export function cleanUrl(href: string): string {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return '';
  }
  const kept = new URLSearchParams();
  for (const name of KEPT_PARAMS) {
    const value = url.searchParams.get(name);
    if (value) kept.set(name, value);
  }
  const query = kept.toString();
  return `${url.origin}${url.pathname}${query ? `?${query}` : ''}`;
}

/** Only the analytics cookies GA sets: `_ga` and `_ga_<container>`. */
export function gaCookieNames(cookie: string): string[] {
  return cookie
    .split(';')
    .map((part) => part.split('=')[0]!.trim())
    .filter((name) => name === '_ga' || name.startsWith('_ga_'));
}

/**
 * Deletes GA's cookies on this host and on every parent domain: GA's
 * `cookie_domain: 'auto'` writes them on the widest domain it can (the
 * apex for www.), so `.hostname` alone would miss them.
 */
export function deleteGaCookies(): void {
  const parts = window.location.hostname.split('.');
  const domains = parts.map((_, i) => parts.slice(i).join('.')).filter((domain) => domain.includes('.'));
  for (const name of gaCookieNames(document.cookie)) {
    document.cookie = `${name}=; Max-Age=0; Path=/`;
    for (const domain of domains) document.cookie = `${name}=; Max-Age=0; Path=/; Domain=.${domain}`;
  }
}

function gtag(...args: unknown[]) {
  window.gtag?.(...args);
}

function sendPageView() {
  const location = cleanUrl(window.location.href);
  const referrer = lastLocation ?? cleanUrl(document.referrer);
  gtag('event', 'page_view', { page_location: location, page_referrer: referrer || undefined });
  lastPath = window.location.pathname;
  lastLocation = location;
}

/** Loads gtag.js once, or switches an already loaded one back on. Consent must be granted. */
export function loadGa(id: string): void {
  window[`ga-disable-${id}`] = false;
  if (document.getElementById(GA_SCRIPT_ID)) {
    gtag('consent', 'update', { analytics_storage: 'granted' });
    if (lastPath !== window.location.pathname) sendPageView();
    return;
  }
  // Google's standard bootstrap: gtag() queues into dataLayer until the script runs.
  window.dataLayer = window.dataLayer ?? [];
  window.gtag = function gtag() {
    // gtag.js reads the `arguments` object, not an array.
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer!.push(arguments);
  };
  gtag('consent', 'default', {
    analytics_storage: 'denied',
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied'
  });
  gtag('consent', 'update', { analytics_storage: 'granted' });
  gtag('js', new Date());
  gtag('config', id, {
    send_page_view: false,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    cookie_expires: GA_COOKIE_EXPIRES_SECONDS
  });
  sendPageView();

  const script = document.createElement('script');
  script.id = GA_SCRIPT_ID;
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`;
  document.head.appendChild(script);
}

/** Withdrawal: GA stops sending (consent update + ga-disable flag) and its cookies go. */
export function stopGa(id: string): void {
  if (!window.gtag) return;
  gtag('consent', 'update', { analytics_storage: 'denied' });
  window[`ga-disable-${id}`] = true;
  deleteGaCookies();
}

/** A client-side navigation landed on a new path: count it if GA is running. */
export function trackPageView(id: string | undefined): void {
  // Before consent window.gtag does not exist and gtag() is a no-op.
  if (!id || window[`ga-disable-${id}`]) return;
  if (isNoAnalyticsPath(window.location.pathname)) return;
  if (lastPath !== window.location.pathname) sendPageView();
}

/**
 * The component's effect: decides from the ID, the path and the consent
 * whether GA runs, and follows later consent changes. Returns the cleanup.
 */
export function startGoogleAnalytics(id: string | undefined, pathname: string): () => void {
  if (!id) return () => {};
  if (isNoAnalyticsPath(pathname)) {
    // Loaded on an earlier page and then navigated here client-side: the
    // tag would count this page too, so it stops and the page loads afresh
    // without it.
    if (document.getElementById(GA_SCRIPT_ID)) {
      window[`ga-disable-${id}`] = true;
      window.location.reload();
    }
    return () => {};
  }

  const apply = (state: ConsentState | null) => {
    if (state?.analytics) loadGa(id);
    else stopGa(id);
  };

  let live = true;
  void resolveConsent().then(({ state }) => {
    if (live) apply(state);
  });
  const onChange = (event: Event) => apply((event as CustomEvent<ConsentState>).detail);
  window.addEventListener(CONSENT_CHANGED_EVENT, onChange);
  return () => {
    live = false;
    window.removeEventListener(CONSENT_CHANGED_EVENT, onChange);
  };
}

/** Tests only: forget what the module has reported. */
export function resetGaState(): void {
  lastPath = null;
  lastLocation = null;
}
