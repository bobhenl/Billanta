'use client';

import { useState } from 'react';
import { Landmark } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { TaxDeadlineKind } from '@faktur/cz-compliance';
import { InfoHint } from '@/components/info-hint';
import { toast } from '@/components/toaster';
import { setTaxDeadlineMuted } from '@/lib/tax-deadline-actions';
import { Toggle } from './notification-settings';

/**
 * Settings → Notifikace: which tax deadlines the company is reminded of
 * (dashboard card and weekly digest). Unlike the rest of the page this is
 * per company, not per member, so viewers only see it. The same switch sits
 * in the row menu of the dashboard card.
 */
export function TaxDeadlineMutes({ kinds, muted: initial, canEdit }: { kinds: TaxDeadlineKind[]; muted: string[]; canEdit: boolean }) {
  const t = useTranslations('settings.notifications.taxDeadlines');
  const tKinds = useTranslations('dashboard.taxDeadlines.kinds');
  const [muted, setMuted] = useState(initial);

  const toggle = (kind: TaxDeadlineKind) => {
    const mute = !muted.includes(kind);
    const before = muted;
    setMuted(mute ? [...muted, kind] : muted.filter((k) => k !== kind));
    void setTaxDeadlineMuted(kind, mute).then((r) => {
      if (r.ok) toast({ text: t('saved'), tone: 'ok' });
      else {
        setMuted(before);
        toast({ text: t('saveFailed'), tone: 'err' });
      }
    });
  };

  return (
    <section id="tax-deadlines" className="mt-6 scroll-mt-20 rounded-xl border border-border bg-card p-4 sm:p-5">
      <InfoHint hint={t('hint')}>
        <h2 className="flex items-center gap-2 font-bold">
          <Landmark className="h-4 w-4 text-primary" />
          {t('title')}
        </h2>
      </InfoHint>
      <p className="mt-1 text-sm text-muted-foreground">{canEdit ? t('description') : t('readOnly')}</p>
      <ul className="mt-3 divide-y divide-border/60">
        {kinds.map((kind) => (
          <li key={kind} className="flex items-center justify-between gap-3 py-2 text-sm">
            <span className="min-w-0">
              <span className="block">{tKinds(kind)}</span>
              {muted.includes(kind) && <span className="block text-xs text-muted-foreground">{t('mutedNote')}</span>}
            </span>
            {canEdit ? (
              <Toggle on={!muted.includes(kind)} onChange={() => toggle(kind)} label={`${tKinds(kind)} – ${t('remind')}`} />
            ) : (
              <span className="shrink-0 text-xs text-muted-foreground">{muted.includes(kind) ? t('off') : t('on')}</span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
