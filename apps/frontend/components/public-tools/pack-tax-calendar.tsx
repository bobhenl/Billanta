'use client';

import { useEffect, useState } from 'react';
import { useFormatter, useTranslations, type DateTimeFormatOptions } from 'next-intl';
import { Segmented, toolCard } from '@/components/public-tools/fields';
import { CountryField } from '@/components/public-tools/country-select';
import type { CountryOption } from '@/lib/tool-countries';
import { cn } from '@/lib/utils';

export interface CalendarRow {
  date: string;
  title: string;
  /** The title is the pack's English one (no translation in the pack). */
  titleLang: string;
  appliesTo?: string;
  /** Language of appliesTo; English when the pack note had no translation. */
  appliesToLang?: string;
}

/**
 * Deadlines of one pack country by month. Both years come rendered from
 * the server (they are the page's content); the toggle only picks one, and
 * the "next" mark is set after mount from the visitor's own today.
 */
export function PackTaxCalendar({ code, years, countries }: { code: string; years: { year: number; rows: CalendarRow[] }[]; countries: CountryOption[] }) {
  const t = useTranslations('tools.countryTools.calendar');
  const format = useFormatter();
  const [year, setYear] = useState(String(years[0]!.year));
  const [today, setToday] = useState<string | null>(null);
  useEffect(() => setToday(new Date().toISOString().slice(0, 10)), []);
  const rows = years.find((y) => String(y.year) === year)?.rows ?? [];
  const next = today ? rows.find((r) => r.date >= today)?.date : undefined;
  const months = [...new Set(rows.map((r) => r.date.slice(0, 7)))];
  const date = (d: string, o: DateTimeFormatOptions) => format.dateTime(new Date(`${d}T12:00:00Z`), { ...o, timeZone: 'UTC' });

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_2fr]">
      <form className={cn(toolCard, 'space-y-4 self-start')} onSubmit={(e) => e.preventDefault()}>
        <CountryField value={code} options={countries} />
        <Segmented label={t('year')} value={year} onChange={setYear} options={years.map((y) => ({ value: String(y.year), label: String(y.year) }))} />
      </form>
      <section className={toolCard}>
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('empty')}</p>
        ) : (
          <div className="space-y-5">
            {months.map((m) => (
              <div key={m}>
                <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{date(`${m}-01`, { month: 'long', year: 'numeric' })}</h2>
                <ul className="mt-2 space-y-2 text-sm">
                  {rows
                    .filter((r) => r.date.startsWith(m))
                    .map((r, i) => (
                      <li key={i} className={cn('flex gap-3 rounded-lg p-2', r.date === next && 'bg-primary/10')}>
                        <span className="w-16 shrink-0 font-semibold tabular-nums">{date(r.date, { day: 'numeric', month: 'short' })}</span>
                        <span className="min-w-0">
                          <span lang={r.titleLang}>{r.title}</span>
                          {r.date === next && <span className="ml-2 text-xs font-semibold text-primary">{t('next')}</span>}
                          {r.appliesTo && (
                            <span lang={r.appliesToLang ?? 'en'} className="block text-xs text-muted-foreground">
                              {r.appliesTo}
                            </span>
                          )}
                        </span>
                      </li>
                    ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
