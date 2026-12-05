'use client';

import { useState, useTransition } from 'react';
import { Eye, Pencil } from 'lucide-react';
import { useTranslations } from 'next-intl';
import {
  createChangelogEntry,
  deleteChangelogEntry,
  publishChangelogEntry,
  saveChangelogEntry,
  unpublishChangelogEntry,
  type AdminChangelogResult
} from '@/app/[locale]/(dashboard)/admin/changelog/actions';
import { BlogMarkdown } from '@/components/blog-markdown';
import { buttonClass, inputClass } from '@/components/modal';
import { toast } from '@/components/toaster';
import { useRouter } from '@/i18n/navigation';
import { CHANGELOG_LOCALES, type AdminChangelogEntry, type AdminChangelogInput } from '@/lib/admin-changelog';
import { CHANGELOG_KINDS, type ChangelogKind } from '@/lib/changelog';
import { cn } from '@/lib/utils';

const ERRORS = ['slug_taken', 'series_locale_taken'];

/** `datetime-local` wants local time without a zone; the backend wants an instant. */
function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

/**
 * Staff editor for one changelog row (one language of one change). Rows of
 * the same change share the series key; publishing the first one posts it
 * to Discord when the webhook is set.
 */
export function ChangelogEditor({
  entry,
  series
}: {
  entry: AdminChangelogEntry | null;
  series: { seriesKey: string; kind: ChangelogKind; publishedAt: string | null } | null;
}) {
  const t = useTranslations('adminChangelog');
  const tKind = useTranslations('whatsNew.kind');
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [preview, setPreview] = useState(false);
  const [form, setForm] = useState({
    locale: entry?.locale ?? 'cs',
    slug: entry?.slug ?? series?.seriesKey ?? '',
    seriesKey: entry?.seriesKey ?? series?.seriesKey ?? '',
    title: entry?.title ?? '',
    body: entry?.body ?? '',
    kind: entry?.kind ?? series?.kind ?? ('new' as ChangelogKind),
    publishedAt: toLocalInput(entry?.publishedAt ?? series?.publishedAt ?? null)
  });
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((f) => ({ ...f, [key]: value }));

  const input = (): AdminChangelogInput => ({
    locale: form.locale,
    slug: form.slug.trim(),
    ...(form.seriesKey.trim() ? { series_key: form.seriesKey.trim() } : {}),
    title: form.title,
    body: form.body,
    kind: form.kind,
    published_at: form.publishedAt ? new Date(form.publishedAt).toISOString() : null
  });

  const act = <T,>(call: () => Promise<AdminChangelogResult<T>>, done: string, then?: (data: T) => void) =>
    startTransition(async () => {
      const res = await call();
      if (!res.ok) {
        toast({ text: ERRORS.includes(res.error) ? t(`errors.${res.error}`) : t('errors.generic'), tone: 'err' });
        return;
      }
      toast({ text: done, tone: 'ok' });
      then?.(res.data);
      router.refresh();
    });

  const save = () =>
    entry
      ? act(() => saveChangelogEntry(entry.id, input()), t('saved'))
      : act(() => createChangelogEntry(input()), t('saved'), (row) => router.push(`/admin/changelog/${row.id}`));

  const label = 'block text-sm font-medium';
  return (
    <div className="space-y-4 rounded-xl border border-border bg-card p-5">
      <div className="grid gap-4 sm:grid-cols-3">
        <label className={label}>
          {t('fields.locale')}
          <select value={form.locale} onChange={(e) => set('locale', e.target.value)} className={cn(inputClass, 'mt-1')}>
            {CHANGELOG_LOCALES.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          {t('fields.kind')}
          <select value={form.kind} onChange={(e) => set('kind', e.target.value as ChangelogKind)} className={cn(inputClass, 'mt-1')}>
            {CHANGELOG_KINDS.map((k) => (
              <option key={k} value={k}>
                {tKind(k)}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          {t('fields.publishedAt')}
          <input type="datetime-local" value={form.publishedAt} onChange={(e) => set('publishedAt', e.target.value)} className={cn(inputClass, 'mt-1')} />
        </label>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={label}>
          {t('fields.slug')}
          <input value={form.slug} onChange={(e) => set('slug', e.target.value)} pattern="[a-z0-9-]+" className={cn(inputClass, 'mt-1 font-mono')} />
        </label>
        <label className={label}>
          {t('fields.seriesKey')}
          <input value={form.seriesKey} onChange={(e) => set('seriesKey', e.target.value)} placeholder={form.slug} className={cn(inputClass, 'mt-1 font-mono')} />
        </label>
      </div>
      <p className="text-xs text-muted-foreground">{t('seriesHint')}</p>
      <label className={label}>
        {t('fields.title')}
        <input value={form.title} onChange={(e) => set('title', e.target.value)} maxLength={200} className={cn(inputClass, 'mt-1')} />
      </label>
      <div>
        <div className="flex items-center justify-between">
          <span className={label}>{t('fields.body')}</span>
          <button type="button" onClick={() => setPreview((p) => !p)} className={buttonClass.ghost}>
            {preview ? <Pencil className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
            {preview ? t('edit') : t('preview')}
          </button>
        </div>
        {preview ? (
          <div className="mt-1 rounded-lg border border-border p-4">
            <BlogMarkdown body={form.body} />
          </div>
        ) : (
          <textarea value={form.body} onChange={(e) => set('body', e.target.value)} rows={14} className={cn(inputClass, 'mt-1 font-mono')} />
        )}
        <p className="mt-1 text-xs text-muted-foreground">{t('bodyHint')}</p>
      </div>

      <div className="flex flex-wrap gap-2 border-t border-border pt-4">
        <button type="button" onClick={save} disabled={pending} className={buttonClass.primary}>
          {t('save')}
        </button>
        {entry &&
          (entry.published ? (
            <button type="button" onClick={() => act(() => unpublishChangelogEntry(entry.id), t('unpublished'))} disabled={pending} className={buttonClass.secondary}>
              {t('unpublish')}
            </button>
          ) : (
            <button type="button" onClick={() => act(() => publishChangelogEntry(entry.id), t('publishedToast'))} disabled={pending} className={buttonClass.secondary}>
              {t('publish')}
            </button>
          ))}
        {entry && (
          <button
            type="button"
            onClick={() => {
              if (window.confirm(t('deleteConfirm'))) act(() => deleteChangelogEntry(entry.id), t('deleted'), () => router.push('/admin/changelog'));
            }}
            disabled={pending}
            className={cn(buttonClass.ghost, 'ml-auto text-destructive')}
          >
            {t('delete')}
          </button>
        )}
      </div>
      {entry?.published && <p className="text-xs text-muted-foreground">{entry.announcedAt ? t('announcedHint') : t('notAnnouncedHint')}</p>}
    </div>
  );
}
