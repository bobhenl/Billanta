'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ArrowUpDown, ChevronRight, FilePlus2, Plus, Search, Star, User, Users } from 'lucide-react';
import { LockBadge } from '@/components/record-lock';
import { useLocale, useTranslations } from 'next-intl';
import { isSealed } from '@faktur/cz-compliance';
import { toast } from '@/components/toaster';
import { ConfidentialText } from '@/components/vault/confidential-text';
import { useOpenedContacts } from '@/components/vault/opened-contacts';
import { MoneySum } from '@/components/vault/sealed-amounts';
import { useCanWrite } from '@/components/access-provider';
import { Link, useRouter } from '@/i18n/navigation';
import { partyIdLabeler } from '@/lib/country-ui';
import { fuzzyScore } from '@/lib/fuzzy';
import { formatDate, formatMoney } from '@/lib/invoice-ui';
import { readJson, writeJson } from '@/lib/invoice-list-prefs';
import { cn } from '@/lib/utils';
import { ColorDot } from '@/components/color-dot';
import { EmptyState } from '@/components/empty-state';
import { CONTACT_COLORS } from '@/lib/contact-colors';
import type { Contact } from '../invoices/new/types';
import { setContactStarred } from './actions';
import { ContactEditor } from './contact-editor';
import { ContactsCsvButtons, SkippedRows, type Skip } from './contacts-csv';

export type ContactRow = Contact & {
  aresVerifiedAt: string | null;
  createdAt: string;
  /** Issued invoices to this customer (null = none yet). */
  stats: {
    count: number;
    /** Invoiced in the company's own currency (other currencies are not added up). */
    revenueHome: number;
    /** Totals envelopes of home-currency documents with sealed amounts, opened here after unlock. */
    sealedHome: string[];
    unpaid: number;
    lastIssue: string | null;
  } | null;
};
type Row = ContactRow;

const SORTS = ['name', 'newest', 'revenue', 'lastInvoice', 'unpaid', 'city'] as const;
type SortKey = (typeof SORTS)[number];
const SORT_KEY = 'billanta:contacts:sort';

/** Starred first only in the default order; the others are plain rankings. */
function compare(a: Row, b: Row, key: SortKey, locale: string) {
  // A name still locked (no key here) sorts last instead of by its ciphertext.
  const name = (r: Row) => (isSealed(r.legalName) ? '\uffff' : r.legalName);
  const byName = name(a).localeCompare(name(b), locale);
  switch (key) {
    case 'name':
      return Number(b.isStarred) - Number(a.isStarred) || byName;
    case 'newest':
      return b.createdAt.localeCompare(a.createdAt);
    case 'revenue':
      return (b.stats?.revenueHome ?? -1) - (a.stats?.revenueHome ?? -1) || byName;
    case 'lastInvoice':
      return (b.stats?.lastIssue ?? '').localeCompare(a.stats?.lastIssue ?? '') || byName;
    case 'unpaid':
      return (b.stats?.unpaid ?? 0) - (a.stats?.unpaid ?? 0) || byName;
    case 'city':
      return (isSealed(a.addressCity) ? '\uffff' : a.addressCity || '\uffff').localeCompare(isSealed(b.addressCity) ? '\uffff' : b.addressCity || '\uffff', locale) || byName;
  }
}

/**
 * The tenant's customers: starred first, a local filter, a star toggle
 * (starred customers become one-tap picks on a new invoice) and a shortcut
 * to invoice the customer. The star flips optimistically and rolls back if
 * the backend refuses.
 */
