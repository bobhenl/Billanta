import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { ChangelogEditor } from '@/components/admin-changelog';
import { Link } from '@/i18n/navigation';
import type { AdminChangelogEntry, AdminChangelogListItem } from '@/lib/admin-changelog';
import { platformAdminFetch } from '@/lib/platform-admin';
import { NOINDEX } from '@/lib/seo';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('adminChangelog');
  return { title: t('editTitle'), robots: NOINDEX };
}

/** Edit one row, or `new` (with `?series=` a translation of an existing change). */
export default async function AdminChangelogEntryPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ series?: string }>;
}) {
  const { id } = await params;
  const t = await getTranslations('adminChangelog');
  let entry: AdminChangelogEntry | null = null;
  let series: AdminChangelogListItem | null = null;
  if (id === 'new') {
    const key = (await searchParams).series;
    const rows = await platformAdminFetch<AdminChangelogListItem[]>('/changelog');
    series = key ? (rows.find((r) => r.seriesKey === key) ?? null) : null;
  } else {
    if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
    entry = await platformAdminFetch<AdminChangelogEntry>(`/changelog/${id}`);
  }

  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/admin/changelog" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {t('title')}
      </Link>
      <h1 className="mt-3 text-2xl font-extrabold tracking-tight">{entry ? t('editTitle') : t('new')}</h1>
      <div className="mt-6">
        <ChangelogEditor entry={entry} series={series ? { seriesKey: series.seriesKey, kind: series.kind, publishedAt: series.publishedAt } : null} />
      </div>
    </div>
  );
}
