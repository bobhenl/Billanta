'use client';

import { useState, useTransition } from 'react';
import { Pause, Play, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { buttonClass, ConfirmModal } from '@/components/modal';
import { toast } from '@/components/toaster';
import { useRouter } from '@/i18n/navigation';
import { useActionError } from '@/lib/use-action-error';
import { deleteRecurring, pauseRecurring, resumeRecurring } from '../actions';
import type { ScheduleStatus } from '../types';

/** Pause or resume (missed periods are skipped, not made up) and delete. */
export function ScheduleActions({ id, status }: { id: string; status: ScheduleStatus }) {
  const t = useTranslations('recurring');
  const router = useRouter();
  const actionError = useActionError();
  const [busy, start] = useTransition();
  const [confirmDelete, setConfirmDelete] = useState(false);

  const fail = (error: string) =>
    toast({ text: t.has(`errors.${error}`) ? t(`errors.${error}` as 'errors.schedule_ended') : actionError(error, t('errors.generic')), tone: 'err' });

  const toggle = () =>
    start(async () => {
      const result = status === 'active' ? await pauseRecurring(id) : await resumeRecurring(id);
      if (!result.ok) return fail(result.error);
      toast({ text: status === 'active' ? t('actions.paused') : t('actions.resumed'), tone: 'ok' });
      router.refresh();
    });

  const remove = () =>
    start(async () => {
      const result = await deleteRecurring(id);
      if (!result.ok) return fail(result.error);
      setConfirmDelete(false);
      toast({ text: t('actions.deleted'), tone: 'ok' });
      router.push('/invoices/recurring');
    });

  return (
    <div className="flex flex-wrap gap-2">
      {status !== 'ended' && (
        <button type="button" className={buttonClass.secondary} disabled={busy} onClick={toggle}>
          {status === 'active' ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          {status === 'active' ? t('actions.pause') : t('actions.resume')}
        </button>
      )}
      <button type="button" className={buttonClass.secondary} disabled={busy} onClick={() => setConfirmDelete(true)}>
        <Trash2 className="h-4 w-4" />
        {t('actions.delete')}
      </button>
      <ConfirmModal
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={remove}
        title={t('actions.deleteTitle')}
        body={t('actions.deleteBody')}
        confirmLabel={t('actions.delete')}
        backLabel={t('actions.back')}
        pending={busy}
        danger
      />
    </div>
  );
}
