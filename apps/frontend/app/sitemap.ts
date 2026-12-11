import type { MetadataRoute } from 'next';
import { FULL_LOCALES, INDEXED_LOCALES, isIndexedLocale } from '@/i18n/locales';
import { routing } from '@/i18n/routing';
import { comparedPages } from '@/lib/competitors';
import { marketSitemapPages } from '@/lib/competitor-markets/pages';
import { FEATURE_PAGES } from '@/lib/feature-pages';
import { GLOSSARY, glossaryLocales } from '@/lib/glossary';
import { GLOSSARY_LOCALES } from '@/lib/glossary-content';
import { CALCULATORS, GUIDES, GUIDES_HUB_LOCALES, REMINDERS, TEMPLATES } from '@/lib/public-tools';
import { RATE_SOURCES, SIMPLIFIED_REGIMES } from '@faktur/cz-compliance';
import { ratePagePath, regimePagePath } from '@/lib/country-tools';
import { fetchBlogSitemap } from '@/lib/blog';
import { blogCountryPages, blogCountryPath } from '@/lib/blog-country';
import { countryHomeSitemapEntries } from '@/lib/country-home';
import { foreignCitySitemapEntries } from '@/lib/cities/foreign-cities';
import { getAllMunicipalities, getRegionGroups, isIndexedMunicipality, municipalityLocale, regionAnchorId } from '@/lib/municipalities';
import { SITE_URL } from '@/lib/site';
import { demoEnabled } from '@/lib/demo';
import { SWITCH_BRANDS } from '@/lib/switch';

import { fetchAccountants } from '@/lib/accountant-directory';
import { fetchDirectory, isThin, MIN_INDEXED_LISTINGS, townsOf } from '@/lib/business-directory';
import { DIRECTORY_TRADES } from '@/lib/business-presets';
import { SCHOOL_LESSONS, lessonTextLocales } from '@/lib/school-lessons';
import { countryToolSitemapEntries } from '@/lib/tool-countries';
import { cryptoCountrySitemapEntries } from '@/lib/crypto-tax';

/**
 * Sitemap for the whole public site, sharded via Next's `generateSitemaps()`.
 *
 * Why sharded: `getAllMunicipalities()` has ~9,000 real, sourced entries
 * (see `apps/frontend/data/README.md`), each listed in its own language
 * only and for now only the larger towns (isIndexedMunicipality), plus
 * a handful of static marketing routes × the indexed locales. That's well
 * under the sitemap protocol's hard cap of 50,000 URLs (and 50MB) per file,
 * so a single `sitemap.xml` would be spec-legal – but sharding keeps
 * headroom (the CZ dataset is
 * already known to be short ~107 municipalities that could be added later,
 * see the data README, and adding a 4th locale or any other section of the
 * site would push it over). Sharding now with a conservative per-file size
 * avoids a future surprise rewrite and matches Google's own guidance to
 * prefer several smaller sitemap files over one huge one for large sites.
 */

const URLS_PER_SHARD = 2000;

const ACCOUNTANTS_PATH = '/accountants';
const DEMO_PATH = '/demo';

interface UrlEntry {
  path: string; // locale-less path, e.g. "/" or "/invoicing/valtice"
  changeFrequency: MetadataRoute.Sitemap[number]['changeFrequency'];
  priority: number;
  /** Only these locales (default: all). A municipality page is indexed in its own language only. */
  locales?: readonly string[];
}

/** The entry's locales that may be indexed: a locale still being translated never is (i18n/locales.ts). */
const indexedLocales = (entry: Pick<UrlEntry, 'locales'>) => (entry.locales ?? INDEXED_LOCALES).filter(isIndexedLocale);

