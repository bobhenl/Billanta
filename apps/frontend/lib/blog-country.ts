import { isHomeMarket } from './resource-scope';

/**
 * Which blog posts a visitor sees first. A post carries the country it is
 * about (ISO code) or null when it holds everywhere. Pure, so the index, the
 * per-country pages, the sitemap and the tests share one rule.
 */

export interface CountryTagged {
  /** Missing from an older backend: those posts were all Czech or Slovak. */
  country?: string | null;
}

/** The post's country; a post from a backend without the column is about the locale's country. */
export function postCountry(post: CountryTagged, locale: string): string | null {
  if (post.country !== undefined) return post.country;
  return locale === 'sk' ? 'SK' : 'CZ';
}

/**
 * A post is the visitor's own when it holds everywhere or is about their
 * country. Czech and Slovak visitors share their posts, as the blog always
 * listed them together.
 */
export function isOwnPost(country: string | null, visitor: string): boolean {
  if (country === null || country === visitor) return true;
  return isHomeMarket(country) && isHomeMarket(visitor);
}

export interface BlogSplit<T> {
  own: T[];
  /** Countries with posts that are not the visitor's own, most posts first. */
  others: { country: string; count: number }[];
}

/** The visitor's posts (order kept) and, as links, the countries with other posts. */
export function splitBlogPosts<T extends CountryTagged>(posts: readonly T[], visitor: string, locale: string): BlogSplit<T> {
  const own: T[] = [];
  const counts = new Map<string, number>();
  for (const p of posts) {
    const c = postCountry(p, locale);
    if (isOwnPost(c, visitor)) own.push(p);
    else counts.set(c!, (counts.get(c!) ?? 0) + 1);
  }
  const others = [...counts].map(([country, count]) => ({ country, count })).sort((a, b) => b.count - a.count || a.country.localeCompare(b.country));
  return { own, others };
}

/** Posts about one country, and those that hold everywhere (listed under them). */
export function postsForCountry<T extends CountryTagged>(posts: readonly T[], code: string, locale: string): { country: T[]; general: T[] } {
  return {
    country: posts.filter((p) => postCountry(p, locale) === code),
    general: posts.filter((p) => postCountry(p, locale) === null)
  };
}

export interface BlogCountryPage {
  country: string;
  locale: string;
  /** The newest change among the posts the page lists (its country's and the general ones). */
  lastModified: string;
}

/**
 * Every per-country list that exists: one per country and language with at
 * least one post about that country. General posts alone make no page (they
 * are on /blog already), but they do move its lastmod.
 */
export function blogCountryPages(items: readonly (CountryTagged & { locale: string; updatedAt: string })[]): BlogCountryPage[] {
  const pages = new Map<string, BlogCountryPage>();
  for (const p of items) {
    const country = postCountry(p, p.locale);
    if (country === null) continue;
    const key = `${country}/${p.locale}`;
    const page = pages.get(key);
    if (!page) pages.set(key, { country, locale: p.locale, lastModified: p.updatedAt });
    else if (p.updatedAt > page.lastModified) page.lastModified = p.updatedAt;
  }
  for (const p of items) {
    if (postCountry(p, p.locale) !== null) continue;
    for (const page of pages.values()) if (page.locale === p.locale && p.updatedAt > page.lastModified) page.lastModified = p.updatedAt;
  }
  return [...pages.values()].sort((a, b) => a.country.localeCompare(b.country) || a.locale.localeCompare(b.locale));
}

/** The per-country list of /blog, a crawlable link for every country with posts. */
export const blogCountryPath = (code: string) => `/blog/in/${code.toLowerCase()}`;

/** `cz` from the URL to `CZ`, or null for anything that is not a two-letter code. */
export function blogCountryParam(param: string): string | null {
  return /^[a-z]{2}$/.test(param) ? param.toUpperCase() : null;
}
