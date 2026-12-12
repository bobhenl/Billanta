'use client';

import { useState } from 'react';
import { useToolDraft } from '@/lib/use-persisted-draft';
import { useLocale, useTranslations } from 'next-intl';
import { taxFromGross, taxFromNet, type CountryVatView, type ToolTaxRate } from '@faktur/cz-compliance';
import { AmountField, money, parseAmount, ResultRow, Segmented, SelectField, toolCard } from '@/components/public-tools/fields';
import { CountryField } from '@/components/public-tools/country-select';
import type { CountryOption } from '@/lib/tool-countries';
import { cn } from '@/lib/utils';

const NATIONWIDE = '';

/**
 * VAT / GST / sales tax of one pack country, both ways. Where rates differ
 * by state or province (US, CA, the Canary Islands…) the region is picked
 * first, because a region's rate is not a choice the business has.
 */
export function PackVatCalculator({
  view,
  taxName,
  countryLabel,
  countries
}: {
  view: CountryVatView;
  taxName: string;
  countryLabel: string;
  countries: CountryOption[];
}) {
  const t = useTranslations('tools.countryTools.vat');
  const tc = useTranslations('tools.common');
  const locale = useLocale();
  const [region, setRegion] = useState(view.rates.length ? NATIONWIDE : (view.regions[0]?.code ?? NATIONWIDE));
  const rates: ToolTaxRate[] = region === NATIONWIDE ? view.rates : (view.regions.find((r) => r.code === region)?.rates ?? []);
  const [rateIndex, setRateIndex] = useState('0');
  const [mode, setMode] = useState<'net' | 'gross'>('net');
  const [amount, setAmount] = useState('1 000');
  useToolDraft(`packVat.${view.code}`, {
    state: { region, rateIndex, mode, amount },
    onRestore: (d) => {
      if (d.region === NATIONWIDE || view.regions.some((r) => r.code === d.region)) {
        setRegion(d.region);
        setRateIndex(d.rateIndex);
      }
      setMode(d.mode);
      setAmount(d.amount);
    }
  });

  const picked = rates[Number(rateIndex)] ?? rates[0];
  const rate = picked?.rate ?? 0;
  const value = parseAmount(amount);
  const r = mode === 'net' ? taxFromNet(value, rate, view.minorUnits) : taxFromGross(value, rate, view.minorUnits);
  const fmt = (n: number) => money(locale, n, view.currency, view.minorUnits);
  const regionName = region === NATIONWIDE ? null : view.regions.find((x) => x.code === region)?.name;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
      <form className={cn(toolCard, 'space-y-4')} onSubmit={(e) => e.preventDefault()}>
        <CountryField value={view.code} options={countries} />
        {view.regions.length > 0 && (
          <SelectField
            label={t('fields.region')}
            value={region}
            onChange={(v) => {
              setRegion(v);
              setRateIndex('0');
            }}
            options={[
              ...(view.rates.length ? [{ value: NATIONWIDE, label: t('fields.nationwide') }] : []),
              ...view.regions.map((x) => ({ value: x.code, label: x.name }))
            ]}
          />
        )}
        <SelectField
          label={t('fields.rate')}
          value={rateIndex}
          onChange={setRateIndex}
          options={rates.map((x, i) => ({ value: String(i), label: `${x.rate} % · ${t(`kinds.${x.kind}`)}` }))}
        />
        {picked?.appliesTo && (
          <p lang="en" className="-mt-2 text-xs text-muted-foreground">
            {picked.appliesTo}
          </p>
        )}
        <Segmented
          label={t('fields.mode')}
          value={mode}
          onChange={setMode}
          options={[
            { value: 'net', label: t('fields.fromNet', { tax: taxName }) },
            { value: 'gross', label: t('fields.fromGross', { tax: taxName }) }
          ]}
        />
        <AmountField label={t('fields.amount')} value={amount} onChange={setAmount} unit={view.currency} />
      </form>
      <section aria-live="polite" className={toolCard}>
        <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
          {tc('resultTitle')} · {regionName ?? countryLabel} {rate} %
        </h2>
        <dl className="mt-3 text-sm">
          <ResultRow label={t('result.net', { tax: taxName })} value={fmt(r.net)} />
          <ResultRow label={taxName} value={fmt(r.tax)} />
          <ResultRow label={t('result.gross', { tax: taxName })} value={fmt(r.gross)} strong />
        </dl>
      </section>
    </div>
  );
}