// Static, public, crawlable marketing routes. Only pages that are themselves
// indexable belong here – the auth forms carry `noindex` (see
// (auth)/layout.tsx), and a sitemap URL that says noindex is a contradiction
// Search Console reports. Deliberately excludes anything
// under (dashboard)/(auth's post-login areas)/settings/billing – those are
// gated by `app/robots.ts` and have no SEO value anyway.
const STATIC_ENTRIES: UrlEntry[] = [
  { path: '/', changeFrequency: 'monthly', priority: 1 },
  { path: '/about', changeFrequency: 'yearly', priority: 0.5 },
  { path: '/legal/terms', changeFrequency: 'yearly', priority: 0.3 },
  { path: '/legal/privacy', changeFrequency: 'yearly', priority: 0.3 },
  { path: '/legal/dpa', changeFrequency: 'yearly', priority: 0.2 },
  { path: '/legal/refunds', changeFrequency: 'yearly', priority: 0.2 },
  { path: '/legal/cookies', changeFrequency: 'yearly', priority: 0.2 },
  { path: '/legal/classroom-privacy', changeFrequency: 'yearly', priority: 0.2 },
  { path: '/contact', changeFrequency: 'yearly', priority: 0.4 },
  { path: '/pricing', changeFrequency: 'monthly', priority: 0.8 },
  { path: '/compare', changeFrequency: 'monthly', priority: 0.7 },
  ...comparedPages().map((b): UrlEntry => ({ path: `/compare/${b.key}`, changeFrequency: 'monthly', priority: 0.6, locales: b.locales })),
  { path: '/switch', changeFrequency: 'monthly', priority: 0.7 },
  ...SWITCH_BRANDS.map((key): UrlEntry => ({ path: `/switch/${key}`, changeFrequency: 'monthly', priority: 0.6 })),
  // Czech towns in cs, Slovak in sk; the English directory is noindex.
  { path: '/invoicing', changeFrequency: 'weekly', priority: 0.8, locales: ['cs', 'sk'] },
  { path: '/features', changeFrequency: 'monthly', priority: 0.8 },
  { path: '/create-invoice', changeFrequency: 'monthly', priority: 0.9 },
  { path: '/dictate-invoice', changeFrequency: 'monthly', priority: 0.7 },
  { path: DEMO_PATH, changeFrequency: 'monthly', priority: 0.9 },
  { path: '/your-first-invoice', changeFrequency: 'monthly', priority: 0.8 },
  { path: '/invoicing-for-beginners', changeFrequency: 'monthly', priority: 0.7 },
  { path: '/invoicing-for-advanced', changeFrequency: 'monthly', priority: 0.7 },
  { path: '/team-roles', changeFrequency: 'monthly', priority: 0.6 },
  { path: '/security/confidential', changeFrequency: 'monthly', priority: 0.5 },
  { path: '/for-owners', changeFrequency: 'monthly', priority: 0.5 },
  { path: '/for-assistants', changeFrequency: 'monthly', priority: 0.5 },
  { path: '/developers', changeFrequency: 'monthly', priority: 0.4 },
  { path: '/developers/api', changeFrequency: 'monthly', priority: 0.4 },
  // No /feedback: the board is noindex (see feedback/page.tsx), and a noindex URL in a sitemap is a contradiction.

  // Seasonal (January to June), the year in the title changes on its own.
  { path: '/tax-return-basis', changeFrequency: 'monthly', priority: 0.7 },
  { path: '/for-accountants', changeFrequency: 'monthly', priority: 0.7 },
  { path: '/for-schools', changeFrequency: 'monthly', priority: 0.6 },
  { path: '/for-creators', changeFrequency: 'monthly', priority: 0.6 },
  { path: '/events', changeFrequency: 'monthly', priority: 0.5 },
  { path: '/partners', changeFrequency: 'weekly', priority: 0.5 },
  { path: '/for-partners', changeFrequency: 'monthly', priority: 0.6 },
  ...['courses', 'coworkings', 'communities', 'expats', 'banks', 'hosting', 'sellers'].map((s): UrlEntry => ({ path: `/for-${s}`, changeFrequency: 'monthly', priority: 0.6 })),
  // Dropped in sitemap() while no accountant is approved (see there).
  { path: ACCOUNTANTS_PATH, changeFrequency: 'weekly', priority: 0.6 },
  ...FEATURE_PAGES.map((f): UrlEntry => ({ path: `/features/${f.slug}`, changeFrequency: 'monthly', priority: 0.7 })),
  // Calculators and guides only in the languages they are published in
  // (lib/public-tools.ts); the sk copy of a Czech-rules page is noindex.
  { path: '/calculators', changeFrequency: 'monthly', priority: 0.7 },
  ...CALCULATORS.map((c): UrlEntry => ({ path: '/calculators/' + c.slug, changeFrequency: 'monthly', priority: 0.7, locales: c.locales })),
  // Other countries' rate lists (new list every working day) and simplified regimes (lib/country-tools.ts).
  ...RATE_SOURCES.map((s): UrlEntry => ({ path: ratePagePath(s), changeFrequency: s.frequency === 'daily' ? 'daily' : 'monthly', priority: 0.6 })),
  ...SIMPLIFIED_REGIMES.map((r): UrlEntry => ({ path: regimePagePath(r), changeFrequency: 'yearly', priority: 0.6 })),
  { path: '/guides', changeFrequency: 'monthly', priority: 0.6, locales: GUIDES_HUB_LOCALES },
  ...GUIDES.map((g): UrlEntry => ({ path: '/guides/' + g.slug, changeFrequency: 'monthly', priority: 0.7, locales: g.locales })),
  // Glossary: one-country terms only in their own language (lib/glossary.ts).
  { path: '/glossary', changeFrequency: 'monthly', priority: 0.6, locales: GLOSSARY_LOCALES },
  ...GLOSSARY.map((term): UrlEntry => ({ path: '/glossary/' + term.slug, changeFrequency: 'monthly', priority: 0.6, locales: glossaryLocales(term) })),
  // Invoice templates: cs/en follow Czech law, sk Slovak law.
  { path: '/invoice-templates', changeFrequency: 'monthly', priority: 0.8 },
  ...TEMPLATES.map((x): UrlEntry => ({ path: '/invoice-templates/' + x.slug, changeFrequency: 'monthly', priority: 0.8, locales: x.locales })),
  // Payment reminders: cs/en Czech law, sk Slovak; the pre-action notice is Czech only.
  { path: '/payment-reminder-templates', changeFrequency: 'monthly', priority: 0.7 },
  ...REMINDERS.map((x): UrlEntry => ({ path: '/payment-reminder-templates/' + x.slug, changeFrequency: 'monthly', priority: 0.7, locales: x.locales })),
  // School lessons; the Czech-only ones (flat tax) are noindex in sk.
  { path: '/for-schools/lessons', changeFrequency: 'monthly', priority: 0.6, locales: FULL_LOCALES },
  ...SCHOOL_LESSONS.map((l): UrlEntry => ({ path: '/for-schools/lessons/' + l.slug, changeFrequency: 'yearly', priority: 0.5, locales: lessonTextLocales(l) }))
];

