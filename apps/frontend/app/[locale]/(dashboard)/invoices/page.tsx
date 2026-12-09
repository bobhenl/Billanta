import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { CalendarRange, Check, ChevronDown, LayoutTemplate, Plus, Repeat, Search, Users, X } from 'lucide-react';
import { getLocale, getTranslations } from 'next-intl/server';
import { invoiceCountryFilters } from '@/lib/country-ui';
import { Link, redirect } from '@/i18n/navigation';
import { DOCUMENT_LANGUAGES, currencyOptionLabel, invoiceCurrencyOptions, vatRatesOn, type DocumentLanguage, type HomeCurrency } from '@faktur/cz-compliance';
import { docLanguageLabel } from '@/lib/doc-languages';
import { apiFetch, ApiError, NoTenantError, NotSignedInError } from '@/lib/api-client';
import { fetchCanWrite, fetchHomeCurrency, fetchMyAccess, hiddenSections, fetchTaxCountry, fetchTaxModelAccess, fetchUsage } from '@/lib/tenant';
import { DocumentsMeter } from '@/components/plan-lock';
import type { TaxPartner } from '@/lib/net-income';
import { DOCUMENT_TYPES, type InvoiceRow } from '@/lib/invoice-ui';
import { cn } from '@/lib/utils';
import { CONTACT_COLORS, isContactColor } from '@/lib/contact-colors';
import { Banner } from '@/components/banner';
import { InfoHint } from '@/components/info-hint';
import { StatusLegend } from '@/components/status-legend';
import { AmountRange, amountParam, FilterField, filterFieldClass as field, FilterGroup, FilterPanel, type FilterPill } from '@/components/filter-panel';
import { DismissableDetails } from '@/components/dismissable-details';
import { DATE_PRESETS, isDatePreset, parseQuickPrefs, presetFilters, QUICK_COOKIE } from '@/lib/invoice-list-prefs';
import { bankAccountLine, type BankAccount } from '@/lib/bank-account';
import { InvoiceViewBar } from './invoice-view-bar';
import { SealedSearchTable } from './sealed-search';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('invoices');
  return { title: t('title') };
}

const STATUS_FILTERS = ['draft', 'issued', 'overdue', 'paid', 'cancelled'] as const;
const PAYMENT_METHODS = ['bank_transfer', 'cash', 'card', 'cash_on_delivery', 'other'] as const;
const DATE_FIELDS = ['issue', 'due', 'taxable', 'paid', 'sent', 'created'] as const;
const SENT = ['yes', 'no'] as const;
const SOURCES = ['manual', 'ai', 'api', 'recurring', 'import', 'profile_order', 'marketplace'] as const;
// Any rate a line can carry: the list offered comes from the company's tax country, older documents may use other rates.
const VAT_RATE = /^d{1,2}(.d{1,2})?$/;
const PAID_STATES = ['unpaid', 'partial', 'full'] as const;
const CLIENT_RESPONSES = ['accepted', 'rejected', 'none'] as const;

/** `["Projekt","A"]` from the custom_value param (the dropdown's option value). */
function customValueOf(raw: string | undefined): [string, string] | null {
  if (!raw) return null;
  try {
    const v: unknown = JSON.parse(raw);
    if (Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === 'string')) return [v[0] as string, v[1] as string];
  } catch {
    // hand-edited URL
  }
  return null;
}
const PARTNER_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

interface Filters {
  type?: string;
  status?: string;
  q?: string;
  payment_method?: string;
  currency?: string;
  date_field?: string;
  from?: string;
  to?: string;
  sent?: string;
  viewed?: string;
  contact_id?: string;
  contact_color?: string;
  amount_min?: string;
  amount_max?: string;
  source?: string;
  language?: string;
  reverse_charge?: string;
  vat_rate?: string;
  paid_state?: string;
  overdue_days?: string;
  reminded?: string;
  attachments?: string;
  internal_note?: string;
  client_response?: string;
  bank_account_id?: string;
  item?: string;
  note?: string;
  symbol?: string;
  order_number?: string;
  custom_field?: string;
  custom_value?: string;
  has_custom_fields?: string;
  issued_by?: string;
  country?: string;
  needs_attention?: string;
  related?: string;
  net_min?: string;
  net_max?: string;
  due_min?: string;
  partner?: string;
}

const DATE_KEYS = ['date_field', 'from', 'to'] as const;
/** The "Filtry" dialog's fields – counted for the badge and kept as hidden inputs by the search box. */
const MODAL_KEYS = [
  'contact_id',
  'contact_color',
  'payment_method',
  'currency',
  'amount_min',
  'amount_max',
  'paid_state',
  'overdue_days',
  'sent',
  'viewed',
  'reminded',
  'vat_rate',
  'reverse_charge',
  'language',
  'source',
  'bank_account_id',
  'attachments',
  'internal_note',
  'client_response',
  'item',
  'note',
  'symbol',
  'order_number',
  'custom_field',
  'custom_value',
  'has_custom_fields',
  'issued_by',
  'country',
  'needs_attention',
  'related',
  'net_min',
  'net_max',
  'due_min',
  'partner'
] as const;
const PANEL_KEYS = [...MODAL_KEYS, ...DATE_KEYS] as const;
const UUID = /^[0-9a-f-]{36}$/i;
const pick = <T extends string>(allowed: readonly T[], value?: string) => (allowed.includes(value as T) ? value : undefined);

