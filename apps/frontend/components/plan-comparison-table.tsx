import { Check, Minus, MoveHorizontal } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { CompareCopy } from '@/lib/pricing-country';

/** The pinned feature column; the edge line shows what scrolls under it. */
const STICKY = 'sticky left-0 z-[1] w-36 min-w-[9rem] shadow-[1px_0_0_hsl(var(--border))] sm:w-auto';

/**
 * The plan comparison table of /pricing, also opened in place on the
 * billing page. `groups` are already the rows true for one country
 * (comparisonGroupsFor). No hooks, so server and client pages both use it.
 * On a phone it scrolls sideways on its own with the feature column pinned,
 * and a fade plus a hint say there is more.
 */
export function PlanComparisonTable({
  copy,
  groups,
  plans,
  addonsHref = '#addons'
}: {
  copy: Pick<CompareCopy, 'feature' | 'yes' | 'no' | 'swipe'>;
  groups: CompareCopy['groups'];
  plans: { key: string; name: string; popular?: boolean }[];
  /** Where a row's "raise the limit" hint points. */
  addonsHref?: string;
}) {
  return (
    <>
      <p className="mt-4 flex items-center gap-1.5 text-xs text-muted-foreground md:hidden">
        <MoveHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        {copy.swipe}
      </p>
      <div className="relative mt-2 md:mt-4">
        <div className="overflow-x-auto rounded-2xl border border-border bg-card">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-border">
                <th scope="col" className={cn(STICKY, 'bg-card px-4 py-3 text-left font-semibold')}>
                  {copy.feature}
                </th>
                {plans.map((plan) => (
                  <th key={plan.key} scope="col" className={cn('px-3 py-3 text-center font-bold', plan.popular && 'text-primary')}>
                    {plan.name}
                  </th>
                ))}
              </tr>
            </thead>
            {groups.map((group) => (
              <tbody key={group.label}>
                <tr className="bg-muted/50">
                  <th
                    scope="colgroup"
                    colSpan={plans.length + 1}
                    className="sticky left-0 px-4 py-2 text-left text-xs font-bold uppercase tracking-wide text-muted-foreground"
                  >
                    {group.label}
                  </th>
                </tr>
                {group.rows.map((row) => (
                  <tr key={row.key} className="border-t border-border/60">
                    <th scope="row" className={cn(STICKY, 'bg-card px-4 py-2.5 text-left font-normal')}>
                      {row.label}
                      {row.hint && (
                        <a href={addonsHref} className="block text-xs text-primary hover:underline">
                          {row.hint}
                        </a>
                      )}
                    </th>
                    {row.cells.map((cell, i) => (
                      <td key={i} className={cn('px-3 py-2.5 text-center', plans[i]?.popular && 'bg-primary/[0.04]')}>
                        {cell === true ? (
                          <Check className="mx-auto h-4 w-4 text-primary" aria-label={copy.yes} />
                        ) : cell === false ? (
                          <Minus className="mx-auto h-4 w-4 text-muted-foreground/50" aria-label={copy.no} />
                        ) : (
                          <span className="text-xs font-medium sm:text-sm">{cell}</span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
        <div className="pointer-events-none absolute inset-y-px right-px w-10 rounded-r-2xl bg-gradient-to-l from-card to-transparent md:hidden" aria-hidden="true" />
      </div>
    </>
  );
}