/** The static public pages with their locales, for llms.txt to list whatever it doesn't describe itself. */
export function staticSitemapPages(): { path: string; locales: readonly string[] }[] {
  return STATIC_ENTRIES.map((e) => ({ path: e.path, locales: indexedLocales(e) }));
}

function buildAllEntries(): UrlEntry[] {
  // Only indexed municipality pages, each in its own language (see
  // isIndexedMunicipality); a noindex URL in a sitemap is a contradiction.
  const municipalityEntries: UrlEntry[] = getAllMunicipalities()
    .filter((m) => isIndexedMunicipality(m, municipalityLocale(m)))
    .map((m) => ({
      path: `/invoicing/${m.slug}`,
      changeFrequency: 'monthly',
      priority: 0.5,
      locales: [municipalityLocale(m)]
    }));
  // The region lists the /invoicing hub links to, each in its own language like the towns.
  const regionEntries: UrlEntry[] = getRegionGroups().map((g) => ({
    path: `/invoicing/region/${regionAnchorId(g.country, g.region)}`,
    changeFrequency: 'monthly',
    priority: 0.6,
    locales: [g.country === 'CZ' ? 'cs' : 'sk']
  }));
  // Calculators per country (/calculators/vat/gb): live countries only (EXTRA_COUNTRIES, read at run
  // time, hence here and not in STATIC_ENTRIES), each in the languages it is indexed in.
  const countryToolEntries: UrlEntry[] = countryToolSitemapEntries().map((e) => ({ path: e.path, changeFrequency: 'monthly', priority: 0.6, locales: e.locales }));
  const cryptoEntries: UrlEntry[] = cryptoCountrySitemapEntries().map((e) => ({ path: e.path, changeFrequency: 'monthly', priority: 0.6, locales: e.locales }));
  return [...STATIC_ENTRIES, ...regionEntries, ...municipalityEntries, ...countryToolEntries, ...cryptoEntries];
}

