import type { Metadata } from 'next';
import { Rss } from 'lucide-react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import { ChangelogArchiveNav, ChangelogEntries } from '@/components/changelog-entries';
import { fetchChangelog, fetchChangelogLayout } from '@/lib/changelog';
import { CHANGELOG_PATH, pageLocales, seriesOnPage } from '@/lib/changelog-pages';
import { publicPageMetadata, UNINDEXED_LOCALE } from '@/lib/seo';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'changelog' });
  const { rows, layout } = await fetchChangelogLayout();
  const locales = pageLocales(rows, layout, CHANGELOG_PATH, routing.locales);
  const meta = publicPageMetadata({ locale, path: CHANGELOG_PATH, title: t('seoTitle'), description: t('lead'), locales: locales.length ? locales : [locale] });
  return {
    ...meta,
    // The changelog is for customers, not for search: short release notes rank
    // for nothing and only thin out the site. Reachable and followed, never indexed.
    robots: UNINDEXED_LOCALE,
    alternates: { ...meta.alternates, types: { 'application/rss+xml': `/${locale}/changelog/rss.xml` } }
  };
}

/**
 * What shipped in Billanta: the two newest quarters in full, grouped by
 * month, older quarters on /changelog/<yyyy-qN> (lib/changelog-pages.ts).
 * Entries live in the backend (`changelog_entries`); a language without its
 * own text for an entry shows the Czech, Slovak or English one. Only
 * published rows dated up to now come back from the API, which is how an
 * entry about something not live yet stays off the page until it ships.
 * No breadcrumb: Home > Changelog is two rungs.
 */
export default async function ChangelogPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('changelog');
  const [entries, { layout }] = await Promise.all([fetchChangelog(locale), fetchChangelogLayout()]);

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

      <ChangelogEntries locale={locale} entries={entries} layout={layout} keys={seriesOnPage(layout, CHANGELOG_PATH)} />
      <ChangelogArchiveNav locale={locale} layout={layout} current={CHANGELOG_PATH} />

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
