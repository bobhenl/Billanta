'use client';

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import type { HomeCurrency } from '@faktur/cz-compliance';
import { Link } from '@/i18n/navigation';
import { formatDate, formatMoney, fxLabelOf, rateQuote, rateSourceName, type InvoiceRow } from '@/lib/invoice-ui';
import { ConfidentialText } from '@/components/vault/confidential-text';
import { useOpenedTotals } from '@/components/vault/sealed-amounts';

const OPEN_DELAY_MS = 300;
const CLOSE_DELAY_MS = 150;

/**
 * Hover/focus popover shared by the amount tooltip and the customer card.
 * Opens after a short delay on mouse hover or on keyboard focus (never on a
 * tap, so a tap still opens the row), closes on leave, blur or Esc. The card
 * is `position: fixed` next to the trigger, so the table never shifts.
 */
function HoverPopover({
  trigger,
  children,
  onOpen,
  onClose,
  width = 288,
  interactive = false
}: {
  trigger: ReactNode;
  children: ReactNode;
  onOpen?: () => void;
  onClose?: () => void;
  width?: number;
  /** Holds a link: not a plain tooltip, and keyboard users can Tab into it. */
  interactive?: boolean;
}) {
  const id = useId();
  const wrapRef = useRef<HTMLSpanElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  const isOpen = useRef(false);
  const close = useCallback(() => {
    clear();
    if (!isOpen.current) return;
    isOpen.current = false;
    setPos(null);
    onClose?.();
  }, [onClose]);
  const open = useCallback(() => {
    clear();
    const rect = wrapRef.current?.getBoundingClientRect();
    if (!rect || isOpen.current) return;
    isOpen.current = true;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    setPos({ top: rect.bottom + 6, left });
    onOpen?.();
  }, [onOpen, width]);
  const later = (fn: () => void, ms: number) => {
    clear();
    timer.current = setTimeout(fn, ms);
  };

  useEffect(() => {
    if (!pos) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Focus inside the card would be lost with it: hand it back to the trigger.
      if (wrapRef.current?.contains(document.activeElement)) (wrapRef.current.firstElementChild as HTMLElement | null)?.focus();
      close();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [pos, close]);
  useEffect(() => clear, []);

  return (
    <span
      ref={wrapRef}
      className="inline-block"
      onPointerEnter={(e) => {
        if (e.pointerType !== 'mouse') return;
        // Moving from the trigger into the card keeps it open.
        if (isOpen.current) clear();
        else later(open, OPEN_DELAY_MS);
      }}
      onPointerLeave={(e) => e.pointerType === 'mouse' && later(close, CLOSE_DELAY_MS)}
      onFocus={(e) => {
        // Keyboard focus only: a tap also focuses, but must just open the row.
        if (e.target === e.currentTarget.firstElementChild && e.target.matches(':focus-visible')) open();
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) close();
      }}
    >
      <span tabIndex={0} aria-describedby={pos ? id : undefined} className="rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">
        {trigger}
      </span>
      {pos && (
        <span
          id={id}
          role={interactive ? undefined : 'tooltip'}
          style={{ top: pos.top, left: pos.left, width }}
          className="fixed z-50 block cursor-default rounded-lg border border-border bg-card p-3 text-left text-xs font-normal leading-relaxed text-foreground shadow-lg"
          onClick={(e) => e.stopPropagation()}
        >
          {children}
        </span>
      )}
    </span>
  );
}

/** The total cell: home-currency equivalent at the stored rate, or the VAT split at home. */
export function AmountHover({ row, home = 'CZK', children }: { row: InvoiceRow; home?: HomeCurrency; children: ReactNode }) {
  const t = useTranslations('invoices.hover');
  const locale = useLocale();
  // Sealed amounts: the breakdown appears once this tab has opened the totals.
  const { opened } = useOpenedTotals([row.encAmounts]);
  const sealed = row.encAmounts ? opened?.get(row.encAmounts) : undefined;
  const total = sealed ? sealed.totalWithVat : row.encAmounts ? null : row.total;
  const totalVat = sealed ? sealed.totalVat : row.encAmounts ? null : row.totalVat;
  const totalWithoutVat = sealed ? sealed.totalWithoutVat : row.encAmounts ? null : row.totalWithoutVat;
  const rate = row.exchangeRate ? Number(row.exchangeRate) : null;
  let info: string | null = null;
  if (total == null || totalVat == null || totalWithoutVat == null) {
    info = null;
  } else if (row.currency !== home && rate) {
    const amount = formatMoney(total * rate, home, locale);
    const quote = rateQuote(rate, row.currency, home);
    const rateText = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 3 }).format(quote.value);
    const vars = { amount, rate: rateText, pair: quote.pair, source: rateSourceName(row.exchangeRateMode, home) };
    const fx = fxLabelOf(row);
    if (fx.kind === 'annual' && fx.year) info = t('fxAnnual', { ...vars, year: fx.year });
    else if (fx.kind === 'manual' || fx.kind === 'hidden') info = t('fxManual', vars);
    else {
      const date = formatDate('date' in fx ? fx.date : (row.taxableSupplyDate ?? row.issueDate), locale);
      info = date ? t('fx', { ...vars, date }) : t('fxNoDate', vars);
    }
  } else if (row.currency === home && totalVat !== 0) {
    info = t('breakdown', { base: formatMoney(totalWithoutVat, home, locale), vat: formatMoney(totalVat, home, locale) });
  }
  if (!info) return <>{children}</>;
  return (
    <HoverPopover trigger={children} width={260}>
      {info}
    </HoverPopover>
  );
}

