'use client';

import { MoneySum, SealedTotal } from '@/components/vault/sealed-amounts';
import type { HomeCurrency } from '@faktur/cz-compliance';
import { Fragment, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Ban,
  CheckCircle2,
  ChevronDown,
  Columns3,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Lock,
  MoreHorizontal,
  Pencil,
  Plus,
  Repeat2,
  Send,
  Stamp,
  Trash2
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Link, useRouter } from '@/i18n/navigation';
import { buttonClass } from '@/lib/ui-classes';
import { toast } from '@/components/toaster';
import { useCanDo, useCanWrite } from '@/components/access-provider';
import { ColorDot } from '@/components/color-dot';
import { EmptyState } from '@/components/empty-state';
import { LockBadge } from '@/components/record-lock';
import { ConfirmModal } from '@/components/modal';
import {
  buyerDetailsState,
  CONVERSIONS,
  displayStatus,
  formatDate,
  formatMoney,
  STATUS_BADGE_CLASSES,
  TYPE_BADGE_CLASSES,
  type InvoiceRow
} from '@/lib/invoice-ui';
import { COLUMNS_KEY, INLINE_KEY, readJson, SORT_KEY, VIEW_EVENT, writeJson } from '@/lib/invoice-list-prefs';
import { startNavProgress } from '@/components/nav-progress';
import { cn } from '@/lib/utils';
import { menuPosition, type MenuPosition } from '@/lib/menu-position';
import type { TaxPartner } from '@/lib/net-income';
import { type PartnerColor, partnerColors, partnerTags } from '../reports/net-income/shares-picker';
import { AmountHover, ContactHover } from './invoice-hover-cards';
import { useConvertDocument } from '@/components/vault/use-convert';
import { ConfidentialText } from '@/components/vault/confidential-text';
import { useOpenedFields } from '@/components/vault/opened-contacts';
import {
  cancelInvoice,
  deleteInvoice,
  issueInvoice,
  markInvoicePaid,
  sendInvoice,
  type ActionResult
} from './actions';

const COLUMNS = [
  'number',
  'type',
  'customer',
  'issueDate',
  'dueDate',
  'paidAt',
  'sentAt',
  'variableSymbol',
  'totalWithoutVat',
  'total',
  'status',
  'partners'
] as const;
type Column = (typeof COLUMNS)[number];
const DEFAULT_COLUMNS: Column[] = ['number', 'type', 'customer', 'issueDate', 'dueDate', 'total', 'status'];
const NUMERIC: Column[] = ['totalWithoutVat', 'total'];
/** Only what "Po zdanění" counts gets a split (as on the invoice detail). */
const SPLIT_TYPES = new Set(['invoice', 'credit_note']);

/** The partners an invoice belongs to (weight > 0) with their percentage; the defaults when it has no own split. */
function splitOf(row: InvoiceRow, partners: TaxPartner[]): { own: boolean; parts: { partner: TaxPartner; percent: number }[] } | null {
  if (partners.length < 2 || !SPLIT_TYPES.has(row.documentType)) return null;
  const own = row.partnerShares && Object.values(row.partnerShares).some((w) => w > 0) ? row.partnerShares : null;
  const weight = (p: TaxPartner) => Math.max(0, (own ? own[p.id] : p.share) ?? 0);
  const sum = partners.reduce((s, p) => s + weight(p), 0);
  if (sum <= 0) return null;
  return { own: Boolean(own), parts: partners.filter((p) => weight(p) > 0).map((partner) => ({ partner, percent: Math.round((weight(partner) / sum) * 100) })) };
}

/** Sort keys beyond the columns: creation order, days overdue and the balance still due. */
const EXTRA_SORTS = ['createdAt', 'overdue', 'amountDue', 'taxableDate'] as const;
type SortKey = Column | (typeof EXTRA_SORTS)[number];
type Sort = { key: SortKey; dir: 'asc' | 'desc' } | null;
const SORT_KEYS: readonly SortKey[] = [...COLUMNS, ...EXTRA_SORTS];
/** The sort menu (VoxelRank-style), as `key:dir`; '' = the server's order (newest created first). */
const SORT_OPTIONS = [
  'issueDate:desc',
  'issueDate:asc',
  'createdAt:asc',
  'dueDate:asc',
  'dueDate:desc',
  'overdue:desc',
  'total:desc',
  'total:asc',
  'amountDue:desc',
  'totalWithoutVat:desc',
  'customer:asc',
  'customer:desc',
  'number:desc',
  'number:asc',
  'paidAt:desc',
  'sentAt:desc',
  'taxableDate:desc',
  'variableSymbol:asc',
  'status:asc',
  'type:asc'
] as const;