function totalUrlCount(): number {
  return buildAllEntries().reduce((sum, e) => sum + indexedLocales(e).length, 0);
}

export function sitemapShardCount(): number {
  return Math.max(1, Math.ceil(totalUrlCount() / URLS_PER_SHARD));
}

/**
 * Next 15 serves each shard at `/sitemap/<id>.xml` and emits no index file
 * at `/sitemap.xml` itself, so `robots.ts` lists every shard URL directly
 * (multiple `Sitemap:` lines are valid robots.txt) and `sitemap.xml/route.ts`
 * serves an index of the same list.
 */
export function sitemapShardUrls(): string[] {
  return Array.from({ length: sitemapShardCount() }, (_, id) => `${SITE_URL}/sitemap/${id}.xml`);
}

export async function generateSitemaps() {
  return Array.from({ length: sitemapShardCount() }, (_, id) => ({ id }));
}

export default async function sitemap({ id }: { id: number }): Promise<MetadataRoute.Sitemap> {
  // Flatten (entry × locale) in a stable, deterministic order so each shard
  // id always maps to the same slice across builds.
  const flat: { path: string; locale: string; locales: readonly string[]; changeFrequency: UrlEntry['changeFrequency']; priority: number }[] = [];
  for (const entry of buildAllEntries()) {
    const locales = indexedLocales(entry);
    for (const locale of locales) {
      flat.push({ path: entry.path, locale, locales, changeFrequency: entry.changeFrequency, priority: entry.priority });
    }
  }

  const start = id * URLS_PER_SHARD;
  let slice = flat.slice(start, start + URLS_PER_SHARD);
  // An empty accountant directory is a thin page: it stays crawlable and
  // linked, but is not nominated. Filtered after slicing, so the shard
  // boundaries stay the same whether or not it is listed.
  if (slice.some((e) => e.path === ACCOUNTANTS_PATH) && (await fetchAccountants()).length === 0) {
    slice = slice.filter((e) => e.path !== ACCOUNTANTS_PATH);
  }
  // With the demo off, /demo redirects to /signup (demo/page.tsx), and a
  // sitemap must not nominate a redirect. Same post-slice filter as above.
  if (!demoEnabled()) slice = slice.filter((e) => e.path !== DEMO_PATH);

  return [...slice.map(({ path, locale, locales, changeFrequency, priority }) => {
    // The home page is "/": appended as-is it gives /cs/, which 308s to /cs,
    // and a sitemap must not nominate a redirect. Same rule as localeAlternates.
    const suffix = path === '/' ? '' : path;
    const languages: Record<string, string> = {};
    for (const l of locales) {
      languages[l] = `${SITE_URL}/${l}${suffix}`;
    }
    languages['x-default'] = `${SITE_URL}/${locales.includes(routing.defaultLocale) ? routing.defaultLocale : locales[0]}${suffix}`;

    return {
      url: `${SITE_URL}/${locale}${suffix}`,
      changeFrequency,
      priority,
      alternates: { languages }
    };
  }), ...(Number(id) === 0 ? [...countryEntries(), ...foreignCitySitemapEntries(), ...(await marketEntries()), ...(await blogEntries()), ...(await directoryEntries())] : [])];
}

/**
 * The other countries' competitor comparisons (/compare/<cc> and their brand
 * pages, lib/competitor-markets). The files load asynchronously, so they ride
 * on the first shard like the blog. Each page only in the locales it is
 * indexed in (marketIndexLocales), the same list its hreflang uses.
 */
async function marketEntries(): Promise<MetadataRoute.Sitemap> {
  return (await marketSitemapPages()).flatMap(({ path, locales }) => {
    if (!locales.length) return [];
    const languages: Record<string, string> = Object.fromEntries(locales.map((l) => [l, `${SITE_URL}/${l}${path}`]));
    languages['x-default'] = `${SITE_URL}/${locales.includes(routing.defaultLocale) ? routing.defaultLocale : locales[0]}${path}`;
    return locales.map((l) => ({ url: `${SITE_URL}/${l}${path}`, changeFrequency: 'monthly' as const, priority: 0.6, alternates: { languages } }));
  });
}

