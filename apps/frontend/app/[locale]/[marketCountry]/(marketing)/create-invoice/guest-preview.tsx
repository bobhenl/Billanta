'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { Eye, Loader2, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { InvoicePdfModel } from '@faktur/cz-compliance';
import { PdfPages } from '@/components/invoice-look/pdf-pages';
import { drawInvoicePdf } from '@/lib/pdf-draw';
import { buttonClass } from '@/lib/ui-classes';
import { cn } from '@/lib/utils';

/** Pause in typing before the preview is drawn again. */
const DEBOUNCE_MS = 400;

export type GuestPreview =
  | { status: 'empty' }
  | { status: 'loading'; pdf: Blob | null }
  | { status: 'ready'; pdf: Blob; json: string }
  | { status: 'failed'; reason: 'rate_limited' | 'failed' };

/**
 * The guest invoice as the PDF it will be: the backend words it (the same
 * model its PDF is drawn from), the browser draws it with the same renderer
 * and fonts. `json` is the body the ready PDF was made from, so the download
 * can hand over exactly this file while the form still says the same.
 */
export function useGuestPreview(bodyJson: string | null): GuestPreview {
  const [state, setState] = useState<GuestPreview>({ status: 'empty' });
  useEffect(() => {
    if (!bodyJson) {
      setState({ status: 'empty' });
      return;
    }
    setState((s) => ({ status: 'loading', pdf: s.status === 'ready' || s.status === 'loading' ? s.pdf : null }));
    const abort = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch('/api/public/guest-invoice/model', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: bodyJson,
          signal: abort.signal
        });
        if (!res.ok) {
          if (!abort.signal.aborted) setState({ status: 'failed', reason: res.status === 429 ? 'rate_limited' : 'failed' });
          return;
        }
        const model = (await res.json()) as InvoicePdfModel;
        const bytes = await drawInvoicePdf(model, '/api/public/pdf-fonts');
        if (!abort.signal.aborted) setState({ status: 'ready', pdf: new Blob([bytes as BlobPart], { type: 'application/pdf' }), json: bodyJson });
      } catch {
        if (!abort.signal.aborted) setState({ status: 'failed', reason: 'failed' });
      }
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [bodyJson]);
  return state;
}

function PreviewBody({ preview, maxHeight, onDrawError }: { preview: GuestPreview; maxHeight?: string; onDrawError: () => void }) {
  const t = useTranslations('invoiceLook.preview');
  const pdf = preview.status === 'ready' ? preview.pdf : preview.status === 'loading' ? preview.pdf : null;
  return (
    <div className="relative">
      {pdf ? (
        <div className={cn('transition-opacity', preview.status === 'loading' && 'opacity-60')}>
          <PdfPages pdf={pdf} label={t('page')} maxHeight={maxHeight} onError={onDrawError} />
        </div>
      ) : (
        <div className="flex aspect-[210/297] w-full items-center justify-center rounded-sm border border-dashed border-border bg-muted/30 p-6 text-center text-sm text-muted-foreground">
          {preview.status === 'loading' ? (
            <Loader2 className="h-5 w-5 animate-spin" aria-label={t('loading')} />
          ) : preview.status === 'failed' ? (
            t(preview.reason === 'rate_limited' ? 'rateLimited' : 'failed')
          ) : (
            t('empty')
          )}
        </div>
      )}
      {pdf && preview.status === 'loading' && (
        <Loader2 className="absolute right-2 top-2 h-4 w-4 animate-spin text-muted-foreground" aria-label={t('loading')} />
      )}
    </div>
  );
}

/**
 * Wide screens: the preview sticks next to the form, its first page as tall
 * as the screen allows, with the download under it. Below lg there is no
 * side panel; a "Náhled" button at the bottom opens it as a full-screen sheet.
 */
export function GuestPreviewPanel({
  preview,
  wide,
  actions,
  sheetAction,
  onDrawError
}: {
  preview: GuestPreview;
  wide: boolean;
  /** Under the preview on wide screens: the download and its messages. */
  actions: ReactNode;
  /** The download in the sheet; the messages stay in the form, so the sheet closes on click. */
  sheetAction: ReactNode;
  onDrawError: () => void;
}) {
  const t = useTranslations('invoiceLook.preview');
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (wide) setOpen(false);
  }, [wide]);
  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', close);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', close);
      document.body.style.overflow = overflow;
    };
  }, [open]);

  if (wide) {
    return (
      <aside aria-label={t('title')} className="sticky top-20 space-y-3">
        <h2 className="text-sm font-semibold text-muted-foreground">{t('title')}</h2>
        {/* Room for the navbar, the heading and the download under the page. */}
        <PreviewBody preview={preview} maxHeight="calc(100vh - 15rem)" onDrawError={onDrawError} />
        {actions}
      </aside>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          buttonClass.secondary,
          // lg:hidden: until the media query runs after hydration, wide screens must not flash it.
          'fixed left-1/2 z-40 -translate-x-1/2 shadow-lg lg:hidden',
          'bottom-[calc(var(--tabbar-h)+12px+env(safe-area-inset-bottom,0px))] md:bottom-4'
        )}
      >
        <Eye className="h-4 w-4" aria-hidden="true" />
        {t('open')}
      </button>
      {open && (
        <div role="dialog" aria-modal="true" aria-label={t('title')} className="fixed inset-0 z-[70] flex flex-col bg-background">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <h2 className="text-base font-bold">{t('title')}</h2>
            <button type="button" onClick={() => setOpen(false)} className={buttonClass.ghost} aria-label={t('close')}>
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto bg-muted/40 p-3">
            <PreviewBody preview={preview} onDrawError={onDrawError} />
          </div>
          <div
            className="border-t border-border bg-card p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))]"
            onClick={() => setTimeout(() => setOpen(false))}
          >
            {sheetAction}
          </div>
        </div>
      )}
    </>
  );
}