function readColumns(defaults: Column[]): Column[] {
  const raw = readJson<unknown>(COLUMNS_KEY, null);
  if (Array.isArray(raw)) {
    const cols = raw.filter((c): c is Column => COLUMNS.includes(c as Column));
    if (cols.length) return cols;
  }
  return defaults;
}

function readSort(): Sort {
  const raw = readJson<Sort>(SORT_KEY, null);
  return raw && SORT_KEYS.includes(raw.key) && (raw.dir === 'asc' || raw.dir === 'desc') ? raw : null;
}

/** What a column sorts by; empty values always go last. */
function sortValue(row: InvoiceRow, key: SortKey, partners: TaxPartner[]): string | number | null {
  switch (key) {
    case 'partners': {
      const split = splitOf(row, partners);
      const tags = partnerTags(partners);
      return split ? split.parts.map((p) => tags[p.partner.id]).join(' ') : null;
    }
    case 'createdAt':
      return row.createdAt;
    case 'taxableDate':
      return row.taxableSupplyDate;
    case 'overdue':
      return row.isOverdue && row.dueDate ? Date.now() - Date.parse(row.dueDate) : null;
    case 'amountDue':
      return row.status === 'issued' && row.total != null ? row.total - Number(row.amountPaid ?? 0) : null;
    case 'number':
      return row.invoiceNumber;
    case 'type':
      return row.documentType;
    case 'customer':
      return row.contactName;
    case 'issueDate':
      return row.issueDate;
    case 'dueDate':
      return row.dueDate;
    case 'paidAt':
      return row.paidAt;
    case 'sentAt':
      return row.sentAt;
    case 'variableSymbol':
      return row.variableSymbol;
    case 'totalWithoutVat':
      return row.totalWithoutVat;
    case 'total':
      return row.total;
    case 'status':
      return displayStatus(row);
  }
}

const CUSTOMER_FIELDS = ['contactName'] as const;

/**
 * The invoice list: whole rows open the detail, a "⋯" menu per row carries
 * the state-dependent actions, checkboxes enable bulk actions, and the
 * visible columns are the viewer's choice (remembered in this browser).
 */