/**
 * The /invoicing-in/<code> pages: only the countries this deployment opened
 * (EXTRA_COUNTRIES, read when the sitemap is rendered), through the same
 * landingCountries() the route checks, so a closed country is neither served
 * nor listed. Every indexed locale, like the other marketing pages. The
 * /invoicing-in hub lists the same countries and 404s when there are none,
 * so it is listed under the same condition. The city pages below them
 * (foreignCitySitemapEntries) use the predicate their route uses, see
 * lib/cities/foreign-cities.ts. Built in lib/country-home.ts, where a test checks it.
 */
const countryEntries = (): MetadataRoute.Sitemap => countryHomeSitemapEntries();

/**
 * Blog posts come from the backend, so they ride on the first shard instead
 * of the synchronous count robots.txt uses. Translations of one post can
 * have different slugs; they are grouped by translation key for hreflang.
 */
async function blogEntries(): Promise<MetadataRoute.Sitemap> {
  const posts = (await fetchBlogSitemap()).filter((p) => isIndexedLocale(p.locale));
  if (!posts.length) return [];
  const groups = new Map<string, Record<string, string>>();
  for (const p of posts) {
    const languages = groups.get(p.translationKey) ?? {};
    languages[p.locale] = `${SITE_URL}/${p.locale}/blog/${p.slug}`;
    groups.set(p.translationKey, languages);
  }
  // The index is only indexable in a language that has a post (see blog/page.tsx).
  const indexLocales = INDEXED_LOCALES.filter((l) => posts.some((p) => p.locale === l));
  const index = Object.fromEntries(indexLocales.map((l) => [l, `${SITE_URL}/${l}/blog`]));
  const countryPages = blogCountryPages(posts);
  return [
    ...indexLocales.map((l) => ({ url: index[l]!, changeFrequency: 'weekly' as const, priority: 0.6, alternates: { languages: index } })),
    ...posts.map((p) => ({
      url: `${SITE_URL}/${p.locale}/blog/${p.slug}`,
      lastModified: p.updatedAt,
      changeFrequency: 'monthly' as const,
      priority: 0.6,
      alternates: { languages: groups.get(p.translationKey)! }
    })),
    // /blog/in/<cc>: one per country and language with a post about it (the route 404s the rest).
    ...countryPages.map((p) => {
      const path = blogCountryPath(p.country);
      const languages = Object.fromEntries(countryPages.filter((o) => o.country === p.country).map((o) => [o.locale, `${SITE_URL}/${o.locale}${path}`]));
      return { url: `${SITE_URL}/${p.locale}${path}`, lastModified: p.lastModified, changeFrequency: 'weekly' as const, priority: 0.5, alternates: { languages } };
    })
  ];
}

/**
 * The business directory also comes from the backend. Only pages with at
 * least MIN_INDEXED_LISTINGS listings are nominated (thinner ones are
 * noindex); a town page only in the language of its country.
 */
async function directoryEntries(): Promise<MetadataRoute.Sitemap> {
  const listings = await fetchDirectory();
  if (isThin(listings)) return [];
  const everywhere = (path: string, priority: number) => {
    const languages: Record<string, string> = Object.fromEntries(INDEXED_LOCALES.map((l) => [l, `${SITE_URL}/${l}${path}`]));
    languages['x-default'] = languages[routing.defaultLocale]!;
    return INDEXED_LOCALES.map((l) => ({ url: `${SITE_URL}/${l}${path}`, changeFrequency: 'weekly' as const, priority, alternates: { languages } }));
  };
  const trades = DIRECTORY_TRADES.filter((k) => !isThin(listings.filter((l) => l.trade === k)));
  const towns = townsOf(listings).filter((t) => t.count >= MIN_INDEXED_LISTINGS);
  return [
    ...everywhere('/directory', 0.6),
    ...trades.flatMap((k) => everywhere(`/directory/${k}`, 0.5)),
    ...towns.map(({ municipality: m }) => {
      const url = `${SITE_URL}/${municipalityLocale(m)}/directory/town/${m.slug}`;
      return { url, changeFrequency: 'weekly' as const, priority: 0.4, alternates: { languages: { [municipalityLocale(m)]: url, 'x-default': url } } };
    })
  ];
}
