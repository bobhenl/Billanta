'use client';

import { useState, useTransition } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { deleteFeedback, reviewFeedback, setFeedbackStatus } from '@/app/[locale]/(dashboard)/admin/feedback/actions';
import { buttonClass, inputClass } from '@/components/modal';
import { useStepUp } from '@/components/step-up';
import { toast } from '@/components/toaster';
import { useRouter } from '@/i18n/navigation';
import { intlLocale } from '@/i18n/locales';
import { FEEDBACK_STATUSES, FEEDBACK_STATUS_TONE, type AdminFeedbackItem, type FeedbackReview, type FeedbackStatus } from '@/lib/feedback';
import { cn } from '@/lib/utils';

const REVIEW_TONE: Record<FeedbackReview, string> = {
  pending: 'bg-warning/15 text-warning',
  approved: 'bg-success/15 text-success',
  rejected: 'bg-muted text-muted-foreground'
};

/** Staff list of feedback items with the private fields (author e-mail, page) the public board never gets. */
export function FeedbackModeration({ items }: { items: AdminFeedbackItem[] }) {
  return (
    <ul className="mt-6 space-y-3">
      {items.map((item) => (
        <FeedbackRow key={item.id} item={item} />
      ))}
    </ul>
  );
}

function FeedbackRow({ item }: { item: AdminFeedbackItem }) {
  const t = useTranslations('adminFeedback');
  const tStatus = useTranslations('feedback.status');
  const tKind = useTranslations('feedback.kind');
  const locale = useLocale();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState<FeedbackStatus>(item.status);
  const [note, setNote] = useState(item.adminNote ?? '');
  // Moderation decides what the public board shows, so it asks for a fresh 2FA/password check.
  const { withStepUp, stepUpDialog } = useStepUp();

  const fail = () => toast({ text: t('errors.generic'), tone: 'err' });

  const review = (r: FeedbackReview) =>
    startTransition(async () => {
      const res = await withStepUp(() => reviewFeedback(item.id, r));
      if (!res) return;
      if (!res.ok) return fail();
      toast({ text: t(`reviewed.${r}`), tone: 'ok' });
      router.refresh();
    });

  const saveStatus = () =>
    startTransition(async () => {
      const res = await withStepUp(() => setFeedbackStatus(item.id, status, note.trim() || null));
      if (!res) return;
      if (!res.ok) return fail();
      toast({ text: res.data.mailed ? t('statusSavedMailed') : t('statusSaved'), tone: 'ok' });
      router.refresh();
    });

  const remove = () => {
    if (!window.confirm(t('deleteConfirm'))) return;
    startTransition(async () => {
      const res = await withStepUp(() => deleteFeedback(item.id));
      if (!res) return;
      if (!res.ok) return fail();
      toast({ text: t('deleted'), tone: 'ok' });
      router.refresh();
    });
  };

  const created = new Intl.DateTimeFormat(intlLocale(locale), { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(item.createdAt));
  return (
    <li className="rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className={cn('rounded-full px-2 py-0.5 font-bold', REVIEW_TONE[item.review])}>{t(`filters.${item.review}`)}</span>
        <span className="rounded-full bg-muted px-2 py-0.5 font-semibold">{tKind(item.kind)}</span>
        <span className={cn('rounded-full px-2 py-0.5 font-semibold', FEEDBACK_STATUS_TONE[item.status])}>{tStatus(item.status)}</span>
        <span className="text-muted-foreground">{t('votes', { n: item.votes })}</span>
        <time dateTime={item.createdAt} className="ml-auto text-muted-foreground">
          {created}
        </time>
      </div>
      <h2 className="mt-2 font-semibold">{item.subject}</h2>
      <p className="mt-1 whitespace-pre-line break-words text-sm text-muted-foreground">{item.body}</p>
      <dl className="mt-3 grid gap-x-4 gap-y-1 text-xs sm:grid-cols-[auto_1fr]">
        <dt className="font-semibold">{t('author')}</dt>
        <dd className="break-all">
          {item.email} · {item.locale}
        </dd>
        {item.pageUrl && (
          <>
            <dt className="font-semibold">{t('page')}</dt>
            <dd className="break-all font-mono">{item.pageUrl}</dd>
          </>
        )}
        {item.mailedStatus && (
          <>
            <dt className="font-semibold">{t('mailed')}</dt>
            <dd>{tStatus(item.mailedStatus as FeedbackStatus)}</dd>
          </>
        )}
      </dl>

      <div className="mt-4 flex flex-wrap gap-2 border-t border-border pt-3">
        {item.review !== 'approved' && (
          <button type="button" onClick={() => review('approved')} disabled={pending} className={buttonClass.primary}>
            {item.kind === 'bug' ? t('accept') : t('approve')}
          </button>
        )}
        {item.review !== 'rejected' && (
          <button type="button" onClick={() => review('rejected')} disabled={pending} className={buttonClass.secondary}>
            {t('reject')}
          </button>
        )}
        <button type="button" onClick={remove} disabled={pending} className={cn(buttonClass.ghost, 'ml-auto text-destructive')}>
          {t('delete')}
        </button>
      </div>
      {item.kind === 'bug' && <p className="mt-2 text-xs text-muted-foreground">{t('bugPrivate')}</p>}

      <div className="mt-3 grid gap-2 sm:grid-cols-[10rem_1fr_auto] sm:items-end">
        <label className="block text-xs font-medium">
          {t('status')}
          <select value={status} onChange={(e) => setStatus(e.target.value as FeedbackStatus)} className={cn(inputClass, 'mt-1')}>
            {FEEDBACK_STATUSES.map((s) => (
              <option key={s} value={s}>
                {tStatus(s)}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-xs font-medium">
          {t('note')}
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} className={cn(inputClass, 'mt-1')} />
        </label>
        <button type="button" onClick={saveStatus} disabled={pending} className={buttonClass.secondary}>
          {t('saveStatus')}
        </button>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">{t('mailHint')}</p>
      {stepUpDialog}
    </li>
  );
}
