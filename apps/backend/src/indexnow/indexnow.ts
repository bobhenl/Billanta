/**
 * IndexNow (https://www.indexnow.org/documentation): telling Bing, Yandex,
 * Seznam, Naver and Yep that a URL is new or changed, instead of waiting for
 * each of them to re-read the sitemap on its own schedule. api.indexnow.org
 * shares every submission with all of them. Google does not take part and
 * keeps reading the sitemap like before.
 *
 * WHAT IS SUBMITTED. Only URLs the live sitemap lists (the frontend's
 * app/sitemap.ts, read over HTTP from /sitemap.xml and its shards), on the
 * site's own host. The sitemap already leaves out noindex, thin and private
 * pages, so a predicate fixed there is fixed here too, with no second list
 * to keep in step.
 *
 * WHEN A URL IS SENT. `indexnow_sent` holds every listed URL a run has
 * reported, with its lastmod then. A URL is sent when it is new to the
 * sitemap, or when its lastmod moved (blog posts, changelog pages). Static
 * pages have no lastmod, so after their first submission they are left to
 * the sitemap. A URL that leaves the sitemap is dropped from the table, so
 * it is sent again if it comes back.
 *
 * THE FIRST RUN, with an empty table, sends every URL in the sitemap once
 * (a few thousand today, one POST). That is a one-time backfill the protocol
 * allows (up to 10,000 URLs per POST); afterwards only changes go out.
 *
 * WHAT IT DELIBERATELY DOES NOT DO.
 *   - Report removals. A page leaving the sitemap is often still live (a
 *     thin page dropped, a blog list the frontend failed to fetch for a
 *     moment), and the engines find a real 404 on their own.
 *   - Hook into publishing. The blog and changelog are rendered by the
 *     frontend from the backend with their own cache, so a run every 30
 *     minutes that reads the sitemap catches a new post about as soon as the
 *     sitemap shows it, with no second path to keep correct.
 *   - Run anywhere but production with INDEXNOW_ENABLED on (see
 *     indexNowConfig): a dev box would nominate localhost URLs under a key
 *     that is not served from the real domain.
 */

export const ENDPOINT = "https://api.indexnow.org/indexnow";
/** The protocol's cap on one POST. */
export const BATCH_MAX = 10_000;

/**
 * The key. Public by protocol: it is served as
 * apps/frontend/public/<key>.txt (a spec checks the two agree), and an
 * engine fetches that file to check that whoever submits for the host
 * controls it. 32 hex characters, inside the allowed 8-128 of [a-zA-Z0-9-].
 */
export const INDEXNOW_KEY = "d656a5b395f86ff8ee4d1be66a1d12ba";

const HOUR = 3600;
/** 403 is "key not valid yet": it also comes back for a while after the key file first goes live. */
export const KEY_BACKOFF_S = HOUR;
/** 400/422: our request or URLs are wrong; a retry in 30 minutes will not fix that. */
export const REJECT_BACKOFF_S = 6 * HOUR;
/** 429 without a usable Retry-After. */
export const THROTTLE_BACKOFF_S = HOUR;
const MIN_BACKOFF_S = 60;
const MAX_BACKOFF_S = 7 * 24 * HOUR;

export interface IndexNowConfig {
  /** https://billanta.com, no trailing slash. */
  siteUrl: string;
  /** billanta.com: the only host whose URLs are ever submitted. */
  host: string;
  key: string;
  keyLocation: string;
  /** Where the sitemaps are fetched from: the site itself, or the frontend container directly. */
  sitemapOrigin: string;
}

const ON = new Set(["1", "true", "on", "yes"]);

/**
 * Null means off. Every condition is needed: the switch, so staging with
 * NODE_ENV=production still sends nothing until someone opts in; production,
 * so a local .env copied from the server does not ping; not under vitest;
 * and a real https site URL, or the URLs belong to nobody.
 */
