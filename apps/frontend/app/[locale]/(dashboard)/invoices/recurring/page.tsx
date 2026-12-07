import type { Metadata } from 'next';
import { ArrowLeft, Lock, Plus, Repeat } from 'lucide-react';
import { getLocale, getTranslations } from 'next-intl/server';
import { Banner } from '@/components/banner';
import { EmptyState } from '@/components/empty-state';
import { InfoHint } from '@/components/info-hint';
import { Link } from '@/i18n/navigation';
import { apiFetch } from '@/lib/api-client';
import { fetchCanWrite } from '@/lib/tenant';
import { buttonClass } from '@/lib/ui-classes';
import { cn } from '@/lib/utils';
import { requireRecurringSection } from './load';
import { formatRunDay, intervalLabel, STATUS_CLASSES } from './labels';
import type { RecurringSchedule } from './types';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('recurring');
  return { title: t('title') };
}

/** The company's recurring invoices: who, how much, how often, when next and whether it runs. */
export default async function RecurringListPage() {
  await requireRecurringSection();
  const t = await getTranslations('recurring');
  const tInv = await getTranslations('invoices');
  const locale = await getLocale();
  const canEdit = await fetchCanWrite('recurring');
  let loadError = false;
  const schedules = await apiFetch<RecurringSchedule[]>('/api/v1/recurring-invoices').catch(() => {
    loadError = true;
    return [] as RecurringSchedule[];
  });

  return (
    <div className="mx-auto max-w-6xl">
      <Link href="/invoices" className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" />
        {tInv('title')}
      </Link>
      <div className="mt-3 flex items-start justify-between gap-3">
        <InfoHint hint={t('lead')} className="min-w-0">
          <h1 className="text-2xl font-extrabold tracking-tight">{t('title')}</h1>
        </InfoHint>
        {canEdit && (
          <Link href="/invoices/recurring/new" className={cn(buttonClass.primary, 'shrink-0')}>
            <Plus className="h-4 w-4" />
            {t('new')}
          </Link>
        )}
      </div>
      {loadError && (
        <Banner tone="err" className="mt-4">
          {t('loadError')}
        </Banner>
      )}
      {schedules.length === 0 && !loadError ? (
        <EmptyState
          icon={Repeat}
          title={t('empty.title')}
          hint={t('empty.hint')}
          className="mt-6"
          action={
            canEdit ? (
              <Link href="/invoices/recurring/new" className={buttonClass.primary}>
                <Plus className="h-4 w-4" />
                {t('new')}
              </Link>
            ) : undefined
          }
        />
      ) : (
        <ul className="mt-6 divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {schedules.map((s) => {
            const money = new Intl.NumberFormat(locale, { style: 'currency', currency: s.currency });
            return (
              <li key={s.id}>
                <Link href={`/invoices/recurring/${s.id}`} className="grid gap-2 p-4 transition-colors hover:bg-accent/50 sm:grid-cols-[1fr_auto_auto_auto_auto] sm:items-center sm:gap-6">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{s.contactName ?? t('unknownContact')}</span>
                    <span className="block text-xs text-muted-foreground">{t(`modeShort.${s.mode}`)}</span>
                  </span>
                  <span className="text-sm font-semibold tabular-nums sm:text-right">
                    {s.total == null ? (
                      <span className="inline-flex items-center gap-1 text-muted-foreground" title={t('sealedTotal')}>
                        <Lock className="h-3.5 w-3.5" />
                        {t('sealedTotal')}
                      </span>
                    ) : (
                      money.format(Number(s.total))
                    )}
                  </span>
                  <span className="text-sm text-muted-foreground">{intervalLabel(t, s.frequency, s.intervalCount)}</span>
                  <span className="text-sm tabular-nums">
                    <span className="text-muted-foreground sm:hidden">{t('nextRun')}: </span>
                    {s.status === 'active' ? formatRunDay(s.nextRunDate, locale) : '–'}
                  </span>
                  <span className={cn('w-fit rounded-full px-2.5 py-0.5 text-xs font-semibold', STATUS_CLASSES[s.status])}>{t(`status.${s.status}`)}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
