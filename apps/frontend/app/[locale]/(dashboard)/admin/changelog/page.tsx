import type { Metadata } from 'next';
import { Plus } from 'lucide-react';
import { getLocale, getTranslations } from 'next-intl/server';
import { ChangelogKindBadge } from '@/components/changelog-kind-badge';
import { InfoHint } from '@/components/info-hint';
import { Link } from '@/i18n/navigation';
import type { AdminChangelogListItem } from '@/lib/admin-changelog';
import { formatChangelogDate } from '@/lib/changelog';
import { platformAdminFetch } from '@/lib/platform-admin';
import { NOINDEX } from '@/lib/seo';
import { buttonClass } from '@/lib/ui-classes';
import { cn } from '@/lib/utils';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('adminChangelog');
  return { title: t('title'), robots: NOINDEX };
}

/** Billanta staff: every changelog entry, one row per language, grouped by the change it belongs to. */
export default async function AdminChangelogPage() {
  const t = await getTranslations('adminChangelog');
  const tKind = await getTranslations('whatsNew.kind');
  const locale = await getLocale();
  const rows = await platformAdminFetch<AdminChangelogListItem[]>('/changelog');
  const series = new Map<string, AdminChangelogListItem[]>();
  for (const r of rows) series.set(r.seriesKey, [...(series.get(r.seriesKey) ?? []), r]);

  return (
    <div className="mx-auto max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <InfoHint hint={t('description')}>
          <h1 className="text-2xl font-extrabold tracking-tight">{t('title')}</h1>
        </InfoHint>
        <Link href="/admin/changelog/new" className={buttonClass.primary}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t('new')}
        </Link>
      </div>

      {rows.length === 0 ? (
        <p className="mt-6 rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">{t('empty')}</p>
      ) : (
        <ul className="mt-6 space-y-3">
          {[...series.entries()].map(([key, list]) => (
            <li key={key} className="overflow-hidden rounded-xl border border-border bg-card">
              <p className="flex items-center gap-2 border-b border-border px-4 py-2 text-xs text-muted-foreground">
                <ChangelogKindBadge kind={list[0]!.kind} label={tKind(list[0]!.kind)} />
                <span className="font-mono">{key}</span>
                {list.some((r) => r.announcedAt) && <span>· {t('announced')}</span>}
                <Link href={`/admin/changelog/new?series=${encodeURIComponent(key)}`} className="ml-auto font-semibold text-primary hover:underline">
                  {t('addTranslation')}
                </Link>
              </p>
              <ul className="divide-y divide-border">
                {list.map((r) => (
                  <li key={r.id}>
                    <Link href={`/admin/changelog/${r.id}`} className="flex flex-col gap-1 px-4 py-2.5 transition-colors hover:bg-accent sm:flex-row sm:items-center sm:gap-3">
                      <span className="flex shrink-0 items-center gap-2">
                        <span
                          className={cn(
                            'rounded-full px-2 py-0.5 text-xs font-bold',
                            r.published ? 'bg-success/15 text-success' : 'bg-muted text-muted-foreground'
                          )}
                        >
                          {r.published ? t('published') : t('draft')}
                        </span>
                        <span className="text-xs font-bold uppercase text-muted-foreground">{r.locale}</span>
                      </span>
                      <span className="min-w-0 flex-1 truncate font-semibold">{r.title}</span>
                      {r.publishedAt && (
                        <time dateTime={r.publishedAt} className="shrink-0 text-xs text-muted-foreground">
                          {formatChangelogDate(locale, r.publishedAt)}
                        </time>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