export function indexNowConfig(env: NodeJS.ProcessEnv = process.env): IndexNowConfig | null {
  if (!ON.has(String(env.INDEXNOW_ENABLED ?? "").trim().toLowerCase())) return null;
  if (env.NODE_ENV !== "production" || env.VITEST) return null;
  let site: URL;
  try {
    site = new URL(String(env.NEXT_PUBLIC_SITE_URL ?? "").trim());
  } catch {
    return null;
  }
  if (site.protocol !== "https:" || isLocalHost(site.hostname)) return null;
  const siteUrl = site.origin;
  let sitemapOrigin = siteUrl;
  const override = String(env.INDEXNOW_SITEMAP_ORIGIN ?? "").trim();
  if (override) {
    try {
      const o = new URL(override);
      if (o.protocol === "http:" || o.protocol === "https:") sitemapOrigin = o.origin;
    } catch {
      // A mistyped override falls back to the public site rather than turning the job off.
    }
  }
  return { siteUrl, host: site.host, key: INDEXNOW_KEY, keyLocation: `${siteUrl}/${INDEXNOW_KEY}.txt`, sitemapOrigin };
}

function isLocalHost(hostname: string): boolean {
  return hostname === "localhost" || hostname.endsWith(".localhost") || hostname === "[::1]" || /^127\./.test(hostname);
}

/** Only https URLs on the site's own host: IndexNow rejects a batch with any other host in it. */
export function onSiteHost(url: string, host: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && u.host === host && !u.username && !u.password;
  } catch {
    return false;
  }
}

export interface SitemapUrl {
  loc: string;
  lastmod: string | null;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decode = (s: string) => s.replace(/&(amp|lt|gt|quot|apos);/g, (_, e: string) => ENTITIES[e]!);
const tag = (block: string, name: string) => {
  const m = block.match(new RegExp(`<${name}>\\s*([^<]*?)\\s*</${name}>`));
  return m?.[1] ? decode(m[1]) : null;
};

/**
 * A sitemap index (`<sitemap><loc>`) or a urlset (`<url><loc><lastmod>`).
 * Our own output only, so a small reader is enough. The xhtml:link
 * alternates inside `<url>` carry their URL in an attribute, not in `<loc>`,
 * and are not read.
 */
export function parseSitemap(xml: string): { sitemaps: string[]; urls: SitemapUrl[] } {
  const sitemaps: string[] = [];
  for (const m of xml.matchAll(/<sitemap>([\s\S]*?)<\/sitemap>/g)) {
    const loc = tag(m[1]!, "loc");
    if (loc) sitemaps.push(loc);
  }
  const urls: SitemapUrl[] = [];
  for (const m of xml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
    const loc = tag(m[1]!, "loc");
    if (loc) urls.push({ loc, lastmod: tag(m[1]!, "lastmod") });
  }
  return { sitemaps, urls };
}

/**
 * Which listed URLs to send: new to the table, or with a lastmod that moved.
 * A lastmod that disappeared is not a change worth a ping. Deduplicated, in
 * sitemap order.
 */
export function selectUrls(listed: SitemapUrl[], known: ReadonlyMap<string, string | null>): SitemapUrl[] {
  const out = new Map<string, SitemapUrl>();
  for (const e of listed) {
    if (out.has(e.loc)) continue;
    if (!known.has(e.loc)) out.set(e.loc, e);
    else if (e.lastmod !== null && known.get(e.loc) !== e.lastmod) out.set(e.loc, e);
  }
  return [...out.values()];
}

export function batches<T>(list: T[], size = BATCH_MAX): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/** Seconds from a Retry-After header: either a number or an HTTP date. */
export function retryAfterSeconds(header: string | null, nowMs = Date.now()): number | null {
  if (!header) return null;
  const n = Number(header);
  if (header.trim() !== "" && Number.isFinite(n) && n >= 0) return Math.ceil(n);
  const at = Date.parse(header);
  return Number.isNaN(at) ? null : Math.max(0, Math.ceil((at - nowMs) / 1000));
}

/**
 * How long to wait after a non-success answer, in seconds, or 0 to just try
 * again on the next run (5xx, which is the endpoint's problem, not ours).
 * A 429 always waits: "Retry-After: 0" still means slow down.
 */
export function backoffSeconds(status: number, retryAfter: string | null, nowMs = Date.now()): number {
  let wait = 0;
  if (status === 429) wait = retryAfterSeconds(retryAfter, nowMs) ?? THROTTLE_BACKOFF_S;
  else if (status === 403) wait = KEY_BACKOFF_S;
  else if (status === 400 || status === 422) wait = REJECT_BACKOFF_S;
  else return 0;
  return Math.min(Math.max(wait, MIN_BACKOFF_S), MAX_BACKOFF_S);
}

/** 200 and 202 (key not yet checked, URLs received) are both accepted. */
export const accepted = (status: number) => status === 200 || status === 202;
