'use client';

import { useState, useTransition } from 'react';
import { RefreshCw } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from '@/components/toaster';
import { useRouter } from '@/i18n/navigation';
import { accountingError, type SyncSummary } from '@/lib/accounting';
import { buttonClass, inputClass } from '@/lib/ui-classes';
import { cn } from '@/lib/utils';
import { addLedgerAccount, disableAccounting, enableAccounting, lockAccountingPeriod, setLedgerAccountActive, syncLedger } from './actions';

type Result = { ok: true } | { ok: false; error: string };

/** Runs a server action, shows its error as a toast and refreshes the page on success. */
function useAction() {
  const t = useTranslations('accounting');
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = <R extends Result>(action: () => Promise<R>, onOk?: (r: Extract<R, { ok: true }>) => void) =>
    start(async () => {
      const result = await action();
      if (!result.ok) {
        toast({ text: t(`errors.${accountingError(result.error)}`), tone: 'err' });
        return;
      }
      onOk?.(result as Extract<R, { ok: true }>);
      router.refresh();
    });
  return { pending, run };
}

export function EnableAccountingButton() {
  const t = useTranslations('accounting');
  const { pending, run } = useAction();
  return (
    <button type="button" className={buttonClass.primary} disabled={pending} onClick={() => run(enableAccounting)}>
      {t('enable.button')}
    </button>
  );
}

export function DisableAccountingButton() {
  const t = useTranslations('accounting');
  const { pending, run } = useAction();
  return (
    <button
      type="button"
      className={buttonClass.ghost}
      disabled={pending}
      onClick={() => {
        if (window.confirm(t('disable.confirm'))) run(disableAccounting);
      }}
    >
      {t('disable.button')}
    </button>
  );
}

export function SyncButton() {
  const t = useTranslations('accounting');
  const { pending, run } = useAction();
  const [summary, setSummary] = useState<SyncSummary | null>(null);
  return (
    <div className="space-y-2">
      <button type="button" className={buttonClass.primary} disabled={pending} onClick={() => run(syncLedger, (r) => setSummary(r.data))}>
        <RefreshCw className={cn('h-4 w-4', pending && 'motion-safe:animate-spin')} aria-hidden="true" />
        {pending ? t('sync.running') : t('sync.button')}
      </button>
      {summary && (
        <div className="text-sm" role="status">
          <p>{t('sync.done', { posted: summary.posted, reversed: summary.reversed, unchanged: summary.unchanged })}</p>
          {summary.skipped.length > 0 && (
            <>
              <p className="mt-1 font-semibold">{t('sync.skipped', { count: summary.skipped.length })}</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-muted-foreground">
                {summary.skipped.slice(0, 50).map((s) => (
                  <li key={`${s.sourceType}:${s.sourceId}`}>
                    {t(`sources.${s.sourceType}` as 'sources.invoice')} {s.documentRef ?? ''}: {t(`reasons.${s.reason}`)}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export function LockForm({ lockedThrough }: { lockedThrough: string | null }) {
  const t = useTranslations('accounting');
  const { pending, run } = useAction();
  const [day, setDay] = useState('');
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (day && window.confirm(t('lock.confirm', { date: day }))) run(() => lockAccountingPeriod(day));
      }}
    >
      <label className="text-sm">
        <span className="mb-1 block text-muted-foreground">{t('lock.label')}</span>
        <input type="date" className={cn(inputClass, 'w-auto')} min={lockedThrough ?? undefined} value={day} onChange={(e) => setDay(e.target.value)} required />
      </label>
      <button type="submit" className={buttonClass.secondary} disabled={pending || !day}>
        {t('lock.button')}
      </button>
    </form>
  );
}

export function AddAccountForm() {
  const t = useTranslations('accounting');
  const { pending, run } = useAction();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(
          () => addLedgerAccount(code.trim(), name.trim()),
          () => {
            setCode('');
            setName('');
          }
        );
      }}
    >
      <label className="text-sm">
        <span className="mb-1 block text-muted-foreground">{t('accounts.code')}</span>
        <input className={cn(inputClass, 'w-32 font-mono')} placeholder="518.010" value={code} onChange={(e) => setCode(e.target.value)} pattern="[0-9]{3}\.[0-9A-Za-z]{1,12}" required />
      </label>
      <label className="min-w-[12rem] flex-1 text-sm">
        <span className="mb-1 block text-muted-foreground">{t('accounts.name')}</span>
        <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} maxLength={120} required />
      </label>
      <button type="submit" className={buttonClass.secondary} disabled={pending}>
        {t('accounts.add')}
      </button>
    </form>
  );
}

export function AccountActiveToggle({ id, active }: { id: string; active: boolean }) {
  const t = useTranslations('accounting');
  const { pending, run } = useAction();
  return (
    <button type="button" className={cn(buttonClass.ghost, 'px-2 py-1 text-xs')} disabled={pending} onClick={() => run(() => setLedgerAccountActive(id, !active))}>
      {active ? t('accounts.deactivate') : t('accounts.activate')}
    </button>
  );
}