/** Builds `/invoices?…` keeping the other filters (the filter chips are plain links). */
function hrefWith(current: Filters, change: Filters): string {
  const next = { ...current, ...change };
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(next)) if (value) params.set(key, value);
  const qs = params.toString();
  return qs ? `/invoices?${qs}` : '/invoices';
}

export default async function InvoicesPage(props: { searchParams: Promise<Filters> }) {
  const searchParams = await props.searchParams;
  const t = await getTranslations('invoices');
  const tDoc = await getTranslations('doc');
  const tColors = await getTranslations('contacts.colors');
  const locale = await getLocale();
  // CZ / SK / abroad for a Czech or Slovak company; its own country / abroad for anyone else.
  const taxCountry = await fetchTaxCountry();
  const COUNTRIES = invoiceCountryFilters(taxCountry);
  const legacyHome = COUNTRIES.length > 2;
  const regionName = (code: string) => new Intl.DisplayNames([locale], { type: 'region' }).of(code) ?? code;

  const filters: Filters = {
    type: pick(DOCUMENT_TYPES, searchParams.type),
    status: pick(STATUS_FILTERS, searchParams.status),
    q: searchParams.q?.trim().slice(0, 100) || undefined,
    payment_method: pick(PAYMENT_METHODS, searchParams.payment_method),
    // Any ISO code: a pack company bills in its own currency (SEK, CHF…), not only the common ones offered.
    currency: /^[A-Z]{3}$/.test(searchParams.currency ?? '') ? searchParams.currency : undefined,
    date_field: pick(DATE_FIELDS, searchParams.date_field),
    from: ISO_DAY.test(searchParams.from ?? '') ? searchParams.from : undefined,
    to: ISO_DAY.test(searchParams.to ?? '') ? searchParams.to : undefined,
    sent: pick(SENT, searchParams.sent),
    viewed: pick(SENT, searchParams.viewed),
    contact_id: UUID.test(searchParams.contact_id ?? '') ? searchParams.contact_id : undefined,
    contact_color: isContactColor(searchParams.contact_color) ? searchParams.contact_color : undefined,
    amount_min: amountParam(searchParams.amount_min),
    amount_max: amountParam(searchParams.amount_max),
    source: pick(SOURCES, searchParams.source),
    language: pick(DOCUMENT_LANGUAGES, searchParams.language),
    reverse_charge: pick(SENT, searchParams.reverse_charge),
    vat_rate: VAT_RATE.test(searchParams.vat_rate ?? '') ? String(Number(searchParams.vat_rate)) : undefined,
    paid_state: pick(PAID_STATES, searchParams.paid_state),
    overdue_days: /^\d{1,4}$/.test(searchParams.overdue_days ?? '') && Number(searchParams.overdue_days) > 0 ? String(Number(searchParams.overdue_days)) : undefined,
    reminded: pick(SENT, searchParams.reminded),
    attachments: pick(SENT, searchParams.attachments),
    internal_note: pick(SENT, searchParams.internal_note),
    client_response: pick(CLIENT_RESPONSES, searchParams.client_response),
    bank_account_id: UUID.test(searchParams.bank_account_id ?? '') ? searchParams.bank_account_id : undefined,
    item: searchParams.item?.trim().slice(0, 100) || undefined,
    note: searchParams.note?.trim().slice(0, 100) || undefined,
    symbol: /^\d{1,10}$/.test(searchParams.symbol?.trim() ?? '') ? searchParams.symbol!.trim() : undefined,
    order_number: searchParams.order_number?.trim().slice(0, 60) || undefined,
    custom_field: searchParams.custom_field?.trim().slice(0, 100) || undefined,
    custom_value: searchParams.custom_value?.slice(0, 200) || undefined,
    has_custom_fields: pick(SENT, searchParams.has_custom_fields),
    issued_by: UUID.test(searchParams.issued_by ?? '') ? searchParams.issued_by : undefined,
    country: pick(COUNTRIES, searchParams.country),
    needs_attention: pick(SENT, searchParams.needs_attention),
    related: pick(SENT, searchParams.related),
    net_min: amountParam(searchParams.net_min),
    net_max: amountParam(searchParams.net_max),
    due_min: amountParam(searchParams.due_min),
    partner: PARTNER_ID.test(searchParams.partner ?? '') ? searchParams.partner : undefined
  };
  const quick = parseQuickPrefs((await cookies()).get(QUICK_COOKIE)?.value);
  // A hidden chip stays visible while it is the active filter, so it can be switched off.
  const statusChips = STATUS_FILTERS.filter((status) => !quick.hiddenStatuses.includes(status) || filters.status === status);
  // A date column without a range filters nothing – don't count it as active.
  if (!filters.from && !filters.to) filters.date_field = undefined;
  const dateField = filters.date_field ?? 'issue';
  const now = new Date();
  const presetLink = (preset: (typeof quick.presets)[number]) => {
    const change = presetFilters(preset, now, dateField);
    const active = Object.entries(change).every(([k, v]) => (filters[k as keyof Filters] ?? (k === 'date_field' ? 'issue' : undefined)) === v);
    const off = Object.fromEntries(Object.keys(change).map((k) => [k, undefined])) as Filters;
    return { preset, active, href: hrefWith(filters, active ? off : (change as Filters)) };
  };
  const presets = quick.presets.map(presetLink);
  const datePresets = DATE_PRESETS.map(presetLink);
  const dateActive = Boolean(filters.from || filters.to);
  const noDates = Object.fromEntries(DATE_KEYS.map((k) => [k, undefined])) as Filters;
  const fmtDay = (iso?: string) => (iso ? new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'numeric', year: 'numeric' }).format(new Date(`${iso}T00:00:00`)) : '…');
  // The period menu names the active range: a preset by its name, anything else by its dates.
  const activePreset = datePresets.find((p) => p.active)?.preset;
  const periodLabel = activePreset
    ? `${dateField !== 'issue' ? `${tDoc(`filters.dateField.${dateField}`)}: ` : ''}${t(`view.presets.${activePreset}`)}`
    : `${tDoc(`filters.dateField.${dateField}`)}: ${filters.from === filters.to ? fmtDay(filters.from) : `${fmtDay(filters.from)} – ${fmtDay(filters.to)}`}`;

  const panelActive =
    MODAL_KEYS.filter((k) => filters[k] && k !== 'amount_max' && k !== 'net_max').length +
    (filters.amount_max && !filters.amount_min ? 1 : 0) +
    (filters.net_max && !filters.net_min ? 1 : 0);
  const activeCount = (filters.type ? 1 : 0) + (filters.status ? 1 : 0) + (dateActive ? 1 : 0) + panelActive;
  const query = new URLSearchParams(Object.entries(filters).filter(([, v]) => v) as [string, string][]).toString();

  let invoices: InvoiceRow[];
  let customers: { id: string; legalName: string; color?: string | null }[];
  let bankAccounts: BankAccount[];
  let team: { members: { userId: string; name: string | null; email: string }[] };
  let home: HomeCurrency;
  let canEdit: boolean;
  let fieldOptions: { label: string; values: string[] }[];
  let partners: TaxPartner[];
  const usageLoad = fetchUsage();
  // Recurring has its own permission area and module switch.
  const recurringLoad = fetchMyAccess()
    .then((access) => !hiddenSections(access).includes('recurring'))
    .catch(() => true);
  try {
    [invoices, customers, bankAccounts, team, home, canEdit, fieldOptions, partners] = await Promise.all([
      // With a text filter, documents whose encrypted texts might match come back marked for SealedSearchTable.
      apiFetch<InvoiceRow[]>(`/api/v1/invoices${query ? `?${query}${filters.note || filters.item ? '&sealed=candidates' : ''}` : ''}`),
      apiFetch<{ id: string; legalName: string; color?: string | null }[]>('/api/v1/contacts').catch(() => []),
      apiFetch<BankAccount[]>('/api/v1/tenants/me/bank-accounts').catch(() => []),
      apiFetch<{ members: { userId: string; name: string | null; email: string }[] }>('/api/v1/team').catch(() => ({ members: [] })),
      fetchHomeCurrency(),
      fetchCanWrite('invoices'),
      apiFetch<{ label: string; values: string[] }[]>('/api/v1/invoices/custom-field-options').catch(() => []),
      // The partner split is "Po zdanění" data: owners, admins and linked partners (the backend refuses others).
      fetchTaxModelAccess().then((r) => r?.model?.partners ?? [])
    ]);
  } catch (err) {
    if (err instanceof NotSignedInError) redirect({ href: '/login', locale });
    if (err instanceof NoTenantError) {
      return (
        <Banner tone="info" className="mt-6">
          {t('noTenant')}
        </Banner>
      );
    }
    const message = err instanceof ApiError ? err.message : String(err);
    return (
      <Banner tone="err" title={t('loadError')} className="mt-6">
        <span className="font-mono text-xs">{message}</span>
      </Banner>
    );
  }

  // The same list as the invoice form, plus a legacy code picked from an older link.
  const currencyOptions = invoiceCurrencyOptions(home, locale, filters.currency);

  // Today's rates of the tax country, plus 0 and a rate picked from an older link.
  const vatRateOptions = [...new Set([0, ...vatRatesOn(taxCountry, new Date().toISOString().slice(0, 10)), ...(filters.vat_rate ? [Number(filters.vat_rate)] : [])])]
    .sort((a, b) => a - b)
    .map(String);

  const chip = (active: boolean) =>
    cn(
      'rounded-full px-3 py-1.5 text-sm font-semibold transition-colors',
      active ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-accent hover:text-primary'
    );

  // Same fallback names, and so the same tags, as the report and the invoice detail.
  const tNet = await getTranslations('netIncome');
  const namedPartners = partners.map((p, i) => ({ ...p, name: p.name || tNet('partnerFallback', { n: i + 1 }) }));
  // By name: partnerTags lives in a client module, which a server component can't call.
  const partnerLabel = (id: string) => namedPartners.find((x) => x.id === id)?.name ?? id;

  const yesNo = (v?: string) => (v === 'yes' ? tDoc('filters.yes') : tDoc('filters.no'));
  const f = (key: string) => tDoc(`filters.${key}`);
  const describe: Partial<Record<(typeof MODAL_KEYS)[number], () => string>> = {
    contact_id: () => `${f('customer')}: ${customers.find((c) => c.id === filters.contact_id)?.legalName ?? '?'}`,
    contact_color: () => `${f('customerColor')}: ${tColors(filters.contact_color!)}`,
    payment_method: () => `${tDoc('fields.paymentMethod')}: ${tDoc(`payment.${filters.payment_method}`)}`,
    currency: () => `${f('currency')}: ${filters.currency}`,
    amount_min: () => `${f('amount')}: ${filters.amount_min}${filters.amount_max ? ` – ${filters.amount_max}` : '+'}`,
    amount_max: () => `${f('amount')}: ≤ ${filters.amount_max}`,
    paid_state: () => f(`paidStates.${filters.paid_state}`),
    overdue_days: () => f('overduePill').replace('#', filters.overdue_days!),
    sent: () => `${f('sent')}: ${filters.sent === 'yes' ? f('sentYes') : f('sentNo')}`,
    viewed: () => `${f('viewed')}: ${yesNo(filters.viewed)}`,
    reminded: () => `${f('reminded')}: ${yesNo(filters.reminded)}`,
    vat_rate: () => `${f('vatRate')}: ${filters.vat_rate} %`,
    reverse_charge: () => `${f('reverseCharge')}: ${yesNo(filters.reverse_charge)}`,
    language: () => `${f('language')}: ${docLanguageLabel(filters.language as DocumentLanguage, (l) => f(`languages.${l}`))}`,
    source: () => `${f('source')}: ${f(`sources.${filters.source}`)}`,
    bank_account_id: () => `${f('bankAccount')}: ${bankAccounts.find((a) => a.id === filters.bank_account_id)?.label ?? '?'}`,
    attachments: () => `${f('attachments')}: ${yesNo(filters.attachments)}`,
    internal_note: () => `${f('internalNote')}: ${yesNo(filters.internal_note)}`,
    client_response: () => `${f('clientResponse')}: ${f(`clientResponses.${filters.client_response}`)}`,
    item: () => `${f('item')}: „${filters.item}“`,
    note: () => `${f('note')}: „${filters.note}“`,
    symbol: () => `${f('symbol')}: ${filters.symbol}`,
    order_number: () => `${tDoc('fields.orderNumber')}: ${filters.order_number}`,
    custom_field: () => `${f('customField')}: „${filters.custom_field}“`,
    custom_value: () => {
      const [label, value] = customValueOf(filters.custom_value) ?? ['?', '?'];
      return `${label}: ${value}`;
    },
    has_custom_fields: () => `${f('hasCustomFields')}: ${yesNo(filters.has_custom_fields)}`,
    issued_by: () => {
      const m = team.members.find((x) => x.userId === filters.issued_by);
      return `${f('issuedBy')}: ${m?.name || m?.email || '?'}`;
    },
    country: () => `${f('country')}: ${f(`countries.${filters.country}`)}`,
    needs_attention: () => `${f('needsAttention')}: ${yesNo(filters.needs_attention)}`,
    related: () => `${f('related')}: ${yesNo(filters.related)}`,
    net_min: () => `${f('net')}: ${filters.net_min}${filters.net_max ? ` – ${filters.net_max}` : '+'}`,
    net_max: () => `${f('net')}: ≤ ${filters.net_max}`,
    due_min: () => `${f('dueMin')}: ≥ ${filters.due_min}`,
    partner: () => `${f('partner')}: ${partnerLabel(filters.partner!)}`
  };
  const pills: FilterPill[] = MODAL_KEYS.filter((k) => filters[k] && !(k === 'amount_max' && filters.amount_min) && !(k === 'net_max' && filters.net_min)).map((k) => ({
    key: k,
    label: describe[k]!(),
    removeHref: hrefWith(
      filters,
      k === 'amount_min' ? { amount_min: undefined, amount_max: undefined } : k === 'net_min' ? { net_min: undefined, net_max: undefined } : { [k]: undefined }
    )
  }));
  const yesNoSelect = (name: keyof Filters, yes = tDoc('filters.yes'), no = tDoc('filters.no')) => (
    <select name={name} defaultValue={filters[name] ?? ''} className={field}>
      <option value="">{tDoc('filters.any')}</option>
      <option value="yes">{yes}</option>
      <option value="no">{no}</option>
    </select>
  );
  const dateChip = (active: boolean) =>
    cn(
      'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors',
      active ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:bg-accent hover:text-primary'
    );
  /** A pill that opens a menu; while it filters, it shows the value and an × that drops it. */
  const menu = ({ label, icon, active, clearHref, panelClass, children }: { label: string; icon?: ReactNode; active: boolean; clearHref: string; panelClass: string; children: ReactNode }) => (
    <div
      className={cn(
        'relative inline-flex min-w-0 max-w-full items-center rounded-full border text-sm font-semibold',
        active ? 'border-primary/40 bg-primary/10 text-primary' : 'border-border text-muted-foreground'
      )}
    >
      <DismissableDetails className="min-w-0">
        <summary
          className={cn(
            'flex min-w-0 cursor-pointer list-none items-center gap-1.5 rounded-full py-1.5 pl-3 transition-colors [&::-webkit-details-marker]:hidden',
            active ? 'pr-1' : 'pr-3 hover:bg-accent hover:text-primary'
          )}
        >
          {icon}
          <span className="truncate">{label}</span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden />
        </summary>
        <div className={cn('z-40 rounded-xl border border-border bg-card font-normal text-foreground shadow-lg', panelClass)}>{children}</div>
      </DismissableDetails>
      {active && (
        <Link href={clearHref} aria-label={tDoc('filters.remove')} title={tDoc('filters.remove')} className="mr-1 shrink-0 rounded-full p-1 hover:bg-primary/20">
          <X className="h-3.5 w-3.5" aria-hidden />
        </Link>
      )}
    </div>
  );

  const planUsage = await usageLoad;
  const showRecurring = await recurringLoad;
  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">{t('title')}</h1>
          <StatusLegend className="mt-2" />
          <DocumentsMeter meter={planUsage?.documents} className="mt-2" />
        </div>
        {/* Templates, bulk and new all create documents: nothing here for a read-only member. */}
        {canEdit && (
        <div className="flex flex-wrap gap-2">
          {/* Icons only on a phone, so the buttons share one row. */}
          <Link
            href="/invoices/templates"
            title={tDoc('templatesLink')}
            aria-label={tDoc('templatesLink')}
            className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-2 text-sm font-semibold transition-colors hover:bg-accent hover:text-primary sm:px-4"
          >
            <LayoutTemplate className="h-4 w-4" />
            <span className="hidden sm:inline">{tDoc('templatesLink')}</span>
          </Link>
          <Link
            href="/invoices/bulk"
            title={tDoc('bulkLink')}
            aria-label={tDoc('bulkLink')}
            className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-2 text-sm font-semibold transition-colors hover:bg-accent hover:text-primary sm:px-4"
          >
            <Users className="h-4 w-4" />
            <span className="hidden sm:inline">{tDoc('bulkLink')}</span>
          </Link>
          {showRecurring && (
            <Link
              href="/invoices/recurring"
              title={tDoc('recurringLink')}
              aria-label={tDoc('recurringLink')}
              className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-2 text-sm font-semibold transition-colors hover:bg-accent hover:text-primary sm:px-4"
            >
              <Repeat className="h-4 w-4" />
              <span className="hidden sm:inline">{tDoc('recurringLink')}</span>
            </Link>
          )}
          <Link
            href="/invoices/new"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-foreground transition-opacity hover:opacity-90"
          >
            <Plus className="h-4 w-4" />
            {t('newInvoice')}
          </Link>
        </div>
        )}
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        <form action="" role="search" className="relative w-full sm:max-w-xs">
          {filters.type && <input type="hidden" name="type" value={filters.type} />}
          {filters.status && <input type="hidden" name="status" value={filters.status} />}
          {PANEL_KEYS.map((k) => filters[k] && <input key={k} type="hidden" name={k} value={filters[k]} />)}
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            name="q"
            data-page-search
            defaultValue={filters.q}
            aria-label={tDoc('searchLabel')}
            placeholder={tDoc('searchPlaceholder')}
            className="w-full rounded-full border border-input bg-background py-2 pl-9 pr-3 text-sm max-sm:text-base outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
          />
        </form>
        {/* One swipeable row on a phone instead of three wrapped ones. */}
        <nav
          aria-label={tDoc('filters.statusLabel')}
          className="flex min-w-0 max-w-full gap-1.5 overflow-x-auto [scrollbar-width:none] sm:flex-wrap sm:overflow-visible [&::-webkit-scrollbar]:hidden"
        >
          <Link href={hrefWith(filters, { status: undefined })} className={cn(chip(!filters.status), 'shrink-0 whitespace-nowrap')}>
            {tDoc('allStatuses')}
          </Link>
          {statusChips.map((status) => (
            <Link key={status} href={hrefWith(filters, { status })} className={cn(chip(filters.status === status), 'shrink-0 whitespace-nowrap')}>
              {status === 'overdue' ? tDoc('overdue') : t(`status.${status}`)}
            </Link>
          ))}
        </nav>
      </div>

      <FilterPanel
        modal
        active={panelActive}
        pills={pills}
        pillsClear={false}
        keep={{ type: filters.type, status: filters.status, q: filters.q, date_field: filters.date_field, from: filters.from, to: filters.to }}
        clearHref={hrefWith(filters, Object.fromEntries(MODAL_KEYS.map((k) => [k, undefined])))}
        leading={
          <>
            {menu({
              label: filters.type ? tDoc(`typePlural.${filters.type}`) : tDoc('filters.anyType'),
              active: Boolean(filters.type),
              clearHref: hrefWith(filters, { type: undefined }),
              panelClass: 'absolute left-0 top-full mt-1 w-56 p-1',
              children: (
                <nav aria-label={tDoc('filterType')}>
                  {[undefined, ...DOCUMENT_TYPES].map((type) => (
                    <Link
                      key={type ?? 'all'}
                      href={hrefWith(filters, { type })}
                      data-dismiss="button"
                      aria-current={filters.type === type ? 'true' : undefined}
                      className={cn(
                        'flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm hover:bg-accent',
                        filters.type === type && 'font-semibold text-primary'
                      )}
                    >
                      {type ? tDoc(`typePlural.${type}`) : tDoc('filters.anyType')}
                      {filters.type === type && <Check className="h-4 w-4 shrink-0" aria-hidden />}
                    </Link>
                  ))}
                </nav>
              )
            })}
            {menu({
              label: dateActive ? periodLabel : tDoc('filters.period'),
              icon: <CalendarRange className="h-4 w-4 shrink-0" aria-hidden />,
              active: dateActive,
              clearHref: hrefWith(filters, noDates),
              // A phone has no room beside the pill, so the panel spans the screen there.
              panelClass: 'fixed inset-x-4 top-28 p-3 sm:absolute sm:inset-x-auto sm:left-0 sm:top-full sm:mt-1 sm:w-[30rem]',
              children: (
                <>
                  {/* Quick picks first: they are what people tap; the custom range is the rare case. */}
                  <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    {tDoc('filters.quickRanges', { field: tDoc(`filters.dateField.${dateField}`) })}
                  </p>
                  <div className="mt-2 grid grid-cols-2 gap-1 sm:grid-cols-3">
                    {datePresets.map(({ preset, active, href }) => (
                      <Link key={preset} href={href} data-dismiss="button" className={cn(dateChip(active), 'justify-center')}>
                        {t(`view.presets.${preset}`)}
                      </Link>
                    ))}
                  </div>
                  <form action="" className="mt-3 border-t border-border pt-3">
                    {Object.entries(filters).map(([k, v]) => (v && !(DATE_KEYS as readonly string[]).includes(k) ? <input key={k} type="hidden" name={k} value={v} /> : null))}
                    <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{tDoc('filters.customRange')}</p>
                    <div className="mt-2 grid grid-cols-2 items-end gap-2 sm:grid-cols-[1fr_1fr_1fr_auto] [&_input]:w-full [&_select]:w-full">
                      <div className="col-span-2 sm:col-span-1">
                        <FilterField label={tDoc('filters.dateBy')}>
                          <select name="date_field" defaultValue={dateField} className={field}>
                            {DATE_FIELDS.map((d) => (
                              <option key={d} value={d}>
                                {tDoc(`filters.dateField.${d}`)}
                              </option>
                            ))}
                          </select>
                        </FilterField>
                      </div>
                      <FilterField label={tDoc('filters.from')}>
                        <input type="date" name="from" defaultValue={filters.from} className={field} />
                      </FilterField>
                      <FilterField label={tDoc('filters.to')}>
                        <input type="date" name="to" defaultValue={filters.to} className={field} />
                      </FilterField>
                      <button type="submit" className="col-span-2 h-9 rounded-full bg-primary px-4 text-sm font-bold text-primary-foreground hover:opacity-90 sm:col-span-1">
                        {tDoc('filters.apply')}
                      </button>
                    </div>
                  </form>
                </>
              )
            })}
            {/* Only the quick picks the user switched on in "Přizpůsobit"; none by default. */}
            {presets.map(({ preset, active, href }) => (
              <Link key={preset} href={href} className={dateChip(active)}>
                {active && isDatePreset(preset) && dateField !== 'issue' && `${tDoc(`filters.dateField.${dateField}`)}: `}
                {t(`view.presets.${preset}`)}
              </Link>
            ))}
          </>
        }
        trailing={
          <>
            {activeCount > 1 && (
              <Link href={hrefWith({}, { q: filters.q })} className="px-1.5 text-xs font-semibold text-muted-foreground hover:text-primary">
                {tDoc('filters.clear')}
              </Link>
            )}
            <div className="ml-auto">
              <InvoiceViewBar query={query} quick={quick} />
            </div>
          </>
        }
      >
        <FilterGroup title={tDoc('filters.groups.customer')}>
          <FilterField label={tDoc('filters.customer')}>
            <select name="contact_id" defaultValue={filters.contact_id ?? ''} className={field}>
              <option value="">{tDoc('filters.any')}</option>
              {[...customers]
                .sort((a, b) => a.legalName.localeCompare(b.legalName, locale))
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.legalName}
                  </option>
                ))}
            </select>
          </FilterField>
          {customers.some((c) => c.color) && (
            <FilterField label={tDoc('filters.customerColor')}>
              <select name="contact_color" defaultValue={filters.contact_color ?? ''} className={field}>
                <option value="">{tDoc('filters.any')}</option>
                {CONTACT_COLORS.filter((c) => customers.some((x) => x.color === c)).map((c) => (
                  <option key={c} value={c}>
                    {tColors(c)}
                  </option>
                ))}
              </select>
            </FilterField>
          )}
          <FilterField label={tDoc('filters.country')}>
            <select name="country" defaultValue={filters.country ?? ''} className={field}>
              <option value="">{tDoc('filters.any')}</option>
              {COUNTRIES.map((c) => (
                <option key={c} value={c}>
                  {legacyHome ? tDoc(`filters.countries.${c}`) : c === 'foreign' ? tDoc('filters.countries.foreignOf', { country: regionName(taxCountry) }) : regionName(c)}
                </option>
              ))}
            </select>
          </FilterField>
        </FilterGroup>
        <FilterGroup title={tDoc('filters.groups.money')}>
          <AmountRange label={tDoc('filters.amount')} min={filters.amount_min} max={filters.amount_max} minLabel={tDoc('filters.min')} maxLabel={tDoc('filters.max')} />
          <AmountRange
            label={
              <InfoHint hint={tDoc('filters.netHint')}>
                <span>{tDoc('filters.net')}</span>
              </InfoHint>
            }
            names={['net_min', 'net_max']}
            min={filters.net_min}
            max={filters.net_max}
            minLabel={tDoc('filters.min')}
            maxLabel={tDoc('filters.max')}
          />
          <FilterField label={tDoc('filters.currency')}>
            <select name="currency" defaultValue={filters.currency ?? ''} className={field}>
              <option value="">{tDoc('filters.any')}</option>
              {currencyOptions.map((c) => (
                <option key={c} value={c}>
                  {currencyOptionLabel(c, locale)}
                </option>
              ))}
            </select>
          </FilterField>
          <FilterField label={tDoc('fields.paymentMethod')}>
            <select name="payment_method" defaultValue={filters.payment_method ?? ''} className={field}>
              <option value="">{tDoc('filters.any')}</option>
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {tDoc(`payment.${m}`)}
                </option>
              ))}
            </select>
          </FilterField>
          <FilterField label={tDoc('filters.paidState')}>
            <select name="paid_state" defaultValue={filters.paid_state ?? ''} className={field}>
              <option value="">{tDoc('filters.any')}</option>
              {PAID_STATES.map((p) => (
                <option key={p} value={p}>
                  {tDoc(`filters.paidStates.${p}`)}
                </option>
              ))}
            </select>
          </FilterField>
          <FilterField
            label={
              <InfoHint hint={tDoc('filters.overdueDaysHint')}>
                <span>{tDoc('filters.overdueDays')}</span>
              </InfoHint>
            }
          >
            <select name="overdue_days" defaultValue={filters.overdue_days ?? ''} className={field}>
              <option value="">{tDoc('filters.any')}</option>
              {['1', '7', '14', '30', '60', '90'].concat(filters.overdue_days && !['1', '7', '14', '30', '60', '90'].includes(filters.overdue_days) ? [filters.overdue_days] : []).map((d) => (
                <option key={d} value={d}>
                  {tDoc('filters.overduePill').replace('#', d)}
                </option>
              ))}
            </select>
          </FilterField>
          <FilterField
            label={
              <InfoHint hint={tDoc('filters.dueMinHint')}>
                <span>{tDoc('filters.dueMin')}</span>
              </InfoHint>
            }
          >
            <input type="number" name="due_min" min={0} step="any" inputMode="decimal" defaultValue={filters.due_min} className={cn(field, 'w-full')} />
          </FilterField>
          {bankAccounts.length > 0 && (
            <FilterField label={tDoc('filters.bankAccount')}>
              <select name="bank_account_id" defaultValue={filters.bank_account_id ?? ''} className={field}>
                <option value="">{tDoc('filters.any')}</option>
                {bankAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label} ({bankAccountLine(a)})
                  </option>
                ))}
              </select>
            </FilterField>
          )}
          <FilterField
            label={
              <InfoHint hint={tDoc('filters.vatRateHint')}>
                <span>{tDoc('filters.vatRate')}</span>
              </InfoHint>
            }
          >
            <select name="vat_rate" defaultValue={filters.vat_rate ?? ''} className={field}>
              <option value="">{tDoc('filters.any')}</option>
              {vatRateOptions.map((r) => (
                <option key={r} value={r}>
                  {r} %
                </option>
              ))}
            </select>
          </FilterField>
          <FilterField label={tDoc('filters.reverseCharge')}>{yesNoSelect('reverse_charge')}</FilterField>
          {namedPartners.length >= 2 && (
            <FilterField
              label={
                <InfoHint hint={tDoc('filters.partnerHint')}>
                  <span>{tDoc('filters.partner')}</span>
                </InfoHint>
              }
            >
              <select name="partner" defaultValue={filters.partner ?? ''} className={field}>
                <option value="">{tDoc('filters.any')}</option>
                {namedPartners.map((p) => (
                  <option key={p.id} value={p.id}>
                    {partnerLabel(p.id)}
                  </option>
                ))}
              </select>
            </FilterField>
          )}
        </FilterGroup>
        <FilterGroup title={tDoc('filters.groups.communication')}>
          <FilterField label={tDoc('filters.sent')}>{yesNoSelect('sent', tDoc('filters.sentYes'), tDoc('filters.sentNo'))}</FilterField>
          <FilterField
            label={
              <InfoHint hint={tDoc('filters.viewedHint')}>
                <span>{tDoc('filters.viewed')}</span>
              </InfoHint>
            }
          >
            {yesNoSelect('viewed')}
          </FilterField>
          <FilterField label={tDoc('filters.reminded')}>{yesNoSelect('reminded')}</FilterField>
          <FilterField
            label={
              <InfoHint hint={tDoc('filters.clientResponseHint')}>
                <span>{tDoc('filters.clientResponse')}</span>
              </InfoHint>
            }
          >
            <select name="client_response" defaultValue={filters.client_response ?? ''} className={field}>
              <option value="">{tDoc('filters.any')}</option>
              {CLIENT_RESPONSES.map((r) => (
                <option key={r} value={r}>
                  {tDoc(`filters.clientResponses.${r}`)}
                </option>
              ))}
            </select>
          </FilterField>
        </FilterGroup>
        <FilterGroup title={tDoc('filters.groups.content')}>
          <FilterField label={tDoc('filters.item')}>
            <input name="item" defaultValue={filters.item} placeholder={tDoc('filters.itemPlaceholder')} className={cn(field, 'w-full')} />
          </FilterField>
          <FilterField
            label={
              <InfoHint hint={tDoc('filters.noteHint')}>
                <span>{tDoc('filters.note')}</span>
              </InfoHint>
            }
          >
            <input name="note" defaultValue={filters.note} placeholder={tDoc('filters.notePlaceholder')} className={cn(field, 'w-full')} />
          </FilterField>
          <FilterField
            label={
              <InfoHint hint={tDoc('filters.symbolHint')}>
                <span>{tDoc('filters.symbol')}</span>
              </InfoHint>
            }
          >
            <input name="symbol" inputMode="numeric" pattern="[0-9]{1,10}" defaultValue={filters.symbol} className={cn(field, 'w-full')} />
          </FilterField>
          <FilterField label={tDoc('fields.orderNumber')}>
            <input name="order_number" defaultValue={filters.order_number} className={cn(field, 'w-full')} />
          </FilterField>
          <FilterField
            label={
              <InfoHint hint={tDoc('filters.customFieldHint')}>
                <span>{tDoc('filters.customField')}</span>
              </InfoHint>
            }
          >
            <input name="custom_field" defaultValue={filters.custom_field} placeholder={tDoc('filters.customFieldPlaceholder')} className={cn(field, 'w-full')} />
          </FilterField>
          {/* Fields with a short list of values (Projekt: A / B) pick from it instead of typing. */}
          {fieldOptions.map((o) => {
            const current = customValueOf(filters.custom_value);
            return (
              <FilterField key={o.label} label={o.label}>
                <select
                  name="custom_value"
                  defaultValue={current?.[0] === o.label ? filters.custom_value : ''}
                  className={cn(field, 'w-full')}
                >
                  <option value="">{tDoc('filters.any')}</option>
                  {o.values.map((v) => (
                    <option key={v} value={JSON.stringify([o.label, v])}>
                      {v}
                    </option>
                  ))}
                </select>
              </FilterField>
            );
          })}
          <FilterField label={tDoc('filters.hasCustomFields')}>{yesNoSelect('has_custom_fields')}</FilterField>
          <FilterField label={tDoc('filters.attachments')}>{yesNoSelect('attachments')}</FilterField>
          <FilterField label={tDoc('filters.internalNote')}>{yesNoSelect('internal_note')}</FilterField>
          <FilterField label={tDoc('filters.language')}>
            <select name="language" defaultValue={filters.language ?? ''} className={field}>
              <option value="">{tDoc('filters.any')}</option>
              {DOCUMENT_LANGUAGES.map((l) => (
                <option key={l} value={l}>
                  {docLanguageLabel(l, (b) => tDoc(`filters.languages.${b}`))}
                </option>
              ))}
            </select>
          </FilterField>
        </FilterGroup>
        <FilterGroup title={tDoc('filters.groups.origin')}>
          <FilterField label={tDoc('filters.source')}>
            <select name="source" defaultValue={filters.source ?? ''} className={field}>
              <option value="">{tDoc('filters.any')}</option>
              {SOURCES.map((src) => (
                <option key={src} value={src}>
                  {tDoc(`filters.sources.${src}`)}
                </option>
              ))}
            </select>
          </FilterField>
          {team.members.length > 1 && (
            <FilterField label={tDoc('filters.issuedBy')}>
              <select name="issued_by" defaultValue={filters.issued_by ?? ''} className={field}>
                <option value="">{tDoc('filters.any')}</option>
                {team.members.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.name || m.email}
                  </option>
                ))}
              </select>
            </FilterField>
          )}
          <FilterField
            label={
              <InfoHint hint={tDoc('filters.relatedHint')}>
                <span>{tDoc('filters.related')}</span>
              </InfoHint>
            }
          >
            {yesNoSelect('related')}
          </FilterField>
          <FilterField
            label={
              <InfoHint hint={tDoc('filters.needsAttentionHint')}>
                <span>{tDoc('filters.needsAttention')}</span>
              </InfoHint>
            }
          >
            {yesNoSelect('needs_attention')}
          </FilterField>
        </FilterGroup>
      </FilterPanel>

      <SealedSearchTable rows={invoices} filtered={Boolean(query)} home={home} newHref="/invoices/new" partners={partners} note={filters.note} item={filters.item} />
    </div>
  );
}