export function InvoicesTable({
  rows: storedRows,
  filtered,
  home = 'CZK',
  omit,
  newHref,
  partners = []
}: {
  rows: InvoiceRow[];
  filtered: boolean;
  home?: HomeCurrency;
  /** The tax model's partners (owners and admins only); 2+ add the M / R / D column. */
  partners?: TaxPartner[];
  /** Where the empty state's single call to action leads; no button without it. */
  newHref?: string;
  /** Columns that say the same thing on every row here (the customer on a contact's page). */
  omit?: Column[];
}) {
  // Důvěrný režim: encrypted customer names open here, so the list can sort by them.
  const rows = useOpenedFields(storedRows, CUSTOMER_FIELDS);
  const t = useTranslations('doc');
  const tList = useTranslations('invoices');
  const tStatus = useTranslations('invoices.status');
  const tGloss = useTranslations('glossary');
  const locale = useLocale();
  const tNet = useTranslations('netIncome');
  const router = useRouter();
  // Unnamed partners get the same fallback names (and so tags) as in the report and the detail picker.
  const named = useMemo(() => partners.map((p, i) => ({ ...p, name: p.name || tNet('partnerFallback', { n: i + 1 }) })), [partners, tNet]);
  const tags = useMemo(() => partnerTags(named), [named]);
  const colors = useMemo(() => partnerColors(named), [named]);
  const hasSplit = named.length >= 2;
  // Without a saved choice the split column is on wherever there is a split to show.
  const defaults = useMemo<Column[]>(() => (hasSplit ? [...DEFAULT_COLUMNS, 'partners'] : DEFAULT_COLUMNS), [hasSplit]);
  const hidden: Column[] = [...(omit ?? []), ...(hasSplit ? [] : (['partners'] as Column[]))];
  const [chosen, setColumns] = useState<Column[]>(defaults);
  const columns = chosen.filter((c) => !hidden.includes(c));
  const [chooserOpen, setChooserOpen] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [sort, setSort] = useState<Sort>(null);
  const [inline, setInline] = useState(false);
  const [pending, startTransition] = useTransition();
  // Selecting only feeds the bulk mark-paid/delete bar, so a read-only member gets no checkboxes at all.
  const canWriteArea = useCanWrite('invoices');
  const canCreate = useCanDo('invoices.create');
  const canCancel = useCanDo('invoices.cancel');
  const canEdit = canWriteArea && canCreate;
  const span = columns.length + (canEdit ? 2 : 1);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const empty = (
    <EmptyState
      framed={false}
      icon={FileText}
      title={filtered ? t('emptyFiltered') : tList('empty')}
      action={
        !filtered &&
        canEdit &&
        newHref && (
          <Link href={newHref} className={buttonClass.primary}>
            <Plus className="h-4 w-4" aria-hidden />
            {tList('newInvoice')}
          </Link>
        )
      }
    />
  );

  useEffect(() => {
    // Re-read when a saved view is applied (invoice-view-bar.tsx).
    const load = () => {
      setColumns(readColumns(defaults));
      setSort(readSort());
      setInline(readJson<boolean>(INLINE_KEY, false) === true);
    };
    load();
    window.addEventListener(VIEW_EVENT, load);
    return () => window.removeEventListener(VIEW_EVENT, load);
  }, [defaults]);
  useEffect(() => setSelected(new Set()), [rows]);

  const toggleColumn = (column: Column) => {
    setColumns((current) => {
      const next = current.includes(column) ? current.filter((c) => c !== column) : COLUMNS.filter((c) => c === column || current.includes(c));
      if (next.length === 0) return current;
      writeJson(COLUMNS_KEY, next);
      return next;
    });
  };

  /** A header click cycles: first direction -> the other one -> back to the server's order. */
  const cycleSort = (key: Column) => {
    const first = NUMERIC.includes(key) ? 'desc' : 'asc';
    const next: Sort = sort?.key !== key ? { key, dir: first } : sort.dir === first ? { key, dir: first === 'asc' ? 'desc' : 'asc' } : null;
    setSort(next);
    writeJson(SORT_KEY, next);
  };

  const toggleInline = () => {
    const next = !inline;
    setInline(next);
    writeJson(INLINE_KEY, next);
  };

  const sortedRows = useMemo(() => {
    if (!sort) return rows;
    const factor = sort.dir === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => {
      const x = sortValue(a, sort.key, named);
      const y = sortValue(b, sort.key, named);
      if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
      if (typeof x === 'number' && typeof y === 'number') return (x - y) * factor;
      return String(x).localeCompare(String(y), locale, { numeric: true }) * factor;
    });
  }, [rows, sort, locale, named]);

  const totalsByCurrency = useMemo(() => {
    // A sealed document has no server total: the footer adds it once this tab has opened it.
    const map = new Map<string, { plain: number; sealed: string[] }>();
    for (const row of rows) {
      if (row.status === 'cancelled' || row.documentType === 'quote') continue;
      const entry = map.get(row.currency) ?? { plain: 0, sealed: [] };
      if (row.encAmounts || row.total == null) entry.sealed.push(row.encAmounts ?? '');
      else entry.plain += row.total;
      map.set(row.currency, entry);
    }
    return [...map.entries()];
  }, [rows]);

  // Mixed currencies also get one total in the home currency, at each invoice's
  // own rate. Left out when a document has no rate or is sealed, so it never
  // shows a sum that silently misses something.
  const homeTotal = useMemo(() => {
    if (totalsByCurrency.length < 2) return null;
    let sum = 0;
    for (const row of rows) {
      if (row.status === 'cancelled' || row.documentType === 'quote') continue;
      if (row.encAmounts || row.total == null) return null;
      const rate = row.currency === home ? 1 : Number(row.exchangeRate);
      if (!rate) return null;
      sum += row.total * rate;
    }
    return sum;
  }, [rows, totalsByCurrency, home]);

  const runBulk = (label: string, ids: string[], fn: (id: string) => Promise<ActionResult<unknown>>) =>
    startTransition(async () => {
      const results = await Promise.all(ids.map((id) => fn(id)));
      const failed = results.filter((r) => !r.ok).length;
      toast({
        text: failed ? t('bulkPartial', { ok: ids.length - failed, failed }) : t('bulkDone', { action: label, count: ids.length }),
        tone: failed ? 'err' : 'ok'
      });
      router.refresh();
    });

  const selectedRows = rows.filter((r) => selected.has(r.id));
  const payable = selectedRows.filter((r) => r.status === 'issued' && r.documentType !== 'quote');
  const deletable = selectedRows.filter((r) => r.status === 'draft' || r.status === 'pending_review');

  const cell = (row: InvoiceRow, column: Column) => {
    switch (column) {
      case 'number':
        // The row and the phone card are click targets only; this link is what the keyboard,
        // screen readers and Ctrl/middle-click reach. It stops the click so the row does not navigate twice.
        return (
          <span className="inline-flex items-center gap-1 whitespace-nowrap font-mono text-xs font-semibold">
            <Link
              href={`/invoices/${row.id}`}
              onClick={(e) => {
                e.stopPropagation();
                if (!e.ctrlKey && !e.metaKey && !e.shiftKey) startNavProgress();
              }}
              className="rounded-sm underline-offset-2 hover:underline"
            >
              {row.invoiceNumber ?? <span className="font-sans font-normal italic text-muted-foreground">{t('unnumbered')}</span>}
            </Link>
            {/* Not the padlock: that one means "Skrýt detaily", this one who on the team sees it. */}
            <LockBadge level={row.accessLock} icon="person" />
          </span>
        );
      case 'type':
        return <span title={tGloss(`type.${row.documentType}`)} className={cn('whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold', TYPE_BADGE_CLASSES[row.documentType])}>{t(`type.${row.documentType}`)}</span>;
      case 'customer':
        // A locked invoice hides who it is for until the viewer re-enters their password.
        if (row.locked && row.contactName == null)
          return (
            <span className="inline-flex items-center gap-1.5 italic text-muted-foreground">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              {t('lockedRow')}
            </span>
          );
        return (
          <span className="inline-flex items-center gap-1.5 font-medium">
            <ColorDot color={row.contactColor} />
            <ContactHover contactId={row.contactId}>{row.contactName ? <ConfidentialText value={row.contactName} compact /> : <span className="font-normal italic text-muted-foreground">{t('noCustomer')}</span>}</ContactHover>
          </span>
        );
      case 'issueDate':
        return <span className="tabular-nums text-muted-foreground">{formatDate(row.issueDate, locale) ?? '–'}</span>;
      case 'dueDate':
        return <span className={cn('tabular-nums', row.isOverdue ? 'font-semibold text-destructive' : 'text-muted-foreground')}>{formatDate(row.dueDate, locale) ?? '–'}</span>;
      case 'paidAt':
        return <span className="tabular-nums text-muted-foreground">{formatDate(row.paidAt, locale) ?? '–'}</span>;
      case 'sentAt':
        return <span className="tabular-nums text-muted-foreground">{formatDate(row.sentAt, locale) ?? '–'}</span>;
      case 'variableSymbol':
        return <span className="font-mono text-xs text-muted-foreground">{row.variableSymbol ?? '–'}</span>;
      case 'totalWithoutVat':
        if (row.encAmounts || row.totalWithoutVat == null) return <span className="tabular-nums text-muted-foreground"><SealedTotal cipher={row.encAmounts} currency={row.currency} field="totalWithoutVat" compact /></span>;
        return <span className="tabular-nums text-muted-foreground"><span className="amount">{formatMoney(row.totalWithoutVat, row.currency, locale)}</span></span>;
      case 'total':
        // Sealed amounts: opened here; the hover breakdown comes from the opened totals.
        if (row.encAmounts || row.total == null)
          return (
            <span className="font-semibold tabular-nums">
              <AmountHover row={row} home={home}><SealedTotal cipher={row.encAmounts} currency={row.currency} compact /></AmountHover>
            </span>
          );
        return (
          <span className="font-semibold tabular-nums">
            <AmountHover row={row} home={home}><span className="amount">{formatMoney(row.total, row.currency, locale)}</span></AmountHover>
            {row.status === 'issued' && Number(row.amountPaid ?? 0) > 0 && (
              <span className="block text-xs font-medium text-success"><span className="amount">{t('partial.short', { amount: formatMoney(Number(row.amountPaid), row.currency, locale) })}</span></span>
            )}
          </span>
        );
      case 'partners':
        return <PartnerTags split={splitOf(row, named)} tags={tags} colors={colors} defaultLabel={t('partnerDefaultShares')} />;
      case 'status': {
        const status = displayStatus(row);
        const buyer = buyerDetailsState(row);
        return (
          <span className="inline-flex flex-wrap items-center gap-1">
            <span title={tGloss(`status.${status}`)} className={cn('inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold', STATUS_BADGE_CLASSES[status])}>
              {status === 'overdue' ? t('overdue') : tStatus(status)}
            </span>
            {row.source === 'profile_order' && (
              <span className="inline-flex whitespace-nowrap rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">{tList('profileOrder.badge')}</span>
            )}
            {row.source === 'marketplace' && (
              <span className="inline-flex whitespace-nowrap rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">{tList('marketplaceBadge')}</span>
            )}
            {buyer && (
              <span className={cn('inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold', buyer === 'waiting' ? 'bg-warning/15 text-warning' : 'bg-success/15 text-success')}>
                {tList(`buyerDetails.badge.${buyer}`)}
              </span>
            )}
          </span>
        );
      }
    }
  };

  return (
    <div className="mt-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-h-9 flex-wrap items-center gap-2 text-sm">
          {selected.size > 0 ? (
            <>
              <span className="font-semibold">{t('selected', { count: selected.size })}</span>
              {payable.length > 0 && (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => runBulk(t('actions.markPaid'), payable.map((r) => r.id), (id) => markInvoicePaid(id))}
                  className="inline-flex items-center gap-1 rounded-full bg-success/15 px-3 py-1.5 font-semibold text-success hover:bg-success/25"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {t('actions.markPaid')} ({payable.length})
                </button>
              )}
              {canCancel && deletable.length > 0 && (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => setConfirmDelete(true)}
                  className="ml-2 inline-flex items-center gap-1 rounded-full bg-destructive/10 px-3 py-1.5 font-semibold text-destructive hover:bg-destructive/20"
                >
                  <Trash2 className="h-4 w-4" />
                  {t('actions.delete')} ({deletable.length})
                </button>
              )}
              <button type="button" onClick={() => setSelected(new Set())} className="text-muted-foreground hover:text-primary">
                {t('clearSelection')}
              </button>
            </>
          ) : (
            <span className="text-muted-foreground">{t('count', { count: rows.length })}</span>
          )}
        </div>
        <div className="flex items-center gap-2">
        <label className="relative inline-flex items-center">
          <span className="sr-only">{tList('view.sortLabel')}</span>
          <ArrowUpDown className="pointer-events-none absolute left-3 h-4 w-4 text-muted-foreground" aria-hidden />
          <select
            value={sort ? `${sort.key}:${sort.dir}` : ''}
            onChange={(event) => {
              const [key, dir] = event.target.value.split(':') as [SortKey, 'asc' | 'desc'];
              const next: Sort = event.target.value ? { key, dir } : null;
              setSort(next);
              writeJson(SORT_KEY, next);
            }}
            className="h-9 max-w-[15rem] appearance-none rounded-full border border-border bg-background pl-9 pr-8 text-sm font-semibold text-foreground outline-none hover:bg-accent focus:border-primary"
          >
            <option value="">{tList('view.sort.default')}</option>
            {sort && !(SORT_OPTIONS as readonly string[]).includes(`${sort.key}:${sort.dir}`) && (
              <option value={`${sort.key}:${sort.dir}`}>
                {t(`columns.${sort.key as Column}`)} {sort.dir === 'asc' ? '↑' : '↓'}
              </option>
            )}
            {SORT_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {tList(`view.sort.${option.replace(':', '_')}`)}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-3 h-3.5 w-3.5 text-muted-foreground" aria-hidden />
        </label>
        <div className="relative">
          <button
            type="button"
            onClick={() => setChooserOpen((o) => !o)}
            className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-sm font-semibold hover:bg-accent hover:text-primary"
            aria-expanded={chooserOpen}
          >
            <Columns3 className="h-4 w-4" />
            {t('columnsButton')}
          </button>
          {chooserOpen && (
            <>
              <div className="fixed inset-0 z-30" onClick={() => setChooserOpen(false)} />
              <div className="absolute right-0 z-40 mt-1 w-56 rounded-xl border border-border bg-card p-2 shadow-lg">
                {COLUMNS.filter((c) => !hidden.includes(c)).map((column) => (
                  <label key={column} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-accent">
                    <input type="checkbox" checked={chosen.includes(column)} onChange={() => toggleColumn(column)} className="accent-[hsl(var(--primary))]" />
                    {t(`columns.${column}`)}
                  </label>
                ))}
                <div className="mt-1 border-t border-border pt-1">
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-accent" title={tList('view.inlineActionsHint')}>
                    <input type="checkbox" checked={inline} onChange={toggleInline} className="accent-[hsl(var(--primary))]" />
                    {tList('view.inlineActions')}
                  </label>
                  {sort && (
                    <button
                      type="button"
                      onClick={() => {
                        setSort(null);
                        writeJson(SORT_KEY, null);
                      }}
                      className="w-full rounded-lg px-2 py-1.5 text-left text-sm text-muted-foreground hover:bg-accent hover:text-primary"
                    >
                      {tList('view.resetSort')}
                    </button>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
        </div>
      </div>

      {/* Below md the column table cannot fit: number and customer on the left, amount and status on the right. */}
      <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card md:hidden">
        {rows.length === 0 && <li>{empty}</li>}
        {sortedRows.map((row) => (
          <li key={row.id} className={cn('flex flex-wrap items-center gap-2 px-3 py-3', selected.has(row.id) && 'bg-accent/40', row.status === 'cancelled' && 'opacity-60')}>
            {canEdit && (
              <input
                type="checkbox"
                aria-label={row.invoiceNumber ?? t('unnumbered')}
                checked={selected.has(row.id)}
                onChange={(e) =>
                  setSelected((s) => {
                    const next = new Set(s);
                    if (e.target.checked) next.add(row.id);
                    else next.delete(row.id);
                    return next;
                  })
                }
                className="h-5 w-5 shrink-0 accent-[hsl(var(--primary))]"
              />
            )}
            <div
              className="flex min-w-0 flex-1 cursor-pointer items-start justify-between gap-3"
              onClick={() => {
                startNavProgress();
                router.push(`/invoices/${row.id}`);
              }}
            >
              <div className="min-w-0 space-y-0.5 text-sm">
                <div className="truncate">{cell(row, 'customer')}</div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                  {cell(row, 'number')}
                  {cell(row, 'dueDate')}
                  {columns.includes('partners') && splitOf(row, named) && cell(row, 'partners')}
                </div>
              </div>
              <div className="shrink-0 space-y-1 text-right text-sm">
                <div>{cell(row, 'total')}</div>
                <div>{cell(row, 'status')}</div>
              </div>
            </div>
            <RowMenu row={row} inline={false} />
            {row.source.startsWith('ai_') && row.status === 'pending_review' && (
              <div className="flex w-full items-center gap-2 rounded-md bg-warning/10 px-2 py-1.5 text-xs font-medium text-warning">
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{tList('aiDisclaimer')}</span>
              </div>
            )}
          </li>
        ))}
      </ul>

      <div className="relative hidden overflow-x-auto rounded-xl border border-border bg-card md:block">
        {/* Without the wide customer column (a contact's own page) the table fits a narrower column, so the row menu is not scrolled out of view. */}
        <table className={cn('w-full border-collapse text-sm', columns.includes('customer') ? 'min-w-[720px]' : 'min-w-[600px]')}>
          <thead>
            <tr className="border-b border-border bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
              {canEdit && (
                <th className="w-10 px-3 py-3">
                  <input
                    type="checkbox"
                    aria-label={t('selectAll')}
                    checked={rows.length > 0 && selected.size === rows.length}
                    onChange={(e) => setSelected(e.target.checked ? new Set(rows.map((r) => r.id)) : new Set())}
                    className="accent-[hsl(var(--primary))]"
                  />
                </th>
              )}
              {columns.map((column) => {
                const active = sort?.key === column;
                const Icon = !active ? ArrowUpDown : sort.dir === 'asc' ? ArrowUp : ArrowDown;
                return (
                  <th
                    key={column}
                    aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                    className={cn('px-3 py-2 font-medium', NUMERIC.includes(column) && 'text-right')}
                  >
                    <button
                      type="button"
                      onClick={() => cycleSort(column)}
                      title={tList('view.sortBy')}
                      aria-label={t(`columns.${column}`)}
                      className={cn('group inline-flex items-center gap-1 rounded py-1 uppercase tracking-wide hover:text-foreground', active && 'text-foreground')}
                    >
                      {t(`columns.${column}`)}
                      <Icon className={cn('h-3 w-3', active ? 'opacity-100' : 'opacity-0 group-hover:opacity-60')} />
                    </button>
                  </th>
                );
              })}
              <th className={cn('px-2 py-3', inline ? 'w-40' : 'w-12')}>
                <span className="sr-only">{tList('columns.actions')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={span} className="p-0">
                  {empty}
                </td>
              </tr>
            )}
            {sortedRows.map((row) => (
              <Fragment key={row.id}>
                <tr
                  onClick={(e) => {
                    // A row is not a link, so Ctrl/Cmd-click and middle-click open the new tab by hand.
                    if (e.ctrlKey || e.metaKey || e.shiftKey) {
                      window.open(`/${locale}/invoices/${row.id}`, '_blank', 'noopener');
                      return;
                    }
                    startNavProgress();
                    router.push(`/invoices/${row.id}`);
                  }}
                  onAuxClick={(e) => {
                    if (e.button === 1) window.open(`/${locale}/invoices/${row.id}`, '_blank', 'noopener');
                  }}
                  className={cn(
                    'cursor-pointer border-b border-border transition-colors last:border-b-0 hover:bg-accent/50',
                    selected.has(row.id) && 'bg-accent/40',
                    row.status === 'cancelled' && 'opacity-60'
                  )}
                >
                  {canEdit && (
                    <td className="px-3 py-3" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        aria-label={row.invoiceNumber ?? t('unnumbered')}
                        checked={selected.has(row.id)}
                        onChange={(e) =>
                          setSelected((s) => {
                            const next = new Set(s);
                            if (e.target.checked) next.add(row.id);
                            else next.delete(row.id);
                            return next;
                          })
                        }
                        className="accent-[hsl(var(--primary))]"
                      />
                    </td>
                  )}
                  {columns.map((column) => (
                    <td key={column} className={cn('px-3 py-3', NUMERIC.includes(column) && 'text-right')}>
                      {cell(row, column)}
                    </td>
                  ))}
                  <td className="px-2 py-2 text-right" onClick={(e) => e.stopPropagation()}>
                    <RowMenu row={row} inline={inline} />
                  </td>
                </tr>
                {row.source.startsWith('ai_') && row.status === 'pending_review' && (
                  <tr className="border-b border-border bg-warning/10 last:border-b-0">
                    <td colSpan={span} className="px-4 py-2">
                      <div className="flex items-center gap-2 text-xs font-medium text-warning">
                        <AlertTriangle className="h-4 w-4 shrink-0" />
                        <span>{tList('aiDisclaimer')}</span>
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
          {totalsByCurrency.length > 0 && (
            <tfoot>
              <tr className="border-t border-border bg-muted/30 text-sm">
                <td colSpan={span} className="px-4 py-3 text-right">
                  <span className="text-muted-foreground">{t('sumLabel')}: </span>
                  {totalsByCurrency.map(([currency, sum], i) => (
                    <span key={currency} className="font-bold tabular-nums">
                      {i > 0 && ' · '}
                      <MoneySum plain={sum.plain} sealed={sum.sealed} currency={currency} />
                    </span>
                  ))}
                  {homeTotal != null && (
                    <span className="font-bold tabular-nums" title={t('sumHomeHint')}>
                      {' = '}
                      <span className="amount">{t('sumHome', { amount: formatMoney(homeTotal, home, locale) })}</span>
                    </span>
                  )}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      <ConfirmModal
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={t('confirm.bulkDeleteTitle', { count: deletable.length })}
        body={t('confirm.bulkDeleteBody')}
        backLabel={t('confirm.back')}
        confirmLabel={t('actions.delete')}
        icon={<Trash2 className="h-4 w-4" />}
        danger
        pending={pending}
        onConfirm={() => {
          setConfirmDelete(false);
          runBulk(t('actions.delete'), deletable.map((r) => r.id), deleteInvoice);
        }}
      />
    </div>
  );
}

/**
 * Read-only M / R / D pills: solid for the invoice's own split, dimmed for the
 * default shares (as in SharesPicker). The tooltip carries the percentages.
 */
function PartnerTags({
  split,
  tags,
  colors,
  defaultLabel
}: {
  split: ReturnType<typeof splitOf>;
  tags: Record<string, string>;
  colors: Record<string, PartnerColor>;
  defaultLabel: string;
}) {
  if (!split) return <span className="text-muted-foreground">–</span>;
  const title = split.parts.map((p) => `${p.partner.name} ${p.percent} %`).join(' · ') + (split.own ? '' : ` (${defaultLabel})`);
  return (
    <span title={title} aria-label={title} className="inline-flex flex-wrap items-center gap-1">
      {split.parts.map(({ partner }) => (
        <span
          key={partner.id}
          aria-hidden
          className={cn(
            'inline-flex h-5 min-w-5 items-center justify-center rounded-md px-1 text-[10px] font-bold',
            split.own ? colors[partner.id]?.solid : colors[partner.id]?.soft
          )}
        >
          {tags[partner.id]}
        </span>
      ))}
    </span>
  );
}

/** The per-row "⋯" menu, positioned `fixed` so the table's horizontal scroll never clips it. */
function RowMenu({ row, inline }: { row: InvoiceRow; inline: boolean }) {
  const t = useTranslations('doc');
  const tVaultRoot = useTranslations('vault');
  const router = useRouter();
  const convert = useConvertDocument();
  const [pos, setPos] = useState<MenuPosition | null>(null);
  const [pending, startTransition] = useTransition();
  const button = useRef<HTMLButtonElement>(null);
  const canEdit = useCanWrite('invoices');
  const may: Record<'invoices.create' | 'invoices.issue' | 'invoices.send' | 'invoices.cancel', boolean> = {
    'invoices.create': useCanDo('invoices.create'),
    'invoices.issue': useCanDo('invoices.issue'),
    'invoices.send': useCanDo('invoices.send'),
    'invoices.cancel': useCanDo('invoices.cancel')
  };

  useEffect(() => {
    if (!pos) return;
    const close = () => setPos(null);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [pos]);

  const open = () => {
    const rect = button.current?.getBoundingClientRect();
    if (!rect) return;
    setPos(menuPosition(rect, items.length));
  };

  const act = <T,>(fn: () => Promise<ActionResult<T>>, okText: string, after?: (data: T) => void) => {
    setPos(null);
    startTransition(async () => {
      const result = await fn();
      if (!result.ok) {
        const code = result.error;
        toast({ text: code === 'contact_email_sealed' ? tVaultRoot('emailSealed') : t.has(`errors.${code}`) ? t(`errors.${code}`) : t('actionFailed'), tone: 'err' });
        return;
      }
      toast({ text: okText, tone: 'ok' });
      if (after) after(result.data);
      else router.refresh();
    });
  };

  const isDraft = row.status === 'draft' || row.status === 'pending_review';
  const numbered = Boolean(row.invoiceNumber);
  const conversions = row.status === 'cancelled' || (!numbered && row.documentType !== 'quote') ? [] : CONVERSIONS[row.documentType];

  // `quick` items also get an icon button right in the row when inline actions are on.
  // `write` items change the document, so a read-only member never sees them (open and PDF stay).
  // `link` is an in-app route: a real link, so it also opens in a new tab or window.
  // `need`: the finer permission the backend checks for it (Settings → Team); other write items need `invoices.create`.
  type Item = { icon: typeof Copy; label: string; onSelect: () => void; danger?: boolean; href?: string; link?: string; quick?: boolean; write?: boolean; need?: keyof typeof may };
  const all: Item[] = [
    { icon: ExternalLink, label: t('actions.open'), link: `/invoices/${row.id}`, onSelect: () => setPos(null) },
    ...(isDraft
      ? [
          { icon: Pencil, label: t('actions.edit'), quick: true, write: true, onSelect: () => router.push(`/invoices/${row.id}/edit`) },
          {
            icon: Stamp,
            quick: true,
            write: true,
            need: 'invoices.issue' as const,
            label: row.documentType === 'quote' ? t('actions.issueQuote') : t('actions.issue'),
            onSelect: () => act(() => issueInvoice(row.id), t('done.issued'))
          }
        ]
      : []),
    ...(row.status === 'issued' && row.documentType !== 'quote'
      ? [{ icon: CheckCircle2, label: t('actions.markPaidToday'), quick: true, write: true, onSelect: () => act(() => markInvoicePaid(row.id), t('done.paid')) }]
      : []),
    ...(numbered ? [{ icon: Download, label: t('actions.downloadPdf'), quick: true, href: `/api/files/invoices/${row.id}/pdf`, onSelect: () => setPos(null) }] : []),
    ...(numbered && row.status !== 'cancelled'
      ? [{ icon: Send, label: t('actions.send'), quick: true, write: true, need: 'invoices.send' as const, onSelect: () => act(() => sendInvoice(row.id), t('done.sent')) }]
      : []),
    { icon: Copy, label: t('actions.duplicate'), write: true, onSelect: () => router.push(`/invoices/new?from=${row.id}`) },
    ...conversions.map((to) => ({
      icon: Repeat2,
      label: t(`actions.convertTo.${to}`),
      write: true,
      onSelect: () => act(() => convert(row.id, to), t('done.converted'), (doc) => router.push(`/invoices/${doc.id}`))
    })),
    ...(row.status === 'issued'
      ? [
          {
            icon: Ban,
            label: t('actions.cancel'),
            danger: true,
            write: true,
            need: 'invoices.cancel' as const,
            onSelect: () => window.confirm(t('confirm.cancelBody')) && act(() => cancelInvoice(row.id), t('done.cancelled'))
          }
        ]
      : []),
    ...(isDraft
      ? [
          {
            icon: Trash2,
            label: t('actions.delete'),
            danger: true,
            write: true,
            need: 'invoices.cancel' as const,
            onSelect: () => window.confirm(t('confirm.deleteBody')) && act(() => deleteInvoice(row.id), t('done.deleted'))
          }
        ]
      : [])
  ];
  const items = all.filter((item) => !item.write || (canEdit && may[item.need ?? 'invoices.create']));

  const quickClass =
    'inline-flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-primary disabled:opacity-50';

  return (
    <span className="inline-flex items-center justify-end gap-0.5">
      {inline &&
        items
          .filter((item) => item.quick)
          .map(({ icon: Icon, label, onSelect, href }) =>
            href ? (
              <a key={label} href={href} title={label} aria-label={label} className={quickClass}>
                <Icon className="h-4 w-4" />
              </a>
            ) : (
              <button key={label} type="button" disabled={pending} onClick={onSelect} title={label} aria-label={label} className={quickClass}>
                <Icon className="h-4 w-4" />
              </button>
            )
          )}
      <button
        ref={button}
        type="button"
        disabled={pending}
        onClick={() => (pos ? setPos(null) : open())}
        aria-label={t('rowActions')}
        aria-haspopup="menu"
        aria-expanded={Boolean(pos)}
        className="inline-flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-primary"
      >
        <MoreHorizontal className="h-4 w-4" />
      </button>
      {pos && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setPos(null)} />
          <div role="menu" style={pos} className="fixed z-50 overflow-y-auto w-56 rounded-xl border border-border bg-card p-1.5 text-left shadow-lg">
            {items.map(({ icon: Icon, label, onSelect, danger, href, link }) => {
              const className = cn(
                'flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm hover:bg-accent',
                danger ? 'text-destructive' : 'hover:text-primary'
              );
              return link ? (
                <Link key={label} role="menuitem" href={link} onClick={onSelect} className={className}>
                  <Icon className="h-4 w-4" />
                  {label}
                </Link>
              ) : href ? (
                <a key={label} role="menuitem" href={href} onClick={onSelect} className={className}>
                  <Icon className="h-4 w-4" />
                  {label}
                </a>
              ) : (
                <button key={label} role="menuitem" type="button" onClick={onSelect} className={className}>
                  <Icon className="h-4 w-4" />
                  {label}
                </button>
              );
            })}
          </div>
        </>
      )}
    </span>
  );
}
