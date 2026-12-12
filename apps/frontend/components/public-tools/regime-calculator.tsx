'use client';

import { useState } from 'react';
import { useToolDraft } from '@/lib/use-persisted-draft';
import { useLocale, useTranslations } from 'next-intl';
import { simplifiedRegime, type RegimeValues } from '@faktur/cz-compliance';
import { AmountField, money, parseAmount, ResultRow, SelectField, Segmented, toolCard } from '@/components/public-tools/fields';
import { cn } from '@/lib/utils';

/**
 * Form and result of one simplified regime. The fields, the defaults and
 * the formula come from @faktur/cz-compliance (`SIMPLIFIED_REGIMES`), so a
 * new regime needs data and messages there, not a new component. Labels
 * live under `countryTools.regimes.<id>`.
 */
/** "40 000": a grouping parseAmount reads the same in every locale (a comma would read as decimals). */
const spaced = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

export function RegimeCalculator({ id }: { id: string }) {
  const regime = simplifiedRegime(id)!;
  const t = useTranslations(`countryTools.regimes.${id}`);
  const tc = useTranslations('countryTools.regimes.common');
  const tools = useTranslations('tools.common');
  const locale = useLocale();
  // Amounts are kept as typed text, the rest as their value.
  const [values, setValues] = useState<Record<string, string | boolean>>(() =>
    Object.fromEntries(
      regime.fields.map((f) => {
        const v = regime.defaults[f.key];
        return [f.key, f.kind === 'toggle' ? Boolean(v) : f.kind === 'amount' ? spaced(Number(v ?? 0)) : String(v ?? '')];
      })
    )
  );
  useToolDraft(`regime.${id}`, {
    state: values,
    // Only the fields this regime still has, with the kind of value each one takes.
    onRestore: (d) =>
      setValues((old) => {
        const next = { ...old };
        for (const f of regime.fields) if (typeof d[f.key] === typeof old[f.key]) next[f.key] = d[f.key]!;
        return next;
      })
  });
  const set = (key: string, v: string | boolean) => setValues((old) => ({ ...old, [key]: v }));
  const input: RegimeValues = Object.fromEntries(
    regime.fields.map((f) => [f.key, f.kind === 'amount' ? parseAmount(String(values[f.key])) : f.kind === 'months' ? Number(values[f.key]) : values[f.key]])
  );
  const result = regime.compute(input);
  const digits = regime.currency === 'HUF' ? 0 : 2;
  const pct = (r: number) => new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 2 }).format(r);

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
      <form className={cn(toolCard, 'space-y-4')} onSubmit={(e) => e.preventDefault()}>
        {regime.fields.map((f) => {
          const label = t(`fields.${f.key}`);
          if (f.kind === 'amount')
            return <AmountField key={f.key} label={label} value={String(values[f.key])} onChange={(v) => set(f.key, v)} unit={regime.currency} />;
          if (f.kind === 'select')
            return (
              <SelectField
                key={f.key}
                label={label}
                value={String(values[f.key])}
                onChange={(v) => set(f.key, v)}
                options={f.options.map((o) => ({ value: o, label: t(`options.${f.key}.${o.replace('.', '_')}`) }))}
              />
            );
          if (f.kind === 'months')
            return (
              <SelectField
                key={f.key}
                label={label}
                value={String(values[f.key])}
                onChange={(v) => set(f.key, v)}
                options={Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: tc('months', { n: i + 1 }) }))}
              />
            );
          return (
            <Segmented
              key={f.key}
              label={label}
              value={values[f.key] ? 'yes' : 'no'}
              onChange={(v) => set(f.key, v === 'yes')}
              options={[
                { value: 'no', label: tc('no') },
                { value: 'yes', label: tc('yes') }
              ]}
            />
          );
        })}
      </form>
      <section aria-live="polite" className={toolCard}>
        <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{tools('resultTitle')}</h2>
        <dl className="mt-3 text-sm">
          {result.lines.map((l) => (
            <ResultRow
              key={l.key}
              label={t(`lines.${l.key}`)}
              value={money(locale, l.amount, regime.currency, digits)}
              note={l.rate != null ? pct(l.rate) : undefined}
              strong={l.strong}
            />
          ))}
        </dl>
        {result.warnings.map((w) => (
          <p key={w} className="mt-3 rounded-lg border border-warning/30 bg-warning/10 p-3 text-xs leading-relaxed">
            {t(`warnings.${w}`)}
          </p>
        ))}
      </section>
    </div>
  );
}
