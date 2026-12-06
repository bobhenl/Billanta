'use client';

import { useEffect, useState } from 'react';
import { Landmark } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { localizedTitle, upcomingPackDeadlines, type PackTaxDeadline, type PackTaxProfile } from '@faktur/cz-compliance';
import { InfoHint } from '@/components/info-hint';
import { cn } from '@/lib/utils';

/**
 * Tax calendar for companies outside CZ/SK, from the country pack's reviewed
 * deadlines. Each row links to the official page the date comes from; the
 * filing frequency is not known, so every frequency is listed with its label.
 */
export function PackTaxDeadlines({ profile }: { profile: PackTaxProfile }) {
  const t = useTranslations('dashboard.taxDeadlines');
  const locale = useLocale();
  const { country, vatStatus, legalEntity } = profile;
  // "Today" is the browser's, computed after mount so server and client render the same.
  const [items, setItems] = useState<PackTaxDeadline[] | null>(null);
  useEffect(() => {
    setItems(upcomingPackDeadlines({ country, vatStatus, legalEntity }).slice(0, 6));
  }, [country, vatStatus, legalEntity]);
  if (!items || items.length === 0) return null;
  const fmt = new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'numeric', timeZone: 'UTC' });
  return (
    <section className="mt-6 rounded-xl border border-border bg-card p-4">
      <InfoHint hint={t('packHint')}>
        <h2 className="flex items-center gap-2 font-bold">
          <Landmark className="h-4 w-4 text-primary" />
          {t('title')}
        </h2>
      </InfoHint>
      <ul className="mt-3 divide-y divide-border">
        {items.map((item) => (
          <li key={`${item.key}-${item.date}`} className="flex items-center gap-3 py-2 text-sm">
            <span className="w-24 shrink-0 font-semibold tabular-nums">{fmt.format(new Date(`${item.date}T00:00:00Z`))}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate">{localizedTitle(item.title, locale)}</span>
              <a
                href={item.source.url}
                target="_blank"
                rel="noreferrer"
                className="block truncate text-xs text-muted-foreground hover:text-primary hover:underline"
                title={item.appliesTo}
              >
                {t('packSource', { source: item.source.title, checked: item.checked })}
              </a>
            </span>
            <span
              className={cn(
                'shrink-0 whitespace-nowrap text-right text-xs font-semibold',
                item.daysLeft <= 3 ? 'text-destructive' : item.daysLeft <= 7 ? 'text-warning' : 'text-muted-foreground'
              )}
            >
              {t('daysLeft', { count: item.daysLeft })}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
