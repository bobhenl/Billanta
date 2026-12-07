'use client';

import { useEffect, useMemo, useState } from 'react';
import { BellOff, Landmark } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import {
  NO_TAX_DEADLINE_MARKS,
  localized,
  packTaxDeadlineKey,
  packTaxKinds,
  splitPackTaxDeadlines,
  upcomingPackDeadlines,
  type PackTaxDeadline,
  type PackTaxProfile,
  type TaxDeadlineMarks
} from '@faktur/cz-compliance';
import { InfoHint } from '@/components/info-hint';
import { toast } from '@/components/toaster';
import { setTaxDeadlineDone, setTaxDeadlineMuted } from '@/lib/tax-deadline-actions';
import { cn } from '@/lib/utils';

const isoToday = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};
const day = (iso: string) => new Date(`${iso}T00:00:00Z`);

/**
 * Tax calendar for companies outside CZ/SK, from the country pack's reviewed
 * deadlines (`upcomingPackDeadlines`), with the kinds the member picked. Each
 * row links to the official page it comes from. Done marks and mutes use the
 * same tables as the CZ / SK card, keyed `<cc>.<kind>:<date>` and `<cc>.<kind>`,
 * so the weekly digest and the calendar feed leave out the same rows.
 */
export function PackTaxDeadlines({
  profile,
  keys,
  initialMarks,
  canMark: mayMark
}: {
  profile: PackTaxProfile;
  keys: readonly string[];
  /** null = unknown (older backend), nothing can be marked then. */
  initialMarks: TaxDeadlineMarks | null;
  canMark: boolean;
}) {
  const t = useTranslations('dashboard.taxDeadlines');
  const locale = useLocale();
  const [marks, setMarks] = useState<TaxDeadlineMarks>(initialMarks ?? NO_TAX_DEADLINE_MARKS);
  const [showHidden, setShowHidden] = useState(false);
  const canMark = mayMark && initialMarks !== null;
  // "Today" is the browser's, computed after mount so server and client render the same.
  const [today, setToday] = useState<string | null>(null);
  useEffect(() => setToday(isoToday()), []);
  const { country, vatStatus, legalEntity, region } = profile;
  const keysKey = keys.join(',');
  const all = useMemo<PackTaxDeadline[]>(
    () => (today ? upcomingPackDeadlines({ country, vatStatus, legalEntity, region }, today, 45, keysKey ? keysKey.split(',') : []) : []),
    [country, vatStatus, legalEntity, region, keysKey, today]
  );
  const titles = useMemo(
    () => new Map(packTaxKinds({ country, vatStatus, legalEntity }).map((k) => [k.key, localized(k.title, locale)])),
    [country, vatStatus, legalEntity, locale]
  );
  const mutedKeys = [...titles.keys()].filter((k) => marks.muted.includes(k) && keys.includes(k));
  if (!today || (all.length === 0 && mutedKeys.length === 0)) return null;

  const update = (next: TaxDeadlineMarks, save: () => Promise<{ ok: true } | { ok: false; error: string }>, okText: string) => {
    const before = marks;
    setMarks(next);
    void save().then((r) => {
      if (r.ok) toast({ text: okText, tone: 'ok' });
      else {
        setMarks(before);
        toast({ text: t('saveFailed'), tone: 'err' });
      }
    });
  };
  const toggleDone = (item: PackTaxDeadline) => {
    const key = packTaxDeadlineKey(item);
    const done = !marks.done.includes(key);
    update(
      { ...marks, done: done ? [...marks.done, key] : marks.done.filter((k) => k !== key) },
      () => setTaxDeadlineDone(item.key, item.date, done),
      t(done ? 'markedDone' : 'markedOpen')
    );
  };
  const toggleMuted = (key: string, muted: boolean) => {
    const kind = titles.get(key) ?? key;
    update(
      { ...marks, muted: muted ? [...marks.muted, key] : marks.muted.filter((k) => k !== key) },
      () => setTaxDeadlineMuted(key, muted),
      muted ? t('mutedToast', { kind }) : t('unmutedToast', { kind })
    );
  };

  const split = splitPackTaxDeadlines(all, marks);
  const items = split.open.slice(0, 6);
  const hiddenCount = split.done.length + split.muted.length;
  const fmt = new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'numeric', timeZone: 'UTC' });
  const fmtDay = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'UTC' });
  return (
    <section className="mt-6 rounded-xl border border-border bg-card p-4">
      <InfoHint hint={t('packHint')}>
        <h2 className="flex items-center gap-2 font-bold">
          <Landmark className="h-4 w-4 text-primary" />
          {t('title')}
        </h2>
      </InfoHint>
      {items.length === 0 && <p className="mt-3 text-sm text-muted-foreground">{t('nothingOpen')}</p>}
      <ul className="mt-3 divide-y divide-border">
        {items.map((item) => {
          const title = localized(item.title, locale);
          return (
            <li key={packTaxDeadlineKey(item)} className="flex items-center gap-3 py-2 text-sm">
              {canMark && (
                <input
                  type="checkbox"
                  checked={false}
                  onChange={() => toggleDone(item)}
                  aria-label={t('markDone', { kind: title, date: fmt.format(day(item.date)) })}
                  title={t('markDoneTitle')}
                  className="h-4 w-4 shrink-0 cursor-pointer accent-primary"
                />
              )}
              <span className="w-24 shrink-0 font-semibold tabular-nums">{fmt.format(day(item.date))}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate" title={item.appliesTo ? localized(item.appliesTo, locale) : undefined}>
                  {title}
                </span>
                {item.period && (
                  <span className="block truncate text-xs text-muted-foreground">
                    {t('pack.period', { from: fmtDay.format(day(item.period.from)), to: fmtDay.format(day(item.period.to)) })}
                  </span>
                )}
                {item.estimated && <span className="block text-xs text-muted-foreground">{t('pack.estimated')}</span>}
                <a
                  href={item.source.url}
                  target="_blank"
                  rel="noreferrer"
                  className="block truncate text-xs text-muted-foreground hover:text-primary hover:underline"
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
              {canMark && (
                <button
                  type="button"
                  onClick={() => toggleMuted(item.key, true)}
                  aria-label={`${t('muteKind')}: ${title}`}
                  title={`${t('muteKind')}. ${t('muteHint')}`}
                  className="shrink-0 rounded p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
                >
                  <BellOff className="h-4 w-4" />
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {showHidden && (
        <div className="mt-2 rounded-lg bg-secondary/50 p-3 text-sm">
          {split.done.length > 0 && (
            <>
              <h3 className="text-xs font-semibold text-muted-foreground">{t('doneTitle')}</h3>
              <ul className="mt-1">
                {split.done.map((item) => (
                  <li key={packTaxDeadlineKey(item)} className="flex items-center gap-3 py-1">
                    {canMark && (
                      <input
                        type="checkbox"
                        checked
                        onChange={() => toggleDone(item)}
                        aria-label={t('markOpen', { kind: localized(item.title, locale), date: fmt.format(day(item.date)) })}
                        title={t('markOpenTitle')}
                        className="h-4 w-4 shrink-0 cursor-pointer accent-primary"
                      />
                    )}
                    <span className="w-24 shrink-0 tabular-nums text-muted-foreground line-through">{fmt.format(day(item.date))}</span>
                    <span className="min-w-0 flex-1 truncate text-muted-foreground line-through">{localized(item.title, locale)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {mutedKeys.length > 0 && (
            <>
              <h3 className={cn('text-xs font-semibold text-muted-foreground', split.done.length > 0 && 'mt-3')}>{t('mutedTitle')}</h3>
              <ul className="mt-1">
                {mutedKeys.map((key) => (
                  <li key={key} className="flex items-center gap-3 py-1">
                    <BellOff className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1 truncate">{titles.get(key)}</span>
                    {canMark && (
                      <button type="button" onClick={() => toggleMuted(key, false)} className="shrink-0 text-xs font-semibold text-primary hover:underline">
                        {t('unmute')}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
      {(hiddenCount > 0 || mutedKeys.length > 0) && (
        <div className="mt-2 flex justify-end">
          <button type="button" onClick={() => setShowHidden(!showHidden)} aria-expanded={showHidden} className="text-xs font-semibold text-primary hover:underline">
            {showHidden ? t('hideHidden') : t('hiddenLink', { count: hiddenCount })}
          </button>
        </div>
      )}
    </section>
  );
}

/** The customizer's list of the pack's kinds; the keys are saved in the dashboard config `taxDeadlines`. */
export function PackTaxKindsPicker({
  profile,
  value,
  onChange
}: {
  profile: PackTaxProfile;
  value: readonly string[];
  onChange: (next: string[]) => void;
}) {
  const t = useTranslations('dashboard.taxDeadlines');
  const locale = useLocale();
  const kinds = packTaxKinds(profile);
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
              onChange={(e) => onChange(kinds.map((k) => k.key).filter((k) => (k === kind.key ? e.target.checked : value.includes(k))))}
            />
            <span>
              {localized(kind.title, locale)}
              {kind.appliesTo && <span className="block text-xs text-muted-foreground">{localized(kind.appliesTo, locale)}</span>}
            </span>
          </label>
        ))}
      </div>
    </>
  );
}
