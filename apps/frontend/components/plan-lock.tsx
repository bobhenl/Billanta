'use client';

import { Lock, PackageOpen } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { PaidPlanKey } from '@/lib/plan';
import type { PackKey } from '@/lib/plans';
import type { FeatureUsage, UsageMeter } from '@/lib/usage';
import { cn } from '@/lib/utils';

/** The one lock every plan-gated control shows: "From the Plus plan", linking to billing. */
export function PlanLock({ plan, className }: { plan: PaidPlanKey; className?: string }) {
  const t = useTranslations('planLimits');
  return (
    <Link
      href="/billing"
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-muted/60 px-2 py-0.5 text-xs font-semibold text-muted-foreground hover:border-primary hover:text-primary',
        className
      )}
    >
      <Lock className="h-3 w-3" aria-hidden="true" />
      {t('from', { plan: t(`plans.${plan}`) })}
    </Link>
  );
}

/** "Buy a pack", next to the upgrade lock: opens the pack on the billing page. */
export function BuyPackLink({ pack, className }: { pack: PackKey; className?: string }) {
  const t = useTranslations('planLimits');
  return (
    <Link
      href={`/billing?pack=${pack}#addons`}
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-full border border-primary/40 px-2 py-0.5 text-xs font-semibold text-primary hover:bg-primary/10',
        className
      )}
    >
      <PackageOpen className="h-3 w-3" aria-hidden="true" />
      {t('buyPack')}
    </Link>
  );
}

/** Lock plus what's left of the free try or of bought packs, or nothing when the plan includes the feature. */
export function FeatureBadge({ usage, className }: { usage: FeatureUsage | null | undefined; className?: string }) {
  const t = useTranslations('planLimits');
  if (!usage || usage.access === 'plan') return null;
  return (
    <span className={cn('inline-flex flex-wrap items-center gap-1.5', className)}>
      {usage.access === 'taste' && <span className="text-xs text-muted-foreground">{t('tasteLeft', { left: usage.tasteLeft ?? 0 })}</span>}
      {usage.access === 'pack' && <span className="text-xs text-muted-foreground">{t('packLeft', { left: usage.packLeft ?? 0 })}</span>}
      {usage.access === 'locked' && usage.pack && <BuyPackLink pack={usage.pack} />}
      <PlanLock plan={usage.plan} />
    </span>
  );
}

/** "7 of 10 documents this month" for a plan that caps them; nothing otherwise. */
export function DocumentsMeter({ meter, className }: { meter: UsageMeter | null | undefined; className?: string }) {
  const t = useTranslations('planLimits');
  if (!meter || meter.limit === null) return null;
  const packLeft = meter.packLeft ?? 0;
  const out = (meter.remaining ?? 0) <= 0 && packLeft <= 0;
  return (
    <p className={cn('flex flex-wrap items-center gap-2 text-sm', out ? 'text-destructive' : 'text-muted-foreground', className)}>
      <span>{t('documents', { used: meter.used, limit: meter.limit })}</span>
      {packLeft > 0 && <span>{t('packLeft', { left: packLeft })}</span>}
      {out && <BuyPackLink pack="documents" />}
      {out && <PlanLock plan="start" />}
    </p>
  );
}
