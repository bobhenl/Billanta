'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { saveSiteBanner } from '@/app/[locale]/(dashboard)/admin/site-banner/actions';
import { buttonClass, inputClass } from '@/components/modal';
import { SiteBannerView } from '@/components/site-banner';
import { toast } from '@/components/toaster';
import { useRouter } from '@/i18n/navigation';
import { SITE_BANNER_PRESETS, SITE_BANNER_SEVERITIES, type SiteBannerPreset, type SiteBannerRow, type SiteBannerSeverity } from '@/lib/site-banner';
import { cn } from '@/lib/utils';

const ERRORS = ['empty_banner', 'maintenance_needs_time'];

/** `datetime-local` wants local time without a zone; the backend wants an instant. */
function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

const toIso = (local: string) => (local ? new Date(local).toISOString() : null);

export function SiteBannerForm({ row, live }: { row: SiteBannerRow; live: boolean }) {
  const t = useTranslations('adminSiteBanner');
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [form, setForm] = useState({
    enabled: row.enabled,
    preset: row.preset,
    at: toLocalInput(row.params.at),
    customText: row.customText ?? '',
    severity: row.severity,
    expiresAt: toLocalInput(row.expiresAt)
  });
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((f) => ({ ...f, [key]: value }));

  const at = toIso(form.at);
  const preview = { preset: form.preset, params: at ? { at } : {}, customText: form.customText.trim() || null, severity: form.severity };
  const hasContent = form.preset !== '' || preview.customText !== null;

  const save = () =>
    startTransition(async () => {
      const res = await saveSiteBanner({
        enabled: form.enabled,
        preset: form.preset,
        params: form.preset === 'maintenance' && at ? { at } : {},
        custom_text: preview.customText,
        severity: form.severity,
        expires_at: toIso(form.expiresAt)
      });
      if (!res.ok) {
        toast({ text: ERRORS.includes(res.error) ? t(`errors.${res.error}`) : t('errors.generic'), tone: 'err' });
        return;
      }
      toast({ text: res.data.active ? t('savedLive') : t('savedHidden'), tone: 'ok' });
      router.refresh();
    });

  const label = 'block text-sm font-medium';
  return (
    <div className="space-y-4 rounded-xl border border-border bg-card p-5">
      <p className={cn('text-sm font-semibold', live ? 'text-success' : 'text-muted-foreground')}>{live ? t('live') : t('hidden')}</p>
      <label className="flex items-center gap-2 text-sm font-medium">
        <input type="checkbox" checked={form.enabled} onChange={(e) => set('enabled', e.target.checked)} />
        {t('fields.enabled')}
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={label}>
          {t('fields.preset')}
          <select value={form.preset} onChange={(e) => set('preset', e.target.value as SiteBannerPreset)} className={cn(inputClass, 'mt-1')}>
            {SITE_BANNER_PRESETS.map((p) => (
              <option key={p || 'none'} value={p}>
                {t(`presets.${p || 'none'}`)}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          {t('fields.severity')}
          <select value={form.severity} onChange={(e) => set('severity', e.target.value as SiteBannerSeverity)} className={cn(inputClass, 'mt-1')}>
            {SITE_BANNER_SEVERITIES.map((s) => (
              <option key={s} value={s}>
                {t(`severities.${s}`)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {form.preset === 'maintenance' && (
        <label className={label}>
          {t('fields.at')}
          <input type="datetime-local" value={form.at} onChange={(e) => set('at', e.target.value)} className={cn(inputClass, 'mt-1')} />
        </label>
      )}
      <label className={label}>
        {t('fields.customText')}
        <textarea value={form.customText} onChange={(e) => set('customText', e.target.value)} rows={3} maxLength={300} className={cn(inputClass, 'mt-1')} />
        <span className="mt-1 block text-xs font-normal text-muted-foreground">{t('customTextHint')}</span>
      </label>
      <label className={label}>
        {t('fields.expiresAt')}
        <input type="datetime-local" value={form.expiresAt} onChange={(e) => set('expiresAt', e.target.value)} className={cn(inputClass, 'mt-1')} />
        <span className="mt-1 block text-xs font-normal text-muted-foreground">{t('expiresHint')}</span>
      </label>

      <div>
        <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{t('preview')}</p>
        {hasContent ? (
          <SiteBannerView banner={preview} className="mt-2" />
        ) : (
          <p className="mt-2 rounded-lg border border-dashed border-border p-4 text-center text-sm text-muted-foreground">{t('previewEmpty')}</p>
        )}
      </div>

      <div className="border-t border-border pt-4">
        <button type="button" onClick={save} disabled={pending} className={buttonClass.primary}>
          {t('save')}
        </button>
      </div>
    </div>
  );
}