export function ContactsList({
  initial,
  filtered = false,
  startCreating = false,
  home = 'CZK',
  country = 'CZ',
  filters
}: {
  initial: Row[];
  home?: string;
  /** The company's tax country: a new customer starts there. */
  country?: string;
  filtered?: boolean;
  startCreating?: boolean;
  /** The server-rendered filter panel, shown under the toolbar. */
  filters?: ReactNode;
}) {
  const t = useTranslations('contacts');
  const locale = useLocale();
  const idLabel = partyIdLabeler(country, locale, { ico: t('editor.companyId'), dic: t('editor.vatId') });
  const [sort, setSort] = useState<SortKey>('name');
  useEffect(() => {
    const saved = readJson<string>(SORT_KEY, 'name');
    if (SORTS.includes(saved as SortKey)) setSort(saved as SortKey);
  }, []);
  const [rows, setRows] = useState(initial);
  const [query, setQuery] = useState('');
  const [colorFilter, setColorFilter] = useState<string | null>(null);
  const tColors = useTranslations('contacts.colors');
  const tLocked = useTranslations('vault.text');
  const [creating, setCreating] = useState(startCreating);
  const [skipped, setSkipped] = useState<Skip[]>([]);
  const router = useRouter();
  const canEdit = useCanWrite('contacts');
  const canInvoice = useCanWrite('invoices');
  // A CSV import refreshes the server component; pick up the new list.
  useEffect(() => setRows(initial), [initial]);
  // Encrypted names (Důvěrný režim) are opened here, so the filter and the sort work on them too.
  const opened = useOpenedContacts(rows);

  const visible = useMemo(() => {
    const q = query.trim();
    // Typo-tolerant: "novak" finds "Novák", "fakturant" finds "Fakturnat s.r.o.".
    const byColor = colorFilter ? opened.filter((r) => r.color === colorFilter) : opened;
    const plain = (v: string | null | undefined) => (isSealed(v) ? null : v);
    const filtered = q ? byColor.filter((r) => fuzzyScore(q, [plain(r.legalName), r.ico, plain(r.email), r.dic]) > 0) : byColor;
    return [...filtered].sort((a, b) => compare(a, b, sort, locale));
  }, [opened, query, sort, locale, colorFilter]);
  const usedColors = CONTACT_COLORS.filter((c) => rows.some((r) => r.color === c));

  const toggle = async (row: Row) => {
    const next = !row.isStarred;
    const set = (value: boolean) => setRows((all) => all.map((r) => (r.id === row.id ? { ...r, isStarred: value } : r)));
    set(next);
    const stored = await setContactStarred(row.id, next);
    if (stored === null) {
      set(!next);
      toast({ text: t('starFailed'), tone: 'err' });
    } else {
      const name = isSealed(row.legalName) ? tLocked('locked') : row.legalName;
      toast(next ? t('starred', { name }) : t('unstarred', { name }));
    }
  };

  const editor = canEdit && creating && <ContactEditor open defaultCountry={country} onClose={() => setCreating(false)} onSaved={(c) => router.push(`/contacts/${c.id}`)} />;
  // `compact`: icon only on a phone, where it sits beside the search.
  const newButton = (compact: boolean) => canEdit && (
    <button
      type="button"
      onClick={() => setCreating(true)}
      aria-label={t('newContact')}
      title={t('newContact')}
      className={cn('inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-primary text-sm font-bold text-primary-foreground hover:opacity-90', compact ? 'px-3 sm:px-4' : 'px-4')}
    >
      <Plus className="h-4 w-4" />
      <span className={compact ? 'hidden sm:inline' : undefined}>{t('newContact')}</span>
    </button>
  );

  if (rows.length === 0 && !filtered) {
    return (
      <div className="mt-6">
        <EmptyState
          icon={Users}
          title={t('empty')}
          hint={
            canInvoice && (
              <Link href="/invoices/new" className="font-semibold text-primary hover:underline">
                {t('emptyCta')}
              </Link>
            )
          }
          action={
            <>
              {newButton(false)}
              <ContactsCsvButtons showExport={false} onSkipped={setSkipped} compact={false} />
            </>
          }
        />
        <SkippedRows rows={skipped} />
        {editor}
      </div>
    );
  }

  return (
    <div className="mt-6">
      {/* Search and "new" share the first row; sort, colour and CSV the second.
          Stacked one per row, the controls pushed the list below the fold on a phone. */}
      <div className="flex flex-wrap items-center gap-2 sm:justify-between sm:gap-3">
        <div className="flex w-full items-center gap-2 sm:contents">
        <label className="relative block min-w-0 flex-1 sm:w-full sm:max-w-sm sm:flex-none">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <input
            type="search"
            data-page-search
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('filter')}
            aria-label={t('filter')}
            className="h-10 w-full rounded-full border border-input bg-card pl-9 pr-4 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-ring/30"
          />
        </label>
        <span className="sm:hidden">{newButton(true)}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative inline-flex items-center">
            <ArrowUpDown className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
            <select
              value={sort}
              onChange={(e) => {
                const next = e.target.value as SortKey;
                setSort(next);
                writeJson(SORT_KEY, next);
              }}
              aria-label={t('sort.label')}
              title={t('sort.label')}
              // Only the arrows on a phone: the select is as wide as its longest option and pushed colour and CSV onto a third row.
              className="h-10 w-10 appearance-none rounded-full border border-input bg-card pl-8 pr-0 text-sm font-semibold text-transparent outline-none focus:border-primary sm:w-auto sm:appearance-auto sm:pr-3 sm:text-foreground [&>option]:text-foreground"
            >
              {SORTS.map((key) => (
                <option key={key} value={key}>
                  {t(`sort.${key}`)}
                </option>
              ))}
            </select>
          </label>
          {usedColors.length > 0 && (
            <select
              value={colorFilter ?? ''}
              onChange={(e) => setColorFilter(e.target.value || null)}
              aria-label={t('colorFilter')}
              className={cn(
                'h-10 rounded-full border bg-card px-3 text-sm font-semibold outline-none focus:border-primary',
                colorFilter ? 'border-primary text-primary' : 'border-input'
              )}
            >
              <option value="">{t('colorAll')}</option>
              {usedColors.map((c) => (
                <option key={c} value={c}>
                  {tColors(c)} ({rows.filter((r) => r.color === c).length})
                </option>
              ))}
            </select>
          )}
          <ContactsCsvButtons showExport onSkipped={setSkipped} />
          <span className="hidden sm:contents">{newButton(true)}</span>
        </div>
      </div>
      {filters}
      <SkippedRows rows={skipped} />
      {editor}

      <ul className="mt-4 divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
        {visible.map((row) => (
          <li key={row.id} className="flex items-center gap-2 px-2 py-2 sm:px-3">
            {canEdit ? (
              <button
                type="button"
                onClick={() => toggle(row)}
                aria-pressed={row.isStarred}
                aria-label={row.isStarred ? t('unstar') : t('star')}
                title={row.isStarred ? t('unstar') : t('star')}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-secondary"
              >
                <Star className={cn('h-4 w-4', row.isStarred ? 'fill-warning text-warning' : 'text-muted-foreground')} />
              </button>
            ) : (
              // Starring is saved on the contact; read-only keeps the star as a marker in the same slot so the rows stay aligned.
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center">
                {row.isStarred && <Star className="h-4 w-4 fill-warning text-warning" />}
              </span>
            )}
            <Link href={`/contacts/${row.id}`} className="group flex min-w-0 flex-1 items-center gap-2 rounded-lg py-1">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 truncate text-sm font-semibold">
                  <ColorDot color={row.color} label={row.color ? tColors(row.color) : undefined} />
                  {row.isPerson && <User className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-label={t('editor.kindPerson')} />}
                  <ConfidentialText value={row.legalName} className="truncate group-hover:text-primary" />
                  <LockBadge level={row.accessLock} />
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {[row.ico && `${idLabel('ico', row.addressCountry)} ${row.ico}`, row.addressCity, row.email].filter((v) => v && !isSealed(v)).join(' · ')}
                </p>
              </div>
              {row.stats && (
                <div className="hidden shrink-0 text-right text-xs sm:block">
                  {row.stats.sealedHome.length > 0 ? (
                    <p className="font-semibold tabular-nums"><MoneySum plain={row.stats.revenueHome} sealed={row.stats.sealedHome} currency={home} /></p>
                  ) : (
                    row.stats.revenueHome > 0 && <p className="font-semibold tabular-nums"><span className="amount">{formatMoney(row.stats.revenueHome, home, locale)}</span></p>
                  )}
                  <p className="text-muted-foreground">
                    {t('stats.invoices', { count: row.stats.count })}
                    {row.stats.lastIssue && ` · ${formatDate(row.stats.lastIssue, locale)}`}
                  </p>
                </div>
              )}
              {row.stats && row.stats.unpaid > 0 && (
                <span className="shrink-0 text-xs font-semibold text-warning" title={t('stats.unpaidTitle')}>
                  {t('stats.unpaid', { count: row.stats.unpaid })}
                </span>
              )}
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
            </Link>
            {canInvoice && (
            <Link
              href={`/invoices/new?contact=${row.id}`}
              title={t('invoice')}
              aria-label={t('invoice')}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-bold text-primary transition-colors hover:bg-accent"
            >
              <FilePlus2 className="h-4 w-4" />
              <span className="hidden sm:inline">{t('invoice')}</span>
            </Link>
            )}
          </li>
        ))}
      </ul>
      {visible.length === 0 && <p className="mt-4 text-sm text-muted-foreground">{t('noMatch')}</p>}
    </div>
  );
}
