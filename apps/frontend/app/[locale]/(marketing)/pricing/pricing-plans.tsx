'use client';

import { useState } from 'react';
import { Check, ChevronDown, Gift, Minus, MoveHorizontal } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { buttonClass } from '@/lib/ui-classes';
import { cn } from '@/lib/utils';
import { transferPrice, type Plan, type PlanCurrency } from '@/lib/plans';
import { PricingAddons, type AddonsCopy } from './pricing-addons';

/** The card names the five things that decide a plan; the table below has the rest. */
const CARD_FEATURES = 5;

export type PlanCopy = { name: string; tagline: string; cta: string; features: string[] };

/** The pinned feature column of the comparison table; the edge line shows what scrolls under it. */
const STICKY = 'sticky left-0 z-[1] w-36 min-w-[9rem] shadow-[1px_0_0_hsl(var(--border))] sm:w-auto';

/** The comparison table, resolved on the server. */
export type CompareCopy = {
  title: string;
  feature: string;
  yes: string;
  no: string;
  /** Phone-only hint that the table scrolls sideways. */
  swipe: string;
  /** `hint`: a pack or add-on raises this row's limit; links to the add-ons section. */
  groups: { label: string; rows: { label: string; cells: (string | boolean)[]; hint?: string }[] }[];
};

type Labels = {
  yearly: string;
  monthly: string;
  yearlySave: string;
  period: string;
  currency: string;
  perMonth: string;
  /** Contains `{total}`, replaced with the formatted yearly sum. */
  billedYearly: string;
  billedMonthly: string;
  forever: string;
  popular: string;
  /** What Free includes and what it lets you try once. */
  limitsNote: string;
  aiCreditNote: string;
  /** Further one-line notes under the cards (trial terms, VAT). */
  notes: string[];
  /** Contains `{price}`, replaced with the per-month bank-transfer price. */
  transferPrice: string;
};

/**
 * The plan cards with the two switches above them (billing period, currency).
 * The server page passes every string in, so this ships no message catalog.
 * Every card links to signup; the chosen plan rides along as `?plan=` for
 * when checkout exists.
 */
