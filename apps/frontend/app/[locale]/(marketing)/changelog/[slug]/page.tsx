import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { permanentRedirect } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { ChangelogArchiveNav, ChangelogEntries, quarterLabel } from '@/components/changelog-entries';
import { fetchChangelog, fetchChangelogLayout } from '@/lib/changelog';
import { CHANGELOG_PATH, pageLocales, QUARTER_SEGMENT, quarterPath, seriesOnPage, slugTarget, type ChangelogLayout } from '@/lib/changelog-pages';
import { publicPageMetadata, UNINDEXED_LOCALE } from '@/lib/seo';
import { SITE_NAME } from '@/lib/site';

type Params = { locale: string; slug: string };

/**
 * Two kinds of address share this segment:
 *
 *   /changelog/2026-q3   an archive quarter (lib/changelog-pages.ts)
 *   /changelog/<slug>    the old one-page-per-entry URL. It 308s to the page
 *                        that now shows the entry, at its anchor. These stay
 *                        the stable permalink: Discord posts and newsletters
 *                        link them, and they follow the entry when it moves
 *                        from /changelog into an archive.
 *
 * A quarter is only a page while it is an archive; a quarter still on the
 * main page, or one with no entries, is a 404, so no change is on two pages.
 */
function archiveOf(layout: ChangelogLayout, segment: string): string | null {
  return QUARTER_SEGMENT.test(segment) && layout.archives.includes(segment) ? segment : null;
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { locale, slug } = await params;
  const { rows, layout } = await fetchChangelogLayout();
  const quarter = archiveOf(layout, slug);
  if (!quarter) return {};
  const t = await getTranslations({ locale, namespace: 'changelog' });
  const period = await quarterLabel(locale, quarter);
  const path = quarterPath(quarter);
  const locales = pageLocales(rows, layout, path, routing.locales);
  const meta = publicPageMetadata({ locale, path, title: t('quarterSeoTitle', { period }), description: t('quarterLead', { period }), locales: locales.length ? locales : [locale] });
  // No own entry in this language, or fewer than MIN_ARCHIVE_SERIES changes: reachable, not indexed.
  return locales.includes(locale) ? meta : { ...meta, robots: UNINDEXED_LOCALE };
}

export default async function ChangelogSegmentPage({ params }: { params: Promise<Params> }) {
  const { locale, slug } = await params;
  const { rows, layout } = await fetchChangelogLayout();
  const quarter = archiveOf(layout, slug);
  if (!quarter) {
    const target = slugTarget(rows, layout, locale, slug);
    if (!target) notFound();
    // Old per-entry URL: 308 to the page and anchor that now hold the entry.
    return permanentRedirect({ href: target, locale });
  }
  setRequestLocale(locale);
  const t = await getTranslations('changelog');
  const period = await quarterLabel(locale, quarter);
  const path = quarterPath(quarter);
  const entries = await fetchChangelog(locale);

  return (
    <section className="container max-w-3xl py-12 sm:py-16">
      {/* Home > Changelog > Q3 2026: three rungs, so the row and the markup (one component, one gate). */}
      <Breadcrumbs
        locale={locale}
        label={t('breadcrumb')}
        crumbs={[
          [SITE_NAME, '/'],
          [t('title'), CHANGELOG_PATH],
          [period, path]
        ]}
      />
      <h1 className="mt-6 text-3xl font-extrabold tracking-tight sm:text-4xl">{t('quarterTitle', { period })}</h1>
      <p className="mt-3 max-w-2xl text-muted-foreground sm:text-lg">{t('quarterLead', { period })}</p>

      <ChangelogEntries locale={locale} entries={entries} layout={layout} keys={seriesOnPage(layout, path)} />
      <ChangelogArchiveNav locale={locale} layout={layout} current={path} />
    </section>
  );
}
