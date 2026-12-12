'use client';

import { useEffect, useState } from 'react';
import { Copy, Download, FilePlus2, Loader2, Save, Trash2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { standardVatRate } from '@faktur/cz-compliance';
import { Link, useRouter } from '@/i18n/navigation';
import { ConfirmModal } from '@/components/modal';
import { buttonClass } from '@/lib/ui-classes';
import { intlLocale } from '@/i18n/locales';
import { forgetGuestInvoices, readGuestInvoices, type GuestInvoiceBody } from '@/lib/guest-invoices';
import {
  forgetGuestInvoice,
  guestInvoiceTotal,
  guestPdfBody,
  guestPdfFileName,
  hasUnfinishedDraft,
  newestFirst,
  readGuestProfile,
  templateDraft,
  writeGuestDraft
} from '@/lib/guest-invoice-history';

type Pending = { kind: 'one'; invoice: GuestInvoiceBody } | { kind: 'all' } | { kind: 'template'; invoice: GuestInvoiceBody };

const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * The invoices this browser kept from /create-invoice (`lib/guest-invoices.ts`).
 * Read after mount: the server render cannot see localStorage.
 */
export function GuestInvoiceList() {
  const t = useTranslations('guestHistory');
  const tForm = useTranslations('guestInvoice');
  const locale = useLocale();
  const router = useRouter();
  const [history, setHistory] = useState<GuestInvoiceBody[] | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setHistory(readGuestInvoices()), []);

  async function download(invoice: GuestInvoiceBody) {
    setError(null);
    setDownloading(invoice.invoiceNumber);
    try {
      // The same endpoint and body as the form's download, so the PDF comes out the same.
      const res = await fetch('/api/public/guest-invoice', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(guestPdfBody(invoice))
      });
      if (!res.ok) {
        setError(res.status === 429 ? tForm('errors.rateLimited') : res.status === 503 ? tForm('errors.busy') : tForm('errors.failed'));
        return;
      }
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = guestPdfFileName(invoice);
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setError(tForm('errors.failed'));
    } finally {
      setDownloading(null);
    }
  }

  function startFromTemplate(invoice: GuestInvoiceBody) {
    const today = isoDay(new Date());
    const country = typeof invoice.country === 'string' ? invoice.country : 'CZ';
    writeGuestDraft(
      templateDraft(invoice, {
        history: history ?? [],
        today,
        now: Date.now(),
        savedProfile: readGuestProfile(),
        defaultVatRate: String(standardVatRate(country, today) ?? 0)
      })
    );
    router.push('/create-invoice');
  }

  function confirm() {
    if (!pending) return;
    if (pending.kind === 'one') setHistory(forgetGuestInvoice(pending.invoice.invoiceNumber));
    else if (pending.kind === 'all') {
      forgetGuestInvoices();
      setHistory([]);
    } else startFromTemplate(pending.invoice);
    setPending(null);
  }

  if (history === null) {
    return (
      <p className="mt-8 flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        {t('loading')}
      </p>
    );
  }

  if (history.length === 0) {
    return (
      <div className="mt-8 rounded-xl border border-dashed border-border bg-card p-6 text-center">
        <p className="text-sm text-muted-foreground">{t('empty')}</p>
        <Link href="/create-invoice" className={`${buttonClass.primary} mt-4`}>
          <FilePlus2 className="h-4 w-4" aria-hidden="true" />
          {t('emptyCta')}
        </Link>
      </div>
    );
  }

  const dateFormat = new Intl.DateTimeFormat(intlLocale(locale), { dateStyle: 'medium' });
  const formatDate = (iso: string) => {
    const time = Date.parse(`${iso}T12:00:00`);
    return Number.isNaN(time) ? iso : dateFormat.format(time);
  };
  const formatMoney = (amount: number, currency: unknown) => {
    try {
      return new Intl.NumberFormat(intlLocale(locale), { style: 'currency', currency: typeof currency === 'string' && currency ? currency : 'CZK' }).format(amount);
    } catch {
      return `${amount} ${String(currency ?? '')}`;
    }
  };

  return (
    <>
      <div className="mt-8 flex flex-wrap items-center gap-2">
        <Link href="/create-invoice" className={buttonClass.primary}>
          <FilePlus2 className="h-4 w-4" aria-hidden="true" />
          {t('newInvoice')}
        </Link>
        <button type="button" className={`${buttonClass.ghost} ml-auto`} onClick={() => setPending({ kind: 'all' })}>
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          {t('deleteAll')}
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-4 text-sm text-destructive">
          {error}
        </p>
      )}
      <ul className="mt-4 divide-y divide-border rounded-xl border border-border bg-card">
        {newestFirst(history).map((invoice) => (
          <li key={invoice.invoiceNumber} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4">
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">
                {invoice.invoiceNumber}
                {invoice.documentType !== 'invoice' && <span className="ml-2 text-xs font-normal text-muted-foreground">{t(`documentTypes.${invoice.documentType === 'credit_note' ? 'credit_note' : 'proforma'}`)}</span>}
              </p>
              <p className="truncate text-sm text-muted-foreground">
                {invoice.customer?.name || t('noCustomer')} · {formatDate(invoice.issueDate)}
              </p>
            </div>
            <p className="text-sm font-semibold tabular-nums">{formatMoney(guestInvoiceTotal(invoice), invoice.currency)}</p>
            <div className="flex w-full flex-wrap gap-1 sm:w-auto">
              <button type="button" className={buttonClass.secondary} disabled={downloading !== null} onClick={() => download(invoice)}>
                {downloading === invoice.invoiceNumber ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Download className="h-4 w-4" aria-hidden="true" />}
                {t('download')}
              </button>
              <button
                type="button"
                className={buttonClass.ghost}
                onClick={() => (hasUnfinishedDraft() ? setPending({ kind: 'template', invoice }) : startFromTemplate(invoice))}
              >
                <Copy className="h-4 w-4" aria-hidden="true" />
                {t('template')}
              </button>
              <button type="button" className={buttonClass.ghost} aria-label={t('deleteOne', { number: invoice.invoiceNumber })} onClick={() => setPending({ kind: 'one', invoice })}>
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span className="sm:sr-only">{t('delete')}</span>
              </button>
            </div>
          </li>
        ))}
      </ul>

      <div className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-primary/30 bg-accent/40 p-4 text-sm">
        <Save className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
        <p className="min-w-0 flex-1 text-muted-foreground">{t('accountText')}</p>
        <Link href="/signup?from=guest" className={buttonClass.primary}>
          {t('accountCta')}
        </Link>
      </div>

      <ConfirmModal
        open={pending !== null}
        onClose={() => setPending(null)}
        onConfirm={confirm}
        danger={pending?.kind !== 'template'}
        title={pending?.kind === 'all' ? t('confirmAll.title') : pending?.kind === 'template' ? t('confirmTemplate.title') : t('confirmOne.title', { number: pending?.invoice.invoiceNumber ?? '' })}
        body={pending?.kind === 'all' ? t('confirmAll.body') : pending?.kind === 'template' ? t('confirmTemplate.body') : t('confirmOne.body')}
        confirmLabel={pending?.kind === 'template' ? t('confirmTemplate.confirm') : t('delete')}
        backLabel={t('back')}
      />
    </>
  );
}
