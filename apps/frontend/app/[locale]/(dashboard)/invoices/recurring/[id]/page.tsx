import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AlertTriangle, ArrowLeft } from 'lucide-react';
import { getLocale, getTranslations } from 'next-intl/server';
import { Banner } from '@/components/banner';
import { Link } from '@/i18n/navigation';
import { ApiError, apiFetch } from '@/lib/api-client';
import { STATUS_BADGE_CLASSES } from '@/lib/invoice-ui';
import { fetchCanWrite } from '@/lib/tenant';
import { cn } from '@/lib/utils';
import { UUID } from '../../new/load';
import { formatRunDay, intervalLabel, STATUS_CLASSES } from '../labels';
import { loadRecurringFormData, requireRecurringSection } from '../load';
import { RecurringForm } from '../recurring-form';
import type { RecurringRun, RecurringSchedule } from '../types';
import { ScheduleActions } from './schedule-actions';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('recurring');
  return { title: t('title') };
}

/** One schedule: what it does, pause/resume/delete, the edit form and every invoice it made. */
export default async function RecurringDetailPage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  if (!UUID.test(id)) notFound();
  await requireRecurringSection();
  const t = await getTranslations('recurring');
  const tInv = await getTranslations('invoices');
  const locale = await getLocale();
  const schedule = await apiFetch<RecurringSchedule>(`/api/v1/recurring-invoices/${id}`).catch((error) => {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  });
  if (!schedule) notFound();
  const [runs, canEdit, form] = await Promise.all([
    apiFetch<RecurringRun[]>(`/api/v1/recurring-invoices/${id}/invoices`).catch(() => null),
    fetchCanWrite('recurring'),
    loadRecurringFormData()
  ]);
  const last = schedule.lastOutcome;

  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/invoices/recurring" className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" />
        {t('title')}
      </Link>
      <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-extrabold tracking-tight">{schedule.contactName ?? t('unknownContact')}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-semibold', STATUS_CLASSES[schedule.status])}>{t(`status.${schedule.status}`)}</span>
            <span>{intervalLabel(t, schedule.frequency, schedule.intervalCount)}</span>
            <span>·</span>
            <span>{t(`modeShort.${schedule.mode}`)}</span>
            {schedule.status === 'active' && (
              <>
                <span>·</span>
                <span>
                  {t('nextRun')}: {formatRunDay(schedule.nextRunDate, locale)}
                </span>
              </>
            )}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {schedule.maxRuns ? t('runsOf', { done: schedule.runsCount, max: schedule.maxRuns }) : t('runsDone', { done: schedule.runsCount })}
            {schedule.endDate ? ` · ${t('endsOn', { date: formatRunDay(schedule.endDate, locale) })}` : ''}
          </p>
        </div>
        {canEdit && <ScheduleActions id={schedule.id} status={schedule.status} />}
      </div>

      {last?.result === 'skipped' && (
        <Banner tone="warn" className="mt-4">
          {t('lastSkipped', { date: formatRunDay(last.runDate, locale) })}{' '}
          {last.reason && t.has(`skip.${last.reason}`) ? t(`skip.${last.reason}` as 'skip.no_email') : ''}
        </Banner>
      )}
      {schedule.mode === 'auto' && !schedule.contactHasEmail && (
        <Banner tone="warn" className="mt-4">
          {t('form.noEmail')}
        </Banner>
      )}

      {canEdit && <RecurringForm contacts={form.contacts} context={form.context} start={null} schedule={schedule} />}

      <section className="mt-8">
        <h2 className="text-lg font-bold">{t('history.title')}</h2>
        {runs === null ? (
          <Banner tone="err" className="mt-3">
            {t('loadError')}
          </Banner>
        ) : runs.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">{t('history.empty')}</p>
        ) : (
          <ul className="mt-3 divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
            {runs.map((r) => (
              <li key={r.id}>
                <Link href={`/invoices/${r.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 p-3 text-sm transition-colors hover:bg-accent/50">
                  <span className="w-28 tabular-nums text-muted-foreground">{formatRunDay(r.runDate, locale)}</span>
                  <span className="min-w-0 flex-1 font-semibold">{r.invoiceNumber ?? tInv('unnumbered')}</span>
                  {r.needsAttention && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-warning">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      {t('history.attention')}
                    </span>
                  )}
                  {r.sentAt && <span className="text-xs text-muted-foreground">{t('history.sent')}</span>}
                  <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-semibold', STATUS_BADGE_CLASSES[r.status] ?? STATUS_BADGE_CLASSES.draft)}>
                    {tInv.has(`status.${r.status}`) ? tInv(`status.${r.status}` as 'status.draft') : r.status}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
