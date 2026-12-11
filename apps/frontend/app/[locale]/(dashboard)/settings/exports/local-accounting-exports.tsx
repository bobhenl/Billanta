'use client';

import { useEffect, useState } from 'react';
import { Download, FileSpreadsheet } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from '@/components/toaster';
import { saveText } from '@/lib/vault/sealed-exports';
import type { FeatureUsage } from '@/lib/usage';
import { inputClass } from '@/lib/ui-classes';
import { cn } from '@/lib/utils';

/** The adviser's numbers are not company data on our side, so they stay in this browser. */
const DATEV_KEY = 'exports.datev';

interface DatevSettings {
  chart: 'SKR03' | 'SKR04';
  consultant: string;
  client: string;
  fyStartMonth: string;
}

/** Backend codes that have their own text; anything else is the generic failure. */
const KNOWN_ERRORS = ['invalid_datev_options', 'period_spans_fiscal_years', 'missing_exchange_rate', 'amounts_sealed'] as const;

/**
 * The accounting files of one tax country outside CZ/SK: DATEV for Germany,
 * e-Boekhouden for the Netherlands. Same plan gate as Pohoda/Money S3.
 */
export function LocalAccountingExports({ country, query, accounting }: { country?: string; query: string | null; accounting?: FeatureUsage | null }) {
  const t = useTranslations('settings.exports');
  const [datev, setDatev] = useState<DatevSettings>({ chart: 'SKR03', consultant: '', client: '', fyStartMonth: '1' });

  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(DATEV_KEY) ?? 'null');
      if (saved && typeof saved === 'object') setDatev((d) => ({ ...d, ...saved }));
    } catch {
      // A damaged entry just means the fields start empty.
    }
  }, []);

  function update(patch: Partial<DatevSettings>) {
    setDatev((d) => {
      const next = { ...d, ...patch };
      try {
        window.localStorage.setItem(DATEV_KEY, JSON.stringify(next));
      } catch {
        // Private mode: the fields still work for this visit.
      }
      return next;
    });
  }

  if (country !== 'DE' && country !== 'NL') return null;
  const locked = accounting?.access === 'locked';
  const datevReady = /^\d{4,7}$/.test(datev.consultant) && Number(datev.consultant) >= 1001 && /^\d{1,5}$/.test(datev.client) && Number(datev.client) >= 1;
  const file =
    country === 'DE'
      ? {
          key: 'datev',
          path: 'datev.csv',
          params: `chart=${datev.chart}&consultant=${datev.consultant}&client=${datev.client}&fyStartMonth=${datev.fyStartMonth}&`,
          fallback: 'EXTF_Buchungsstapel.csv',
          type: 'text/csv;charset=windows-1252',
          ready: datevReady
        }
      : {
          key: 'eboekhouden',
          path: 'e-boekhouden.xlsx',
          params: '',
          fallback: 'e-boekhouden.xlsx',
          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          ready: true
        };
  const open = !!query && !locked && file.ready;

  async function download() {
    if (!open) return;
    try {
      const res = await fetch(`/api/files/exports/${file.path}?${file.params}${query}`);
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        const code = KNOWN_ERRORS.find((c) => c === body?.message || c === body?.error);
        toast({ text: code ? t(`localErrors.${code}`) : t('vat.failed'), tone: 'err' });
        return;
      }
      const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? file.fallback;
      saveText(name, await res.blob(), file.type);
    } catch {
      toast({ text: t('vat.failed'), tone: 'err' });
    }
  }

  return (
    <section className="rounded-xl border border-border bg-card p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <FileSpreadsheet className="mt-0.5 h-6 w-6 shrink-0 text-primary" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <h2 className="font-bold">{t(`files.${file.key}.title`)}</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">{t(`files.${file.key}.hint`)}</p>
        </div>
      </div>
      {country === 'DE' && (
        <div className="mt-4 grid gap-3 text-sm sm:grid-cols-4">
          <label className="block">
            <span className="mb-1 block font-semibold">{t('datev.chart')}</span>
            <select className={inputClass} value={datev.chart} onChange={(e) => update({ chart: e.target.value as DatevSettings['chart'] })}>
              <option value="SKR03">SKR03</option>
              <option value="SKR04">SKR04</option>
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block font-semibold">{t('datev.consultant')}</span>
            <input className={inputClass} inputMode="numeric" maxLength={7} value={datev.consultant} onChange={(e) => update({ consultant: e.target.value.replace(/\D/g, '') })} />
          </label>
          <label className="block">
            <span className="mb-1 block font-semibold">{t('datev.client')}</span>
            <input className={inputClass} inputMode="numeric" maxLength={5} value={datev.client} onChange={(e) => update({ client: e.target.value.replace(/\D/g, '') })} />
          </label>
          <label className="block">
            <span className="mb-1 block font-semibold">{t('datev.fyStart')}</span>
            <select className={inputClass} value={datev.fyStartMonth} onChange={(e) => update({ fyStartMonth: e.target.value })}>
              {Array.from({ length: 12 }, (_, i) => String(i + 1)).map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </label>
          <p className="text-xs text-muted-foreground sm:col-span-4">{t('datev.numbersHint')}</p>
        </div>
      )}
      <button
        type="button"
        onClick={download}
        disabled={!open}
        className={cn(
          'mt-4 inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-semibold text-primary transition-colors',
          open ? 'hover:border-primary' : 'cursor-not-allowed opacity-50'
        )}
      >
        <Download className="h-4 w-4" aria-hidden="true" />
        {t('download')}
      </button>
    </section>
  );
}