interface ContactSummary {
  id: string;
  legalName: string;
  email: string | null;
  ico: string | null;
  country: string;
  invoiceCount: number;
  overdueCount: number;
  lastInvoiceDate: string | null;
  byCurrency: { currency: string; invoiceCount: number; invoiced: number; unpaid: number; overdue: number }[];
}

// Per-session cache: one request per contact, shared by every row of that contact.
const summaryCache = new Map<string, ContactSummary>();

/** The customer cell: a small contact card, fetched on first hover/focus. */
export function ContactHover({ contactId, children }: { contactId: string | null; children: ReactNode }) {
  const t = useTranslations('invoices.hover');
  const locale = useLocale();
  const [data, setData] = useState<ContactSummary | null>(contactId ? summaryCache.get(contactId) ?? null : null);
  const [failed, setFailed] = useState(false);
  const abort = useRef<AbortController | null>(null);

  const onOpen = useCallback(() => {
    if (!contactId) return;
    const cached = summaryCache.get(contactId);
    if (cached) return setData(cached);
    abort.current?.abort();
    const ctrl = new AbortController();
    abort.current = ctrl;
    setFailed(false);
    fetch(`/api/contacts/${contactId}/summary`, { signal: ctrl.signal })
      .then((res) => (res.ok ? (res.json() as Promise<ContactSummary>) : Promise.reject(new Error(String(res.status)))))
      .then((summary) => {
        summaryCache.set(contactId, summary);
        setData(summary);
      })
      .catch(() => !ctrl.signal.aborted && setFailed(true));
  }, [contactId]);
  // Leaving before the answer arrives cancels the request.
  const onClose = useCallback(() => abort.current?.abort(), []);
  useEffect(() => () => abort.current?.abort(), []);

  if (!contactId) return <>{children}</>;
  const money = (n: number, c: string) => formatMoney(n, c, locale);
  return (
    <HoverPopover trigger={children} onOpen={onOpen} onClose={onClose} interactive>
      {!data ? (
        <span className="text-muted-foreground">{failed ? t('error') : t('loading')}</span>
      ) : (
        <span className="block space-y-1.5">
          <span className="block">
            <span className="block text-sm font-semibold"><ConfidentialText value={data.legalName} compact /></span>
            {data.email && <span className="block truncate text-muted-foreground"><ConfidentialText value={data.email} compact /></span>}
            <span className="block text-muted-foreground">
              {data.ico ? `${t('ico')} ${data.ico} · ` : ''}
              {data.country}
            </span>
          </span>
          {data.invoiceCount === 0 ? (
            <span className="block text-muted-foreground">{t('none')}</span>
          ) : (
            <span className="block space-y-1 border-t border-border pt-1.5">
              <span className="block font-medium">{t('count', { count: data.invoiceCount })}</span>
              {data.byCurrency.map((c) => (
                <span key={c.currency} className="grid grid-cols-[1fr_auto] gap-x-3 tabular-nums">
                  <span className="text-muted-foreground">{t('invoiced')}</span>
                  <span className="text-right"><span className="amount">{money(c.invoiced, c.currency)}</span></span>
                  {c.unpaid > 0 && (
                    <>
                      <span className="text-muted-foreground">{t('unpaid')}</span>
                      <span className="text-right"><span className="amount">{money(c.unpaid, c.currency)}</span></span>
                    </>
                  )}
                  {c.overdue > 0 && (
                    <>
                      <span className="text-destructive">{t('overdue')}</span>
                      <span className="text-right font-semibold text-destructive"><span className="amount">{money(c.overdue, c.currency)}</span></span>
                    </>
                  )}
                </span>
              ))}
              {data.lastInvoiceDate && (
                <span className="block text-muted-foreground">
                  {t('last')}: {formatDate(data.lastInvoiceDate, locale)}
                </span>
              )}
            </span>
          )}
          <Link href={`/contacts/${data.id}`} className="inline-block font-medium text-primary hover:underline">
            {t('open')}
          </Link>
        </span>
      )}
    </HoverPopover>
  );
}
