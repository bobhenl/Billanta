'use client';

import { useState, useTransition } from 'react';
import { Building2, ChevronRight, CircleCheck, FilePlus2, ImagePlus, Landmark, ListChecks, UserPlus, type LucideIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from '@/components/toaster';
import { Link } from '@/i18n/navigation';
import type { FirstStep, FirstStepId } from '@/lib/first-steps';
import { buttonClass } from '@/lib/ui-classes';
import { cn } from '@/lib/utils';
import { saveDashboardConfig } from './actions';

const ICONS: Record<FirstStepId, LucideIcon> = {
  company: Building2,
  bank: Landmark,
  logo: ImagePlus,
  contact: UserPlus,
  invoice: FilePlus2
};

/**
 * "První kroky": a short checklist for a new company instead of a separate
 * tutorial. Steps tick from real data (see lib/first-steps.ts), so each row
 * is just a link to the place where the thing is done.
 */
export function FirstSteps({ steps }: { steps: FirstStep[] }) {
  const t = useTranslations('dashboard.firstSteps');
  const [hidden, setHidden] = useState(false);
  const [pending, start] = useTransition();
  const doneCount = steps.filter((s) => s.done).length;
  // The first open step is the one to do next; it gets the stronger look.
  const next = steps.find((s) => !s.done)?.id;

  // Saved per member with the rest of the dashboard layout, so it stays hidden on every device.
  const hide = () =>
    start(async () => {
      setHidden(true);
      const result = await saveDashboardConfig({ showFirstSteps: false });
      if (!result.ok) {
        setHidden(false);
        toast({ text: t('hideFailed'), tone: 'err' });
      }
    });

  if (hidden) return null;

  return (
    <section aria-labelledby="first-steps-title" className="mt-5 rounded-xl border border-border bg-card p-4 sm:mt-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="first-steps-title" className="flex items-center gap-2 font-bold">
            <ListChecks className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            {t('title')}
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">{t('progress', { done: doneCount, total: steps.length })}</p>
        </div>
        <button type="button" onClick={hide} disabled={pending} className={cn(buttonClass.ghost, 'shrink-0')}>
          {t('hide')}
        </button>
      </div>
      <div
        className="mt-3 h-1.5 overflow-hidden rounded-full bg-secondary"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={steps.length}
        aria-valuenow={doneCount}
        aria-label={t('progress', { done: doneCount, total: steps.length })}
      >
        <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
      </div>
      <ol className="mt-3 divide-y divide-border">
        {steps.map((step) => {
          const Icon = step.done ? CircleCheck : ICONS[step.id];
          return (
            <li key={step.id}>
              <Link
                href={step.href}
                className={cn('group -mx-2 flex items-center gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-secondary', step.done && 'text-muted-foreground')}
              >
                <Icon className={cn('h-5 w-5 shrink-0', step.done || step.id === next ? 'text-primary' : 'text-muted-foreground')} aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className={cn('block text-sm font-semibold', step.done && 'line-through decoration-muted-foreground/50')}>{t(`steps.${step.id}.title`)}</span>
                  {!step.done && <span className="block text-xs text-muted-foreground">{t(`steps.${step.id}.${step.hint ?? 'hint'}`)}</span>}
                </span>
                <span className="sr-only">{step.done ? t('done') : t('todo')}</span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
