'use client';

import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { ArrowRight, Building2, Check, CreditCard, Loader2, Wallet } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { buttonClass } from '@/components/modal';
import { toast } from '@/components/toaster';
import { Link } from '@/i18n/navigation';
import type { PaidPlanKey } from '@/lib/plan';
import { cn } from '@/lib/utils';
import { requestBankTransfer, startCheckout } from './actions';
import type { BillingStatus } from './billing-panel';

type Interval = 'month' | 'year';
type Method = 'card' | 'once' | 'transfer';
type ActResult = { ok: true; data: { url?: string } } | { ok: false; error: string };

const PAID: PaidPlanKey[] = ['start', 'plus', 'business'];
const METHODS: Method[] = ['card', 'once', 'transfer'];

/**
 * The plan picker: how to pay (card subscription, one period by card,
 * bank transfer), then the plan, then one button. Every price and button
 * follows the chosen method, interval and currency; a card option whose
 * Paddle price is not configured (`card.priceKeys`) is not offered.
 */
export function PlanChooser({
  status,
  locale,
  readOnly,
  pending,
  busy,
  act,
  highlights
}: {
  status: BillingStatus;
  /** A few lines per plan, translated on the server (the pricing namespace stays server-only). */
  highlights: Record<PaidPlanKey, string[]>;
  locale: string;
  readOnly: boolean;
  pending: boolean;
  busy: string | null;
  act: (id: string, fn: () => Promise<ActResult>, onOk?: () => void) => void;
}) {
  const t = useTranslations('billing');
  const format = useFormatter();
  const money = (minor: number, cur: string) => format.number(minor / 100, { style: 'currency', currency: cur });
  const planName = (key: string) => t(`planNames.${key}`);

  const currencies = Object.keys(status.prices.plus);
  const [interval, setInterval] = useState<Interval>('year');
  // The currency of the company's registered country (the backend picks it); outside the EU/EEA with
  // country prices on it is the only one offered, so koruna may be missing even in Czech.
  const [currency, setCurrency] = useState<string>(() => {
    const wanted = status.defaultCurrency ?? (locale === 'cs' ? 'CZK' : 'EUR');
    return currencies.includes(wanted) ? wanted : (currencies[0] ?? 'EUR');
  });
  const ownPlan = status.plan.paidPlan && status.plan.paidPlan !== 'free' ? status.plan.paidPlan : null;
  const [picked, setPicked] = useState<PaidPlanKey>(ownPlan ?? 'plus');
  const [wantedMethod, setMethod] = useState<Method>('card');

  // Null (Stripe, or an older backend) prices everything; Paddle sells only what has a price id.
  const keys = status.card.priceKeys ?? null;
  const has = (key: string) => keys === null || keys.includes(key);
  const paddle = status.card.provider === 'paddle';
  const offersOnce = paddle && keys !== null && keys.some((k) => k.startsWith('plan_once.'));
  const shown = METHODS.filter((m) => (m === 'once' ? offersOnce : m === 'transfer' ? status.bankTransfer.enabled : true));

  const planOk = (m: Method, plan: PaidPlanKey): boolean => {
    if (m === 'transfer') return status.bankTransfer.enabled && currency === 'CZK';
    if (!status.card.enabled) return false;
    if (m === 'once') return offersOnce && has(`plan_once.${plan}.${interval}.${currency}`);
    return has(`${plan}.${interval}.${currency}`);
  };
  const methodOk = (m: Method) => PAID.some((p) => planOk(m, p));
  // A method that does not exist in this currency falls back to one that does, and back again.
  const method: Method = methodOk(wantedMethod) ? wantedMethod : (shown.find(methodOk) ?? wantedMethod);
  const canBuy = planOk(method, picked);

  const priceOf = (plan: PaidPlanKey) => {
    const list = method === 'transfer' ? status.transferPrices[plan][currency] : status.prices[plan][currency];
    const p = list ?? { monthly: 0, yearly: 0 };
    return { perMonth: interval === 'year' ? p.yearly : p.monthly, total: interval === 'year' ? p.yearly * 12 : p.monthly };
  };

  const methodNote = (m: Method): string | null => {
    if (methodOk(m)) return null;
    if (m === 'transfer') return t('choose.methods.czkOnly');
    return status.card.enabled ? t('choose.methods.notInCurrency') : t('choose.cardUnavailable');
  };

  const buy = () => {
    if (method === 'transfer') {
      act(`bank-${picked}`, () => requestBankTransfer(picked, interval === 'year' ? 12 : 1), () => toast({ text: t('transfer.created'), tone: 'ok' }));
    } else {
      act(`card-${picked}`, () => startCheckout(picked, interval, currency, method === 'once'));
    }
  };

  const terms: string[] = [];
  if (method === 'card') terms.push(t(interval === 'year' ? 'terms.renewYearly' : 'terms.renewMonthly'), t('terms.cancel'));
  if (method === 'once') terms.push(t('terms.once'));
  if (method !== 'transfer') terms.push(t('terms.methods'));
  if (method === 'transfer') terms.push(t(interval === 'year' ? 'terms.transfer' : 'terms.transferMonthly', { percent: status.transferSurchargePercent }));
  terms.push(t('terms.vat'));

  const CtaIcon = method === 'transfer' ? Building2 : method === 'once' ? Wallet : CreditCard;

  return (
    <section className="rounded-xl border border-border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-bold">{t('choose.title')}</h2>
        <div className="flex flex-wrap gap-2 text-sm">
          <Toggle
            label={t('choose.interval')}
            value={interval}
            onChange={setInterval}
            options={[
              ['year', t('choose.yearly')],
              ['month', t('choose.monthly')]
            ]}
          />
          {currencies.length > 2 ? (
            <select value={currency} onChange={(e) => setCurrency(e.target.value)} aria-label={t('choose.currency')} className="rounded-full border border-border bg-background px-3 py-1 font-semibold">
              {currencies.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          ) : currencies.length > 1 ? (
            <Toggle label={t('choose.currency')} value={currency} onChange={setCurrency} options={currencies.map((c) => [c, c] as [string, string])} />
          ) : null}
        </div>
      </div>
      {status.currencyLocked && <p className="mt-2 text-xs text-muted-foreground">{t('choose.countryPrices')}</p>}

      <p id="billing-method-label" className="mt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {t('choose.methodLabel')}
      </p>
      <RadioCards
        labelledBy="billing-method-label"
        className={cn('mt-2 grid gap-2', shown.length === 3 ? 'sm:grid-cols-3' : shown.length === 2 ? 'sm:grid-cols-2' : '')}
        items={shown}
        value={method}
        onChange={setMethod}
        disabled={(m) => !methodOk(m)}
        render={(m, selected) => {
          const Icon = m === 'card' ? CreditCard : m === 'once' ? Wallet : Building2;
          const note = methodNote(m);
          return (
            <span className="flex items-start gap-2.5">
              <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', selected ? 'text-primary' : 'text-muted-foreground')} aria-hidden="true" />
              <span className="min-w-0">
                <span className="block text-sm font-semibold">{t(`choose.methods.${m}.title`)}</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">
                  {note ?? t(`choose.methods.${m}.body`, { interval, percent: status.transferSurchargePercent })}
                </span>
              </span>
            </span>
          );
        }}
      />

      <p id="billing-plan-label" className="mt-5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {t('choose.planLabel')}
      </p>
      <RadioCards
        labelledBy="billing-plan-label"
        className="mt-2 grid gap-3 md:grid-cols-3"
        items={PAID}
        value={picked}
        onChange={setPicked}
        render={(key, selected) => {
          const { perMonth, total } = priceOf(key);
          return (
            <span className="flex h-full flex-col">
              <span className="flex items-center justify-between gap-2">
                <span className="font-bold">{planName(key)}</span>
                {ownPlan === key ? (
                  <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">{t('choose.current')}</span>
                ) : key === 'plus' ? (
                  <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">{t('choose.popular')}</span>
                ) : null}
              </span>
              <span className="mt-1 block text-lg font-extrabold">
                {money(perMonth, currency)}
                <span className="text-sm font-normal text-muted-foreground"> {t('choose.perMonth')}</span>
              </span>
              <span className="block text-xs text-muted-foreground">
                {method === 'card'
                  ? interval === 'year'
                    ? t('choose.billedYearly', { total: money(total, currency) })
                    : t('choose.billedMonthly')
                  : t(interval === 'year' ? 'choose.paidOnceYear' : 'choose.paidOnceMonth', { total: money(total, currency) })}
              </span>
              <span className="mt-3 flex flex-col gap-1 border-t border-border pt-3 text-xs">
                {highlights[key].map((line) => (
                  <span key={line} className="flex items-start gap-1.5">
                    <Check className={cn('mt-px h-3.5 w-3.5 shrink-0', selected ? 'text-primary' : 'text-muted-foreground')} aria-hidden="true" />
                    {line}
                  </span>
                ))}
              </span>
            </span>
          );
        }}
      />

      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <button type="button" disabled={readOnly || pending || !canBuy} onClick={buy} className={cn(buttonClass.primary, 'w-full sm:w-auto')}>
          {busy === `card-${picked}` || busy === `bank-${picked}` ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <CtaIcon className="h-4 w-4" aria-hidden="true" />}
          {t(`choose.cta.${method}`, { plan: planName(picked) })}
        </button>
        <Link href="/pricing#compare" className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">
          {t('choose.compare')}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
      {!canBuy && methodOk(method) && <p className="mt-2 text-sm text-muted-foreground">{t('choose.priceMissing')}</p>}

      <ul className="mt-4 list-disc space-y-1 pl-4 text-xs text-muted-foreground marker:text-border">
        {terms.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Cards that behave as one radio group: click or Space/Enter picks one,
 * arrow keys move and pick (skipping disabled ones), and only the picked
 * card is in the tab order.
 */
function RadioCards<V extends string>({
  items,
  value,
  onChange,
  render,
  disabled,
  labelledBy,
  className
}: {
  items: V[];
  value: V;
  onChange: (v: V) => void;
  render: (v: V, selected: boolean) => ReactNode;
  disabled?: (v: V) => boolean;
  labelledBy: string;
  className?: string;
}) {
  const refs = useRef<(HTMLDivElement | null)[]>([]);
  const off = (v: V) => disabled?.(v) ?? false;
  const move = (from: number, step: 1 | -1) => {
    for (let i = 1; i <= items.length; i++) {
      const next = (from + step * i + items.length) % items.length;
      const item = items[next];
      if (item !== undefined && !off(item)) {
        onChange(item);
        refs.current[next]?.focus();
        return;
      }
    }
  };
  const onKey = (e: KeyboardEvent, i: number, v: V) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      move(i, 1);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      move(i, -1);
    } else if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      if (!off(v)) onChange(v);
    }
  };
  return (
    <div role="radiogroup" aria-labelledby={labelledBy} className={className}>
      {items.map((v, i) => {
        const selected = v === value;
        const isOff = off(v);
        return (
          <div
            key={v}
            ref={(el) => {
              refs.current[i] = el;
            }}
            role="radio"
            aria-checked={selected}
            aria-disabled={isOff || undefined}
            tabIndex={selected ? 0 : -1}
            onClick={() => !isOff && onChange(v)}
            onKeyDown={(e) => onKey(e, i, v)}
            className={cn(
              'rounded-lg border p-3 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
              selected ? 'border-primary bg-primary/[0.06] ring-1 ring-primary' : 'border-border',
              isOff ? 'cursor-not-allowed opacity-60' : selected ? 'cursor-default' : 'cursor-pointer hover:border-primary/50 hover:bg-muted/40'
            )}
          >
            {render(v, selected)}
          </div>
        );
      })}
    </div>
  );
}

function Toggle<V extends string>({ value, onChange, options, label }: { value: V; onChange: (v: V) => void; options: [V, string][]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-full border border-border p-0.5">
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={cn('rounded-full px-3 py-1 font-semibold', value === v ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground')}
        >
          {text}
        </button>
      ))}
    </div>
  );
}
