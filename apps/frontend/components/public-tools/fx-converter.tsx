'use client';

import { useState } from 'react';
import { useToolDraft } from '@/lib/use-persisted-draft';
import { useLocale, useTranslations } from 'next-intl';
import { ArrowLeftRight } from 'lucide-react';
import { AmountField, parseAmount, ResultRow, SelectField, toolCard } from '@/components/public-tools/fields';
import { cn } from '@/lib/utils';

/**
 * Converter over the rate list the page fetched on the server (`base` per
 * 1 unit; ČNB and CZK by default). Any pair works: the base currency is one
 * more currency at rate 1, and a pair without it goes through it (cross
 * rate), which is how a central bank's list is meant to be combined.
 * `crossNote` names the list for other banks than ČNB.
 */
export function FxConverter({ rates, base = 'CZK', crossNote }: { rates: [string, number][]; base?: string; crossNote?: string }) {
  const t = useTranslations('tools.calculators.items.fx');
  const tc = useTranslations('tools.common');
  const locale = useLocale();
  const perBase = new Map<string, number>([[base, 1], ...rates]);
  const codes = [base, ...rates.map(([code]) => code).filter((c) => c !== base)];
  const [from, setFrom] = useState(base !== 'EUR' && codes.includes('EUR') ? 'EUR' : codes.includes('USD') ? 'USD' : (codes[1] ?? base));
  const [to, setTo] = useState(base);
  const [amount, setAmount] = useState('1 000');
  useToolDraft(`fx.${base}`, {
    state: { from, to, amount },
    onRestore: (d) => {
      if (perBase.has(d.from)) setFrom(d.from);
      if (perBase.has(d.to)) setTo(d.to);
      setAmount(d.amount);
    }
  });
  const fromRate = perBase.get(from) ?? 0;
  const toRate = perBase.get(to) ?? 0;
  const rate = toRate ? fromRate / toRate : 0;
  const value = parseAmount(amount);
  const result = value * rate;
  const number = (n: number, digits: number) => new Intl.NumberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n);
  const options = codes.map((c) => ({ value: c, label: c }));
  const crossed = from !== base && to !== base && from !== to;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
      <form className={cn(toolCard, 'space-y-4')} onSubmit={(e) => e.preventDefault()}>
        <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
          <SelectField label={t('fields.from')} value={from} onChange={setFrom} options={options} />
          <button
            type="button"
            onClick={() => {
              setFrom(to);
              setTo(from);
            }}
            aria-label={t('fields.swap')}
            title={t('fields.swap')}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-border text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
          >
            <ArrowLeftRight className="h-4 w-4" aria-hidden />
          </button>
          <SelectField label={t('fields.to')} value={to} onChange={setTo} options={options} />
        </div>
        <AmountField label={t('fields.amount')} value={amount} onChange={setAmount} unit={from} />
      </form>
      <section aria-live="polite" className={toolCard}>
        <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{tc('resultTitle')}</h2>
        <dl className="mt-3 text-sm">
          <ResultRow label={`${number(value, 2)} ${from}`} value={`${number(result, 2)} ${to}`} strong />
        </dl>
        <p className="mt-3 text-xs text-muted-foreground">{t('rate', { from, to, rate: number(rate, rate < 0.1 ? 6 : 4) })}</p>
        {crossed && <p className="mt-1 text-xs text-muted-foreground">{crossNote ?? t('crossRate', { from, to })}</p>}
      </section>
    </div>
  );
}
