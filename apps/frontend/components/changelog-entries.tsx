import { getTranslations } from 'next-intl/server';
import { BlogMarkdown, normalizeDashes } from '@/components/blog-markdown';
import { ChangelogKindBadge } from '@/components/changelog-kind-badge';
import { Link } from '@/i18n/navigation';
import { formatChangelogDate, formatMonth, groupByMonth, type ChangelogEntry } from '@/lib/changelog';
import { CHANGELOG_PATH, QUARTER_SEGMENT, quarterPath, type ChangelogLayout } from '@/lib/changelog-pages';

/** "Q3 2026" in the visitor's language, from a `2026-q3` segment. */
export async function quarterLabel(locale: string, quarter: string): Promise<string> {
  const t = await getTranslations({ locale, namespace: 'changelog' });
  const [, year, q] = QUARTER_SEGMENT.exec(quarter) ?? [];
  return t('quarter', { year: year ?? '', quarter: q ?? '' });
}

/**
 * The entries of one changelog page in full, grouped by month, newest
 * first. Each entry is an <article> whose id is its series key, the anchor
 * old /changelog/<slug> URLs redirect to. `keys` picks the page's changes;
 * they are grouped and ordered by their series date (the first time any
 * language of the change came out), the date shown is this row's own.
 */
export async function ChangelogEntries({ locale, entries, layout, keys }: { locale: string; entries: ChangelogEntry[]; layout: ChangelogLayout; keys: Set<string> }) {
  const t = await getTranslations({ locale, namespace: 'changelog' });
  const shown = entries
    .filter((e) => keys.has(e.seriesKey))
    .map((entry) => ({ entry, publishedAt: layout.dates.get(entry.seriesKey) ?? entry.publishedAt }))
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  if (shown.length === 0) {
    return <p className="mt-8 rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">{t('empty')}</p>;
  }
  const fallback = shown.some(({ entry }) => entry.locale !== locale);

  return (
    <>
      {fallback && <p className="mt-6 rounded-lg border border-border bg-muted/50 px-3 py-2 text-sm text-muted-foreground">{t('fallbackSome')}</p>}
      {groupByMonth(shown).map((g) => (
        <section key={g.month} className="mt-10" aria-labelledby={`m-${g.month}`}>
          <h2 id={`m-${g.month}`} className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            {formatMonth(locale, g.month)}
          </h2>
          <div className="mt-3 space-y-4">
            {g.entries.map(({ entry: e }) => (
              <article key={e.seriesKey} id={e.seriesKey} className="scroll-mt-24 rounded-xl border border-border bg-card p-5 sm:p-6" lang={e.locale === locale ? undefined : e.locale}>
                <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground" lang={locale}>
                  <ChangelogKindBadge kind={e.kind} label={t(`kind.${e.kind}`)} />
                  <time dateTime={e.publishedAt}>{formatChangelogDate(locale, e.publishedAt)}</time>
                </p>
                <h3 className="group mt-2 text-lg font-bold leading-snug sm:text-xl">
                  {normalizeDashes(e.title)}{' '}
                  {/* A plain fragment link, so a reader can copy the address of one entry. */}
                  <a href={`#${e.seriesKey}`} className="text-muted-foreground no-underline opacity-60 hover:text-primary hover:opacity-100" aria-label={t('entryLink')} lang={locale}>
                    #
                  </a>
                </h3>
                <div className="mt-3 text-[15px]">
                  <BlogMarkdown body={e.body} idPrefix={`${e.seriesKey}-h`} />
                </div>
              </article>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}

/** Links to the other changelog pages: the latest one and every archive quarter, the current page as text. */
export async function ChangelogArchiveNav({ locale, layout, current }: { locale: string; layout: ChangelogLayout; current: string }) {
  if (layout.archives.length === 0) return null;
  const t = await getTranslations({ locale, namespace: 'changelog' });
  const counts = new Map<string, number>();
  for (const path of layout.pageOf.values()) counts.set(path, (counts.get(path) ?? 0) + 1);
  const pages: [string, string][] = [
    [CHANGELOG_PATH, t('latestLink')],
    ...(await Promise.all(layout.archives.map(async (q): Promise<[string, string]> => [quarterPath(q), await quarterLabel(locale, q)])))
  ];
  return (
    <nav aria-label={t('archiveTitle')} className="mt-12 rounded-xl border border-border bg-card p-5">
      <h2 className="text-sm font-bold">{t('archiveTitle')}</h2>
      <ul className="mt-3 flex flex-wrap gap-2 text-sm">
        {pages.map(([path, label]) => (
          <li key={path}>
            {path === current ? (
              <span aria-current="page" className="inline-block rounded-full bg-primary/10 px-3 py-1 font-semibold text-primary">
                {label}
              </span>
            ) : (
              <Link href={path} className="inline-block rounded-full border border-border px-3 py-1 font-medium hover:border-primary/40 hover:text-primary">
                {label}
                {path !== CHANGELOG_PATH && <span className="ml-1 text-muted-foreground">({counts.get(path) ?? 0})</span>}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}
