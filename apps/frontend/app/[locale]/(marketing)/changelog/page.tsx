import type { Metadata } from 'next';
import { ArrowRight, Rss } from 'lucide-react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { normalizeDashes } from '@/components/blog-markdown';
import { ChangelogKindBadge } from '@/components/changelog-kind-badge';
import { fetchChangelog, fetchChangelogSitemap, formatChangelogDate, formatMonth, groupByMonth } from '@/lib/changelog';
import { publicPageMetadata, UNINDEXED_LOCALE } from '@/lib/seo';

/** Locales with at least one entry written in them; elsewhere the list is all fallback text. */
async function ownLocales(): Promise<string[]> {
  return [...new Set((await fetchChangelogSitemap()).map((e) => e.locale))];
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'changelog' });
  const locales = await ownLocales();
  const meta = publicPageMetadata({ locale, path: '/changelog', title: t('seoTitle'), description: t('lead'), locales: locales.length ? locales : [locale] });
  return {
    ...meta,
    // An empty changelog is a thin page; a language with no entry of its own only repeats another one.
    ...(locales.includes(locale) ? {} : { robots: UNINDEXED_LOCALE }),
    alternates: { ...meta.alternates, types: { 'application/rss+xml': `/${locale}/changelog/rss.xml` } }
  };
}

/**
 * What shipped in Billanta, newest first and grouped by month. Entries live
 * in the backend (`changelog_entries`); a language without its own text for
 * an entry shows the Czech, Slovak or English one.
 */
export default async function ChangelogPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('changelog');
  const groups = groupByMonth(await fetchChangelog(locale));

  return (
    <section className="container max-w-3xl py-12 sm:py-16">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{t('title')}</h1>
        {/* A plain <a>: the feed is XML, not a page to prefetch. */}
        <a
          href={`/${locale}/changelog/rss.xml`}
          className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground"
        >
          <Rss className="h-4 w-4" aria-hidden="true" />
          {t('rss')}
        </a>
      </div>
      <p className="mt-3 max-w-2xl text-muted-foreground sm:text-lg">{t('lead')}</p>

      {groups.length === 0 ? (
        <p className="mt-8 rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">{t('empty')}</p>
      ) : (
        groups.map((g) => (
          <section key={g.month} className="mt-10" aria-labelledby={`m-${g.month}`}>
            <h2 id={`m-${g.month}`} className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              {formatMonth(locale, g.month)}
            </h2>
            <ul className="mt-3 space-y-3">
              {g.entries.map((e) => (
                <li key={e.seriesKey}>
                  <Link
                    href={`/changelog/${e.slug}`}
                    className="group block rounded-xl border border-border bg-card p-5 transition-colors hover:border-primary/40"
                  >
                    <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <ChangelogKindBadge kind={e.kind} label={t(`kind.${e.kind}`)} />
                      <time dateTime={e.publishedAt}>{formatChangelogDate(locale, e.publishedAt)}</time>
                    </span>
                    <h3 lang={e.locale === locale ? undefined : e.locale} className="mt-2 flex items-start justify-between gap-2 text-lg font-bold leading-snug group-hover:text-primary">
                      {normalizeDashes(e.title)}
                      <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary" aria-hidden="true" />
                    </h3>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}

      <p className="mt-12 rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground">
        {t.rich('feedbackCta', {
          link: (chunks) => (
            <Link href="/feedback" className="font-semibold text-primary underline underline-offset-2 hover:no-underline">
              {chunks}
            </Link>
          )
        })}
      </p>
    </section>
  );
}
