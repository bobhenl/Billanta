'use client';

import { useMemo, useState, useEffect } from 'react';
import { Landmark } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { localized, packTaxCalendarKinds, upcomingPackDeadlines, type PackDeadline } from '@faktur/cz-compliance';
import { InfoHint } from '@/components/info-hint';
import { cn } from '@/lib/utils';

const DAY_MS = 24 * 60 * 60 * 1000;
const isoToday = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

/**
 * Deadlines from the company's country pack (GB, US, AU, …): the pack's own
 * keyed calendar instead of the CZ / SK one. Dates are computed in the
 * browser so "today" is the visitor's.
 */
export function PackTaxDeadlines({ country, keys }: { country: string; keys: readonly string[] }) {
  const t = useTranslations('dashboard.taxDeadlines');
  const locale = useLocale();
  // Computed after mount: the server's "today" may be a different day.
  const [today, setToday] = useState<string | null>(null);
  useEffect(() => setToday(isoToday()), []);
  const keysKey = keys.join(',');
  const items = useMemo<PackDeadline[]>(
    () => (today ? upcomingPackDeadlines(country, keysKey ? keysKey.split(',') : [], today, 120).slice(0, 6) : []),
    [country, keysKey, today]
  );
  if (!today || items.length === 0) return null;
  const fmt = new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
  const fmtDay = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'UTC' });
  const day = (iso: string) => new Date(`${iso}T00:00:00Z`);
  const sources = [...new Map(items.map((i) => [i.source.url, i.source])).values()];
  return (
    <section className="mt-6 rounded-xl border border-border bg-card p-4">
      <InfoHint hint={t('pack.hint')}>
        <h2 className="flex items-center gap-2 font-bold">
          <Landmark className="h-4 w-4 text-primary" />
          {t('title')}
        </h2>
      </InfoHint>
      <ul className="mt-3 divide-y divide-border">
        {items.map((item) => {
          const daysLeft = Math.round((day(item.date).getTime() - day(today).getTime()) / DAY_MS);
          return (
            <li key={`${item.key}-${item.date}`} className="flex items-center gap-3 py-2 text-sm">
              <span className="w-24 shrink-0 font-semibold tabular-nums">{fmt.format(day(item.date))}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate" title={localized(item.appliesTo, locale)}>
                  {localized(item.title, locale)}
                </span>
                {item.period && (
                  <span className="block truncate text-xs text-muted-foreground">
                    {t('pack.period', { from: fmtDay.format(day(item.period.from)), to: fmtDay.format(day(item.period.to)) })}
                  </span>
                )}
                {item.estimated && <span className="block text-xs text-muted-foreground">{t('pack.estimated')}</span>}
              </span>
              <span
                className={cn(
                  'shrink-0 whitespace-nowrap text-right text-xs font-semibold',
                  daysLeft <= 3 ? 'text-destructive' : daysLeft <= 7 ? 'text-warning' : 'text-muted-foreground'
                )}
              >
                {t('daysLeft', { count: daysLeft })}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-xs text-muted-foreground">
        {t('pack.sources')}{' '}
        {sources.map((s, i) => (
          <span key={s.url}>
            {i > 0 && ' · '}
            <a href={s.url} target="_blank" rel="noreferrer" className="font-semibold text-primary hover:underline">
              {s.title}
            </a>
          </span>
        ))}
      </p>
    </section>
  );
}

/** The customizer's list of the pack's kinds; the keys are saved in the dashboard config `taxDeadlines`. */
export function PackTaxKindsPicker({
  country,
  taxRegistered,
  value,
  onChange
}: {
  country: string;
  taxRegistered: boolean;
  value: readonly string[];
  onChange: (next: string[]) => void;
}) {
  const t = useTranslations('dashboard.taxDeadlines');
  const locale = useLocale();
  const kinds = packTaxCalendarKinds(country, taxRegistered);
  return (
    <>
      <h3 className="mt-5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
        <InfoHint hint={t('pack.customizeHint')}>{t('customizeTitle')}</InfoHint>
      </h3>
      <div className="mt-2 grid gap-2 text-sm">
        {kinds.map((kind) => (
          <label key={kind.key} className="flex cursor-pointer items-start gap-2">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 accent-primary"
              checked={value.includes(kind.key)}
              onChange={(e) =>
                onChange(kinds.map((k) => k.key).filter((k) => (k === kind.key ? e.target.checked : value.includes(k))))
              }
            />
            <span>
              {localized(kind.title, locale)}
              <span className="block text-xs text-muted-foreground">{localized(kind.appliesTo, locale)}</span>
            </span>
          </label>
        ))}
      </div>
    </>
  );
}
