'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Check } from 'lucide-react';
import type { InvoiceRequirement } from '@faktur/cz-compliance';
import { Segmented, toolCard } from '@/components/public-tools/fields';
import { CountryField } from '@/components/public-tools/country-select';
import type { CountryOption } from '@/lib/tool-countries';
import { cn } from '@/lib/utils';

type When = NonNullable<InvoiceRequirement['when']>;

/**
 * What an invoice of one pack country must carry, narrowed by the visitor's
 * situation. Only the questions the pack's list depends on are asked: a
 * country whose requirements never mention the customer abroad does not ask
 * about one.
 */
export function PackInvoiceChecklist({
  code,
  requirements,
  taxName,
  simplifiedLimit,
  countries
}: {
  code: string;
  requirements: InvoiceRequirement[];
  taxName: string | null;
  /** "GBP 250", when simplified invoices exist. */
  simplifiedLimit: string | null;
  countries: CountryOption[];
}) {
  const t = useTranslations('tools.countryTools.invoice');
  const asked = (['tax_registered', 'b2b', 'cross_border', 'above_simplified_threshold'] as const).filter(
    (w) => requirements.some((r) => r.when === w) && (w !== 'above_simplified_threshold' || simplifiedLimit)
  );
  const [answers, setAnswers] = useState<Record<When, boolean>>({ tax_registered: true, b2b: true, cross_border: false, above_simplified_threshold: true });
  const shown = requirements.filter((r) => !r.when || !asked.includes(r.when) || answers[r.when]);
  const label = (w: When) =>
    w === 'tax_registered'
      ? t('ask.taxRegistered', { tax: taxName ?? 'VAT' })
      : w === 'above_simplified_threshold'
        ? t('ask.aboveSimplified', { amount: simplifiedLimit ?? '' })
        : t(`ask.${w === 'b2b' ? 'b2b' : 'crossBorder'}`);

  return (
    <div className="grid gap-6 lg:grid-cols-[2fr_3fr]">
      <form className={cn(toolCard, 'space-y-4 self-start')} onSubmit={(e) => e.preventDefault()}>
        <CountryField value={code} options={countries} />
        {asked.map((w) => (
          <Segmented
            key={w}
            label={label(w)}
            value={answers[w] ? 'yes' : 'no'}
            onChange={(v) => setAnswers({ ...answers, [w]: v === 'yes' })}
            options={[
              { value: 'yes', label: t('yes') },
              { value: 'no', label: t('no') }
            ]}
          />
        ))}
      </form>
      <section aria-live="polite" className={toolCard}>
        <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{t('count', { count: shown.length })}</h2>
        <ul className="mt-3 space-y-2.5 text-sm">
          {shown.map((r, i) => (
            <li key={`${r.field}-${i}`} className="flex gap-2.5">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <span>
                {t(`fields.${r.field}`)}
                {r.when && <span className="ml-1.5 text-xs text-muted-foreground">({t(`when.${r.when}`)})</span>}
                {r.rule && r.rule !== 'practice' && <span className="block text-xs text-muted-foreground">{r.rule}</span>}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
