import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { isIndexedLocale } from '@/i18n/locales';
import { Link, redirect } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import { BlogMarkdown, normalizeDashes } from '@/components/blog-markdown';
import { ChangelogKindBadge } from '@/components/changelog-kind-badge';
import { fetchChangelogEntry, formatChangelogDate, isOwnLocale, type ChangelogDetail } from '@/lib/changelog';
import { breadcrumbLd, jsonLd, publicPageMetadata, UNINDEXED_LOCALE } from '@/lib/seo';
import { SITE_NAME, SITE_URL } from '@/lib/site';

type Params = { locale: string; slug: string };

/** hreflang from the entry's own rows only (each may have its own slug); never a fallback copy. */
function alternates(locale: string, entry: ChangelogDetail): NonNullable<Metadata['alternates']> {
  const languages: Record<string, string> = {};
  for (const a of entry.alternates) if (isIndexedLocale(a.locale)) languages[a.locale] = `${SITE_URL}/${a.locale}/changelog/${a.slug}`;
  const fallback = languages[routing.defaultLocale] ?? languages.en ?? Object.values(languages)[0];
  if (fallback) languages['x-default'] = fallback;
  return { canonical: `${SITE_URL}/${locale}/changelog/${entry.slug}`, languages };
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { locale, slug } = await params;
  const entry = await fetchChangelogEntry(locale, slug);
  if (!entry) return {};
  const t = await getTranslations({ locale, namespace: 'changelog' });
  const meta = publicPageMetadata({ locale, path: `/changelog/${entry.slug}`, title: `${entry.title} · ${t('title')}`, description: excerpt(entry.body) });
  return {
    ...meta,
    alternates: alternates(locale, entry),
    // Shown in another language because this one has no text of its own: not a page of this language.
    ...(isOwnLocale(entry, locale) ? {} : { robots: UNINDEXED_LOCALE }),
    openGraph: { ...meta.openGraph, type: 'article', publishedTime: entry.publishedAt, modifiedTime: entry.updatedAt }
  };
}

/** The first paragraph of plain text, for the meta description. */
function excerpt(body: string): string {
  const text = body
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^#+\s*/gm, '')
    .replace(/[*_`>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > 160 ? `${text.slice(0, 157).replace(/\s+\S*$/, '')}…` : text;
}

export default async function ChangelogEntryPage({ params }: { params: Promise<Params> }) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const entry = await fetchChangelogEntry(locale, slug);
  if (!entry) notFound();
  // The slug of another language's row: move to this language's own address.
  if (entry.slug !== slug) redirect({ href: `/changelog/${entry.slug}`, locale });
  const t = await getTranslations('changelog');
  const path = `/changelog/${entry.slug}`;
  const own = isOwnLocale(entry, locale);

  return (
    <article className="container max-w-2xl py-12 sm:py-16">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={jsonLd([
          {
            '@context': 'https://schema.org',
            '@type': 'Article',
            headline: entry.title,
            datePublished: entry.publishedAt,
            dateModified: entry.updatedAt,
            // The language of the text on the page, which is not the URL's on a fallback.
            inLanguage: entry.locale,
            url: `${SITE_URL}/${locale}${path}`,
            author: { '@type': 'Organization', name: SITE_NAME, url: SITE_URL },
            publisher: { '@type': 'Organization', name: SITE_NAME, url: SITE_URL }
          },
          breadcrumbLd(locale, [
            [SITE_NAME, '/'],
            [t('title'), '/changelog'],
            [entry.title, path]
          ])
        ])}
      />
      <nav aria-label={t('breadcrumb')} className="text-sm text-muted-foreground">
        <ol className="flex flex-wrap items-center gap-1.5">
          <li>
            <Link href="/" className="hover:text-foreground">
              {SITE_NAME}
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li>
            <Link href="/changelog" className="hover:text-foreground">
              {t('title')}
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li aria-current="page" className="min-w-0 truncate text-foreground">
            {normalizeDashes(entry.title)}
          </li>
        </ol>
      </nav>

      <p className="mt-6 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <ChangelogKindBadge kind={entry.kind} label={t(`kind.${entry.kind}`)} />
        <time dateTime={entry.publishedAt}>{formatChangelogDate(locale, entry.publishedAt)}</time>
      </p>
      <div lang={own ? undefined : entry.locale}>
        <h1 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">{normalizeDashes(entry.title)}</h1>
        {!own && <p className="mt-4 rounded-lg border border-border bg-muted/50 px-3 py-2 text-sm text-muted-foreground" lang={locale}>{t('fallbackNote')}</p>}
        <div className="mt-8">
          <BlogMarkdown body={entry.body} />
        </div>
      </div>

      <p className="mt-10 border-t border-border pt-6 text-sm">
        <Link href="/changelog" className="font-semibold text-primary hover:underline">
          {t('allEntries')}
        </Link>
      </p>
    </article>
  );
}
