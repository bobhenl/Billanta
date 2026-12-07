import type { Metadata } from 'next';
import { INDEXED_LOCALES, isIndexedLocale } from '@/i18n/locales';
import { routing } from '@/i18n/routing';
import { getTranslations } from 'next-intl/server';
import { DISCORD_INVITE_URL, PRIVATE_CARD, SITE_NAME, SITE_URL } from '@/lib/site';

/**
 * Fallback social preview, a static file (public/og.png). Public pages get
 * their own card from `ogImage()` instead. A page-level `openGraph` object
 * replaces the parent's wholesale in Next, so every page must pass the image
 * itself.
 */
export const OG_IMAGE = { url: '/og.png', width: 1200, height: 630, alt: SITE_NAME };

/**
 * Ownership tokens for Bing Webmaster Tools and Yandex Webmaster. Public by
 * design (anyone can read them in the page source), so plain constants, not
 * env. They only prove anything on the domain they were issued for, so
 * they do no harm on a staging host. See docs/indexnow.md.
 */
export const SITE_VERIFICATION: Metadata['verification'] = {
  yandex: '3c274a9da0f01777',
  other: { 'msvalidate.01': 'F5A7C32055C3304F9AA6A1A9404C38C4' }
};

/** The page's own card, drawn by app/og/[locale]/[[...path]] (see lib/og-card.ts). */
export function ogImage(locale: string, path: string, alt: string) {
  return { url: `/og/${locale}${path === '/' ? '' : path}`, width: 1200, height: 630, alt };
}

/**
 * Canonical + hreflang for one locale-less path (e.g. "/" or "/pricing").
 * Every public page should emit both in its <head> – the sitemap carries
 * the same alternates, but Google recommends the in-page tags as well.
 *
 * `locales` narrows the alternates for a page published in some languages
 * only (see lib/public-tools.ts): hreflang must never point at a copy that
 * is noindex. For the same reason a locale that is not indexed yet
 * (i18n/locales.ts) is never an alternate. x-default stays the default
 * locale when it is among them.
 */
export function localeAlternates(
  locale: string,
  path: string,
  locales: readonly string[] = INDEXED_LOCALES
): NonNullable<Metadata['alternates']> {
  const suffix = path === '/' ? '' : path;
  const indexed = locales.filter(isIndexedLocale);
  const languages: Record<string, string> = {};
  for (const l of indexed) {
    languages[l] = `${SITE_URL}/${l}${suffix}`;
  }
  const fallback = indexed.includes(routing.defaultLocale) ? routing.defaultLocale : (indexed[0] ?? locale);
  languages['x-default'] = `${SITE_URL}/${fallback}${suffix}`;
  return { canonical: `${SITE_URL}/${locale}${suffix}`, languages };
}

/**
 * Full metadata for an indexable public page: title, description,
 * canonical, hreflang, Open Graph and Twitter card all derived from the
 * same three inputs so they can never disagree with each other.
 */
export function publicPageMetadata({
  locale,
  path,
  title,
  description,
  locales
}: {
  locale: string;
  path: string;
  /** Languages the page is published in (default: all), for hreflang. */
  locales?: readonly string[];
  /** As shown in the tab (the layout appends the brand); `absolute` skips that. */
  title?: string | { absolute: string };
  description: string;
}): Metadata {
  const alternates = localeAlternates(locale, path, locales);
  const social = typeof title === 'string' ? title : title?.absolute;
  const image = ogImage(locale, path, social ?? SITE_NAME);
  return {
    ...(title ? { title } : {}),
    description,
    alternates,
    // A page not published in this language (its text falls back to another one) stays out of the index here.
    ...(isIndexedLocale(locale) && (!locales || locales.includes(locale)) ? {} : { robots: UNINDEXED_LOCALE }),
    openGraph: {
      ...(social ? { title: social } : {}),
      description,
      url: alternates.canonical as string,
      siteName: SITE_NAME,
      locale,
      type: 'website',
      images: [image]
    },
    twitter: { card: 'summary_large_image', ...(social ? { title: social } : {}), description, images: [image.url] }
  };
}

/** A page in a locale that is not indexed yet: its links still count. */
export const UNINDEXED_LOCALE: Metadata['robots'] = { index: false, follow: true };

/** For pages that must never be indexed (auth forms, dashboard, private invoice links). */
export const NOINDEX: Metadata['robots'] = { index: false, follow: false };

/**
 * Metadata of a private token page (/i, /d, /c): never indexed, no referrer,
 * and one generic preview card (PRIVATE_CARD in lib/site.ts). A link pasted
 * into Discord, WhatsApp or Slack unfurls as "a shared document from
 * Billanta" and nothing more: no invoice number, amount, customer or
 * supplier, because whoever sees the chat is not necessarily allowed to see
 * the invoice. The page's own title stays generic for the same reason.
 */
export async function privateLinkMetadata(locale: string): Promise<Metadata> {
  const t = await getTranslations({ locale, namespace: 'og' });
  const title = t('privateTitle');
  const description = t('privateSubtitle');
  const image = ogImage(locale, `/${PRIVATE_CARD}`, title);
  return {
    title,
    description,
    robots: NOINDEX,
    referrer: 'no-referrer',
    openGraph: { title, description, siteName: SITE_NAME, locale, type: 'website', images: [image] },
    twitter: { card: 'summary_large_image', title, description, images: [image.url] }
  };
}

/** Serialises JSON-LD safely for a <script> tag (no `</script>` breakout). */
export function jsonLd(data: unknown): { __html: string } {
  return { __html: JSON.stringify(data).replace(/</g, '\\u003c') };
}

/**
 * Billanta as an Organization. `sameAs` lists the community Discord only
 * when NEXT_PUBLIC_DISCORD_INVITE_URL is set, since the footer links it then.
 */
export function organizationLd(invite: string = DISCORD_INVITE_URL) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: SITE_NAME,
    url: SITE_URL,
    logo: `${SITE_URL}/brand/logo.png`,
    ...(invite ? { sameAs: [invite] } : {})
  };
}

/** BreadcrumbList for a public page; `crumbs` are [name, locale-less path], home first. */
export function breadcrumbLd(locale: string, crumbs: [string, string][]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    // The last rung is the page itself and carries no `item`, like the visible trail, where it is not a link.
    itemListElement: crumbs.map(([name, path], i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name,
      ...(i < crumbs.length - 1 ? { item: `${SITE_URL}/${locale}${path === '/' ? '' : path}` } : {})
    }))
  };
}

/** A plain WebPage (or subtype) node tied to the site, for pages with no richer type. */
export function webPageLd(locale: string, path: string, type: string, name: string, description: string) {
  return {
    '@context': 'https://schema.org',
    '@type': type,
    name,
    description,
    url: `${SITE_URL}/${locale}${path === '/' ? '' : path}`,
    inLanguage: locale,
    isPartOf: { '@type': 'WebSite', name: SITE_NAME, url: SITE_URL }
  };
}
