'use client';

import { useState } from 'react';
import { Loader2, ShieldCheck } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useStepUp } from '@/components/step-up';
import { useRouter } from '@/i18n/navigation';
import { buttonClass } from '@/lib/ui-classes';
import { checkAdminInsights } from './actions';

/** Shown instead of the data until the owner confirms with their code or password (backend `step_up_required`). */
export function InsightsStepUp() {
  const t = useTranslations('adminInsights.stepUp');
  const router = useRouter();
  const { withStepUp, stepUpDialog } = useStepUp();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function confirm() {
    setBusy(true);
    setFailed(false);
    const r = await withStepUp(checkAdminInsights);
    setBusy(false);
    if (r?.ok) router.refresh();
    else if (r) setFailed(true);
  }

  return (
    <div className="mt-6 rounded-xl border border-border bg-card p-6 text-center">
      <ShieldCheck className="mx-auto h-8 w-8 text-primary" aria-hidden="true" />
      <h2 className="mt-3 text-lg font-bold">{t('title')}</h2>
      <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">{t('text')}</p>
      {failed && (
        <p role="alert" className="mt-3 text-sm font-semibold text-destructive">
          {t('failed')}
        </p>
      )}
      <button type="button" onClick={confirm} disabled={busy} className={`${buttonClass.primary} mt-4`}>
        {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
        {t('button')}
      </button>
      {stepUpDialog}
    </div>
  );
}
