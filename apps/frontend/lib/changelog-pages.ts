/**
 * Which changelog page an entry lives on. Pure, no `@/` imports, so the
 * backend's vitest can load it (apps/backend/src/changelog/frontend-changelog-pages.spec.ts).
 *
 * Until 2026-12 every entry had its own page, /changelog/<slug>. Most were
 * 50 to 70 words, too thin to be worth indexing, so the entries are now read
 * in full on a few pages, like VoxelRank's changelog:
 *
 *   /changelog            the two newest calendar quarters that have entries
 *                         (three to six months, never just a few days' worth)
 *   /changelog/2026-q3    every older quarter, one page each
 *
 * Each entry carries its series key as the element id, so a link to one
 * entry is `<page>#<seriesKey>`, the same anchor in every language. An old
 * /changelog/<slug> URL redirects there (changelog/[slug]/page.tsx).
 *
 * A change is placed by its series date, the first time any language of it
 * was published, so all languages of one change sit on the same page even
 * when a translation came out later. The input is always the backend's
 * sitemap list (every published row of every language), never one
 * language's view, so the route, the redirect, the feed and the sitemap
 * agree on the layout.
 */

export interface ChangelogRowRef {
  seriesKey: string;
  locale: string;
  slug: string;
  publishedAt: string;
  updatedAt: string;
}

export const CHANGELOG_PATH = '/changelog';

/** How many of the newest quarters with entries the main page shows. */
export const LATEST_QUARTERS = 2;

/**
 * An archive quarter with fewer changes than this is a thin page: it stays
 * reachable and linked, but is noindex and not in the sitemap.
 */
export const MIN_ARCHIVE_SERIES = 3;

/** `2026-q3`. Wins over an entry slug of the same shape in the [slug] route. */
export const QUARTER_SEGMENT = /^(\d{4})-q([1-4])$/;

/** The calendar quarter (UTC) of an ISO timestamp, as its URL segment. */
export function quarterOf(iso: string): string {
  const month = Number(iso.slice(5, 7));
  return `${iso.slice(0, 4)}-q${Math.ceil(month / 3)}`;
}

export const quarterPath = (quarter: string) => `${CHANGELOG_PATH}/${quarter}`;

/** First publication of each change, across its languages. */
export function seriesDates(rows: readonly ChangelogRowRef[]): Map<string, string> {
  const dates = new Map<string, string>();
  for (const r of rows) {
    const known = dates.get(r.seriesKey);
    if (!known || new Date(r.publishedAt) < new Date(known)) dates.set(r.seriesKey, r.publishedAt);
  }
  return dates;
}

export interface ChangelogLayout {
  /** Quarters on the main page, newest first. */
  latest: string[];
  /** Older quarters, newest first, each with its own page. */
  archives: string[];
  /** Series key → path of the page that shows it. */
  pageOf: Map<string, string>;
  /** Series key → first publication. */
  dates: Map<string, string>;
}

export function changelogLayout(rows: readonly ChangelogRowRef[]): ChangelogLayout {
  const dates = seriesDates(rows);
  const quarters = [...new Set([...dates.values()].map(quarterOf))].sort().reverse();
  const latest = quarters.slice(0, LATEST_QUARTERS);
  const archives = quarters.slice(LATEST_QUARTERS);
  const pageOf = new Map<string, string>();
  for (const [key, date] of dates) {
    const q = quarterOf(date);
    pageOf.set(key, latest.includes(q) ? CHANGELOG_PATH : quarterPath(q));
  }
  return { latest, archives, pageOf, dates };
}

/** The series keys a page shows. */
export function seriesOnPage(layout: ChangelogLayout, path: string): Set<string> {
  return new Set([...layout.pageOf].filter(([, p]) => p === path).map(([key]) => key));
}

/** Link to one change: its page plus the anchor. */
export function entryHref(layout: ChangelogLayout, seriesKey: string): string | null {
  const page = layout.pageOf.get(seriesKey);
  return page ? `${page}#${seriesKey}` : null;
}

/**
 * Where an old /<locale>/changelog/<slug> URL goes. The slug of the
 * visitor's language wins; a slug of another language's row still finds the
 * change, since the anchor is the same everywhere.
 */
export function slugTarget(rows: readonly ChangelogRowRef[], layout: ChangelogLayout, locale: string, slug: string): string | null {
  const hit = rows.find((r) => r.slug === slug && r.locale === locale) ?? rows.find((r) => r.slug === slug);
  return hit ? entryHref(layout, hit.seriesKey) : null;
}

/**
 * The languages a page is indexable in: those with an entry of their own on
 * it (elsewhere the page is all fallback text in another language), and for
 * an archive only when it holds MIN_ARCHIVE_SERIES changes or more. The page
 * metadata, its hreflang and the sitemap all read this one answer.
 */
export function pageLocales(rows: readonly ChangelogRowRef[], layout: ChangelogLayout, path: string, candidates: readonly string[]): string[] {
  const keys = seriesOnPage(layout, path);
  if (path !== CHANGELOG_PATH && keys.size < MIN_ARCHIVE_SERIES) return [];
  return candidates.filter((l) => rows.some((r) => r.locale === l && keys.has(r.seriesKey)));
}

export interface ChangelogSitemapPage {
  path: string;
  locales: string[];
  /** Newest edit per language on the page. */
  lastModified: Record<string, string>;
}

/** Every changelog page worth nominating, with the languages it is listed in. No per-entry URLs. */
export function changelogSitemapPages(rows: readonly ChangelogRowRef[], candidates: readonly string[]): ChangelogSitemapPage[] {
  const layout = changelogLayout(rows);
  const paths = [...(layout.latest.length ? [CHANGELOG_PATH] : []), ...layout.archives.map(quarterPath)];
  return paths
    .map((path) => {
      const keys = seriesOnPage(layout, path);
      const locales = pageLocales(rows, layout, path, candidates);
      const lastModified: Record<string, string> = {};
      for (const l of locales) {
        lastModified[l] = rows.filter((r) => r.locale === l && keys.has(r.seriesKey)).reduce((max, r) => (r.updatedAt > max ? r.updatedAt : max), '');
      }
      return { path, locales, lastModified };
    })
    .filter((p) => p.locales.length > 0);
}
