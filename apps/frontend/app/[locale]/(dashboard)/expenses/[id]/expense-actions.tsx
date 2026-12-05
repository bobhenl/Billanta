'use client';

import { useState, useTransition } from 'react';
import { BadgeCheck, CheckCircle2, Copy, Pencil, Trash2, Undo2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useActionError } from '@/lib/use-action-error';
import { Link, useRouter } from '@/i18n/navigation';
import { buttonClass, inputClass, Modal } from '@/components/modal';
import { toast } from '@/components/toaster';
import { useCanDo, useCanWrite } from '@/components/access-provider';
import { confirmExpense, deleteExpense, setExpensePaid, type ActionResult } from '../actions';

/** Toolbar of the expense detail (every action changes the expense, so none for a read-only member). */
export function ExpenseActions({ id, paid, needsReview = false }: { id: string; paid: boolean; needsReview?: boolean }) {
  const t = useTranslations('expenses.detail');
  const tLock = useTranslations('recordLock');
  const errorText = useActionError();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [dialog, setDialog] = useState<null | 'paid' | 'delete'>(null);
  const [paidAt, setPaidAt] = useState(() => new Date().toISOString().slice(0, 10));
  const canEdit = useCanWrite('expenses');
  // Settings → Team: paying is approving, and deleting is its own permission (the backend checks both).
  const canCreate = useCanDo('expenses.create');
  const canApprove = useCanDo('expenses.approve');
  const canDelete = useCanDo('expenses.delete');

  const act = (fn: () => Promise<ActionResult<unknown>>, okText: string, after?: () => void) =>
    startTransition(async () => {
      const result = await fn();
      setDialog(null);
      if (!result.ok) {
        toast({ text: result.error === 'record_read_only' ? tLock('errors.record_read_only') : errorText(result.error, t('actionFailed')), tone: 'err' });
        return;
      }
      toast({ text: okText, tone: 'ok' });
      if (after) after();
      else router.refresh();
    });

  if (!canEdit) return null;

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {/* Made from a bank payment and checked here: confirming needs no trip through the form. */}
        {needsReview && canCreate && (
          <button type="button" className={buttonClass.primary} disabled={pending} onClick={() => act(() => confirmExpense(id), t('done.confirmed'))}>
            <BadgeCheck className="h-4 w-4" />
            {t('confirm')}
          </button>
        )}
        {!canApprove ? null : paid ? (
          <button type="button" className={buttonClass.secondary} disabled={pending} onClick={() => act(() => setExpensePaid(id, null), t('done.unpaid'))}>
            <Undo2 className="h-4 w-4" />
            {t('markUnpaid')}
          </button>
        ) : (
          <button type="button" className={buttonClass.primary} disabled={pending} onClick={() => setDialog('paid')}>
            <CheckCircle2 className="h-4 w-4" />
            {t('markPaid')}
          </button>
        )}
        {canCreate && (
          <>
            <Link href={`/expenses/${id}/edit`} className={buttonClass.secondary}>
              <Pencil className="h-4 w-4" />
              {t('edit')}
            </Link>
            {/* Icon-only on phones, so the toolbar stays on one row at 375px. */}
            <Link href={`/expenses/new?from=${id}`} className={buttonClass.ghost} title={t('duplicate')} aria-label={t('duplicate')}>
              <Copy className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">{t('duplicate')}</span>
            </Link>
          </>
        )}
        {/* Kept apart from the everyday actions so it is not hit by mistake. */}
        {canDelete && (
          <button
            type="button"
            className={`${buttonClass.ghost} ml-auto hover:text-destructive sm:ml-2`}
            title={t('delete')}
            aria-label={t('delete')}
            onClick={() => setDialog('delete')}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">{t('delete')}</span>
          </button>
        )}
      </div>

      <Modal
        open={dialog === 'paid'}
        onClose={() => setDialog(null)}
        title={t('markPaid')}
        footer={
          <>
            <button type="button" className={buttonClass.secondary} onClick={() => setDialog(null)}>
              {t('back')}
            </button>
            <button type="button" className={buttonClass.primary} disabled={pending} onClick={() => act(() => setExpensePaid(id, paidAt), t('done.paid'))}>
              {t('markPaid')}
            </button>
          </>
        }
      >
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-muted-foreground">{t('paidAt')}</span>
          <input type="date" className={inputClass} value={paidAt} onChange={(e) => setPaidAt(e.target.value)} />
        </label>
      </Modal>

      <Modal
        open={dialog === 'delete'}
        onClose={() => setDialog(null)}
        title={t('deleteTitle')}
        footer={
          <>
            <button type="button" className={buttonClass.secondary} onClick={() => setDialog(null)}>
              {t('back')}
            </button>
            <button
              type="button"
              className={buttonClass.danger}
              disabled={pending}
              onClick={() => act(() => deleteExpense(id), t('done.deleted'), () => router.push('/expenses'))}
            >
              <Trash2 className="h-4 w-4" />
              {t('delete')}
            </button>
          </>
        }
      >
        <p className="text-muted-foreground">{t('deleteBody')}</p>
      </Modal>
    </>
  );
}
