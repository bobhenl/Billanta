import { intlLocale } from '@/i18n/locales';

const BACKEND_URL = (process.env.BACKEND_URL ?? 'http://localhost:3000').replace(/\/$/, '');

export const CHANGELOG_KINDS = ['new', 'improved', 'fixed'] as const;
export type ChangelogKind = (typeof CHANGELOG_KINDS)[number];

/** Badge colours per kind, theme tokens only. */
export const CHANGELOG_KIND_TONE: Record<ChangelogKind, string> = {
  new: 'bg-primary/10 text-primary',
  improved: 'bg-success/15 text-success',
  fixed: 'bg-warning/15 text-warning'
};

export interface ChangelogEntry {
  seriesKey: string;
  /** The row's own language; differs from the page's when the entry falls back. */
  locale: string;
  slug: string;
  title: string;
  body: string;
  kind: ChangelogKind;
  publishedAt: string;
  updatedAt: string;
}

export interface ChangelogDetail extends ChangelogEntry {
  /** Every locale with a row of its own (hreflang), including this one. */
  alternates: { locale: string; slug: string; updatedAt: string }[];
}

export interface ChangelogSitemapItem {
  seriesKey: string;
  locale: string;
  slug: string;
  publishedAt: string;
  updatedAt: string;
}

/** `GET /v1/me/changelog`: the dashboard's "What's new" panel. */
export interface MyChangelog {
  unseen: number;
  lastSeenAt: string;
  entries: (Omit<ChangelogEntry, 'body'> & { excerpt: string })[];
}

export const CHANGELOG_SLUG = /^[a-z0-9-]{1,100}$/;

/**
 * Public changelog, cached for five minutes like the blog. An unreachable
 * backend means an empty changelog, never a broken marketing page.
 */
async function getJson<T>(path: string, fallback: T): Promise<T> {
  try {
    const res = await fetch(`${BACKEND_URL}/api/v1/public/changelog${path}`, {
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(3000)
    });
    return res.ok ? ((await res.json()) as T) : fallback;
  } catch {
    return fallback;
  }
}

export const fetchChangelog = (locale: string) => getJson<ChangelogEntry[]>(`/${locale}`, []);

export const fetchChangelogEntry = (locale: string, slug: string) =>
  CHANGELOG_SLUG.test(slug) ? getJson<ChangelogDetail | null>(`/${locale}/${slug}`, null) : Promise.resolve(null);

export const fetchChangelogSitemap = () => getJson<ChangelogSitemapItem[]>('/sitemap', []);

/** Entries grouped by calendar month (UTC), newest month first, keeping the API's order inside. */
export function groupByMonth<T extends { publishedAt: string }>(entries: T[]): { month: string; entries: T[] }[] {
  const groups: { month: string; entries: T[] }[] = [];
  for (const e of entries) {
    const month = e.publishedAt.slice(0, 7);
    const last = groups[groups.length - 1];
    if (last?.month === month) last.entries.push(e);
    else groups.push({ month, entries: [e] });
  }
  return groups;
}

export function formatMonth(locale: string, month: string): string {
  return new Intl.DateTimeFormat(intlLocale(locale), { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-01T00:00:00Z`));
}

export function formatChangelogDate(locale: string, iso: string): string {
  return new Intl.DateTimeFormat(intlLocale(locale), { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso));
}

/** The page is indexable only in a language the entry is written in. */
export const isOwnLocale = (entry: { locale: string }, locale: string) => entry.locale === locale;