export function PricingPlans({
  plans,
  copy,
  labels,
  locale,
  initialCurrency,
  comparison,
  addons,
  trial
}: {
  plans: Plan[];
  copy: Record<string, PlanCopy>;
  labels: Labels;
  locale: string;
  initialCurrency: PlanCurrency;
  comparison: CompareCopy;
  /** Packs and recurring add-ons, priced in the currency the switch shows. */
  addons: AddonsCopy;
  /** The plan every new company tries for free, with its card line; null when the trial is off. */
  trial: { plan: string; label: string } | null;
}) {
  const [yearly, setYearly] = useState(true);
  const [currency, setCurrency] = useState<PlanCurrency>(initialCurrency);

  const money = (value: number) =>
    new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
      maximumFractionDigits: 2
    }).format(value);

  return (
    <>
      {/* Tighter on a phone so both switches stay on one row instead of stacking. */}
      <div className="mt-6 flex flex-wrap items-center gap-2 sm:gap-3">
        <Segmented
          label={labels.period}
          value={yearly ? 'y' : 'm'}
          onChange={(v) => setYearly(v === 'y')}
          options={[
            { value: 'y', label: labels.yearly, badge: labels.yearlySave },
            { value: 'm', label: labels.monthly }
          ]}
        />
        <Segmented
          label={labels.currency}
          value={currency}
          onChange={(v) => setCurrency(v as PlanCurrency)}
          options={[
            { value: 'CZK', label: 'Kč' },
            { value: 'EUR', label: '€' }
          ]}
        />
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {plans.map((plan) => {
          const text = copy[plan.key];
          if (!text) return null;
          const price = plan.price[currency];
          const shown = yearly ? price.yearly : price.monthly;
          const free = price.monthly === 0;
          return (
            <article
              key={plan.key}
              className={cn(
                'relative flex flex-col rounded-2xl border bg-card p-5',
                plan.popular ? 'border-primary shadow-md ring-1 ring-primary/30' : 'border-border'
              )}
            >
              {plan.popular && (
                <span className="absolute -top-2.5 left-5 rounded-full bg-primary px-2.5 py-0.5 text-[11px] font-bold text-primary-foreground">
                  {labels.popular}
                </span>
              )}
              <h2 className="text-base font-bold">{text.name}</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">{text.tagline}</p>
              <p className="mt-4 flex items-baseline gap-1">
                <span className="text-3xl font-extrabold tracking-tight">{money(shown)}</span>
                <span className="text-sm text-muted-foreground">{free ? labels.forever : labels.perMonth}</span>
              </p>
              {/* Empty lines keep the prices of side-by-side cards level; a phone stacks them, so they need no room there. */}
              <p className={cn('mt-0.5 h-4 text-xs text-muted-foreground', free && 'hidden sm:block')}>
                {free ? '' : yearly ? labels.billedYearly.replace('{total}', money(price.yearly * 12)) : labels.billedMonthly}
              </p>
              {/* The headline is the card price; transfer is CZK-only, so the
                  dearer line only shows next to koruna prices. */}
              <p className={cn('mt-0.5 h-4 text-xs text-muted-foreground', (free || currency !== 'CZK') && 'hidden sm:block')}>
                {free || currency !== 'CZK' ? '' : labels.transferPrice.replace('{price}', money(transferPrice(shown, currency)))}
              </p>
              <ul className="mt-4 flex-1 space-y-1.5 text-sm">
                {text.features.slice(0, CARD_FEATURES).map((feature) => (
                  <li key={feature} className="flex items-start gap-2">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>
              <Link
                href={free ? '/signup' : `/signup?plan=${plan.key}`}
                className={cn(plan.popular ? buttonClass.primary : buttonClass.secondary, 'mt-5 px-5 py-2.5')}
              >
                {text.cta}
              </Link>
              {trial?.plan === plan.key && (
                <p className="mt-2 flex items-center justify-center gap-1.5 text-xs font-semibold text-primary">
                  <Gift className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {trial.label}
                </p>
              )}
            </article>
          );
        })}
      </div>

      <ul className="mt-4 max-w-3xl space-y-1 text-sm text-muted-foreground">
        {[labels.limitsNote, labels.aiCreditNote, ...labels.notes].map((note) => (
          <li key={note}>{note}</li>
        ))}
      </ul>

      {/* Closed by default: most visitors decide from the cards. The table stays
          in the DOM, so it is still crawlable and one tap away. */}
      <details className="group mt-10">
        <summary className="inline-flex cursor-pointer list-none items-center gap-2 text-xl font-bold tracking-tight [&::-webkit-details-marker]:hidden">
          {comparison.title}
          <ChevronDown className="h-5 w-5 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
        </summary>
        {/* Scrolls sideways on its own on a phone; the feature column stays put
            (narrower there, so more than one plan fits beside it) and a fade on the right
            edge plus a hint say there is more. */}
        <p className="mt-4 flex items-center gap-1.5 text-xs text-muted-foreground md:hidden">
          <MoveHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {comparison.swipe}
        </p>
        <div className="relative mt-2 md:mt-4">
          <div className="overflow-x-auto rounded-2xl border border-border bg-card">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th scope="col" className={cn(STICKY, 'bg-card px-4 py-3 text-left font-semibold')}>
                    {comparison.feature}
                  </th>
                  {plans.map((plan) => (
                    <th
                      key={plan.key}
                      scope="col"
                      className={cn('px-3 py-3 text-center font-bold', plan.popular && 'text-primary')}
                    >
                      {copy[plan.key]?.name}
                    </th>
                  ))}
                </tr>
              </thead>
              {comparison.groups.map((group) => (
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
                    <tr key={row.label} className="border-t border-border/60">
                      <th scope="row" className={cn(STICKY, 'bg-card px-4 py-2.5 text-left font-normal')}>
                        {row.label}
                        {row.hint && (
                          <a href="#addons" className="block text-xs text-primary hover:underline">
                            {row.hint}
                          </a>
                        )}
                      </th>
                      {row.cells.map((cell, i) => (
                        <td key={i} className={cn('px-3 py-2.5 text-center', plans[i]?.popular && 'bg-primary/[0.04]')}>
                          {cell === true ? (
                            <Check className="mx-auto h-4 w-4 text-primary" aria-label={comparison.yes} />
                          ) : cell === false ? (
                            <Minus className="mx-auto h-4 w-4 text-muted-foreground/50" aria-label={comparison.no} />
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
      </details>

      <PricingAddons copy={addons} currency={currency} money={money} />
    </>
  );
}

function Segmented({
  label,
  value,
  onChange,
  options
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string; badge?: string }[];
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-full border border-border bg-card p-0.5 text-sm">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 font-semibold transition-colors sm:px-3',
            value === option.value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          {option.label}
          {option.badge && (
            <span
              className={cn(
                'rounded-full px-1.5 py-px text-[10px] font-bold',
                value === option.value ? 'bg-primary-foreground/20' : 'bg-accent text-primary'
              )}
            >
              {option.badge}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}
