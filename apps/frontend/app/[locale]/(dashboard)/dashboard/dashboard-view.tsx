'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import { ColorDot } from '@/components/color-dot';
import { isContactColor } from '@/lib/contact-colors';
import {
  AlertTriangle,
  CalendarPlus,
  FolderInput,
  Globe,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Banknote,
  BellOff,
  ChevronRight,
  Clock,
  CalendarClock,
  Download,
  FilePlus2,
  FileText,
  Landmark,
  LayoutTemplate,
  Plus,
  Mic,
  MoreHorizontal,
  QrCode,
  Receipt,
  RefreshCw,
  Settings2,
  UserPlus,
  Users,
  Timer,
  X,
  type LucideIcon
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { DragHandle, moveBy, useDragSort } from '@/components/drag-sort';
import { InfoHint } from '@/components/info-hint';
import { SealedTotal } from '@/components/vault/sealed-amounts';
import { useMergedSummary } from '@/components/vault/sealed-reports';
import { Modal, buttonClass } from '@/components/modal';
import { toast } from '@/components/toaster';
import { Link, useRouter } from '@/i18n/navigation';
import { STATUS_BADGE_CLASSES, displayStatus, formatDate, formatMoney } from '@/lib/invoice-ui';
import {
  TAX_DEADLINE_KINDS,
  defaultTaxDeadlineKinds,
  relevantTaxDeadlineKinds,
  taxDeadlinesFor,
  type OfficialTaxEvent,
  type TaxProfile,
  type TaxDeadline,
  type TaxDeadlineKind
} from '@/lib/tax-deadlines';
import {
  NO_TAX_DEADLINE_MARKS,
  advanceForDeadline,
  chosenPackTaxKeys,
  countryFeatures,
  defaultPackTaxKeys,
  hasPackTaxCalendar,
  homeCurrencyForCountry,
  isTaxAdvanceKind,
  splitTaxDeadlines,
  taxDeadlineDay,
  taxDeadlineKey,
  type TaxDeadlineMarks
} from '@faktur/cz-compliance';
import { setTaxDeadlineDone, setTaxDeadlineMuted } from '@/lib/tax-deadline-actions';
import { PackTaxDeadlines, PackTaxKindsPicker } from '@/components/pack-tax-deadlines';
import type { TaxAdvances } from '@/lib/vat-status';
import { formatElapsed, formatMinutes, type TimeSummary } from '@/lib/time-ui';

const DEFAULT_PROFILE: TaxProfile = { country: 'CZ', vatStatus: 'non_payer', legalEntity: false };
import { cn } from '@/lib/utils';
import { saveDashboardConfig } from './actions';
import { USAGE_DRIVEN_KEYS, recommendDashboard, withUsageDefaults, type DashboardRecommendation, type Usage, type UsageDrivenKey } from '@/lib/usage-defaults';
import {
  DEFAULT_TILES,
  FULL_ABILITIES,
  KPI_CARDS,
  QUICK_TILES,
  type DashboardAbilities,
  type DashboardConfig,
  type DashboardConfigPatch,
  type DashboardDoc,
  type DashboardSummary,
  type KpiCard,
  type PeriodStats,
  type QuickTile
} from './types';
import { PeriodReport } from './period-report';
import { ReferralNudge } from '@/components/referral-nudge';
import { TaxReturnNudge } from '@/components/tax-return-nudge';
import { ConfidentialText } from '@/components/vault/confidential-text';
import type { FirstStep } from '@/lib/first-steps';
import { FirstSteps } from './first-steps';

const DEFAULT_CONFIG: DashboardConfig = {
  cards: ['revenue_month', 'unpaid', 'overdue', 'expenses_month'],
  tiles: null,
  showChart: true,
  showRecent: true,
  showTopCustomers: true,
  showDueSoon: true,
  showTaxDeadlines: true,
  taxDeadlines: null,
  showFxRates: true,
  fxCurrencies: null,
  taxAmounts: null,
  showFirstSteps: true
};

const FX_CHOICES = ['EUR', 'USD', 'GBP', 'PLN', 'HUF', 'CHF', 'JPY', 'CNY'] as const;
const DEFAULT_FX = ['EUR', 'USD', 'GBP'];
/** Matches the backend limit on saved ČNB currencies. */
const FX_MAX = 12;

/** Where each KPI card leads, its icon and tone. */
const CARD_META: Record<KpiCard, { href: string }> = {
  revenue_month: { href: '/invoices?type=invoice' },
  unpaid: { href: '/invoices?status=issued' },
  overdue: { href: '/invoices?status=overdue' },
  expenses_month: { href: '/expenses' },
  revenue_year: { href: '/invoices?type=invoice' },
  drafts: { href: '/invoices?status=draft' },
  profit_month: { href: '/expenses' },
  vat_month: { href: '/settings/exports' },
  due_soon: { href: '' },
  unviewed: { href: '/invoices?status=issued&sent=yes&viewed=no' },
  missing_receipts: { href: '/expenses?receipt=no' }
};

const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** Issued documents due today … in 7 days (same window as the backend's DUE_SOON_DAYS). */
function dueSoonHref() {
  const from = new Date();
  const to = new Date(from.getFullYear(), from.getMonth(), from.getDate() + 7);
  return `/invoices?status=issued&date_field=due&from=${isoDay(from)}&to=${isoDay(to)}`;
}

/** A tile whose page the member can't use is left out (also of a saved choice). */
function tileAllowed(tile: QuickTile, a: DashboardAbilities): boolean {
  switch (tile) {
    case 'new_invoice':
    case 'new_proforma':
    case 'new_quote':
    case 'dictate_invoice':
    case 'templates':
    case 'bulk':
      return a.createInvoices;
    case 'new_expense':
    case 'scan_invoice':
      return a.createExpenses;
    case 'new_contact':
      return a.createContacts;
    case 'bank':
    case 'bank_sync':
      return !a.hidden.includes('bank');
    case 'exports':
      return a.exports;
    case 'calendar_feed':
      return a.integrations;
    case 'public_profile':
    case 'migration':
      return a.manage;
  }
}

function cardAllowed(card: KpiCard, a: DashboardAbilities): boolean {
  if (card === 'expenses_month' || card === 'profit_month' || card === 'missing_receipts') return !a.hidden.includes('expenses');
  return !a.hidden.includes('invoices');
}

/**
 * An accountant opens the overview to close the books: what is unpaid or
 * overdue, receipts still missing, VAT and the exports, before any sales
 * figures. Their own saved choice still wins (withUsageDefaults).
 */
function forRole(rec: DashboardRecommendation, a: DashboardAbilities): DashboardRecommendation {
  if (a.role !== 'accountant') return rec;
  return {
    ...rec,
    cards: ['unpaid', 'overdue', 'missing_receipts', 'vat_month'],
    tiles: ['exports', 'new_expense', 'scan_invoice', 'bank', 'new_invoice']
  };
}

const TILE_META: Record<QuickTile, { href: string; icon: LucideIcon }> = {
  new_invoice: { href: '/invoices/new', icon: FilePlus2 },
  new_proforma: { href: '/invoices/new?type=proforma', icon: Banknote },
  new_quote: { href: '/invoices/new?type=quote', icon: FileText },
  new_expense: { href: '/expenses/new', icon: Receipt },
  scan_invoice: { href: '/expenses/new?scan=1', icon: QrCode },
  dictate_invoice: { href: '/invoices/new?dictate=1', icon: Mic },
  calendar_feed: { href: '/settings/integrations#calendar', icon: CalendarPlus },
  public_profile: { href: '/settings/public-profile', icon: Globe },
  migration: { href: '/settings/import', icon: FolderInput },
  templates: { href: '/invoices/templates', icon: LayoutTemplate },
  bulk: { href: '/invoices/bulk', icon: Users },
  new_contact: { href: '/contacts', icon: UserPlus },
  bank: { href: '/bank', icon: Landmark },
  bank_sync: { href: '/bank', icon: RefreshCw },
  exports: { href: '/settings/exports', icon: Download }
};

function normalize(config: DashboardConfig | null): DashboardConfig {
  const merged = { ...DEFAULT_CONFIG, ...(config ?? {}) };
  return { ...merged, cards: merged.cards.filter((c): c is KpiCard => (KPI_CARDS as readonly string[]).includes(c)) };
}

export function DashboardView({
  summary: serverSummary,
  initialConfig,
  firstName,
  profile = DEFAULT_PROFILE,
  advances = [],
  country = 'CZ',
  time = null,
  stats = null,
  usage = null,
  referral = null,
  taxReturnYear = null,
  abilities = FULL_ABILITIES,
  taxMarks = null,
  firstSteps = null
}: {
  summary: DashboardSummary;
  initialConfig: DashboardConfig | null;
  firstName: string | null;
  /** VAT status, country and legal form: decides which deadlines apply; region moves them off Land / canton holidays. */
  profile?: TaxProfile & { region?: string | null };
  /** OSVČ advances by period from Settings → Fakturační údaje (the only source for social / health / flat tax amounts). */
  advances?: TaxAdvances;
  /** Company country: an SK company books its insurance as an expense from the deadline card. */
  country?: string;
  time?: TimeSummary | null;
  /** The period card; without it (older backend) the fixed 12-month chart shows. */
  stats?: PeriodStats | null;
  /** What the company uses: decides the defaults the member hasn't overridden. */
  usage?: Usage | null;
  /** Invite card after the first paid invoice, while nobody has been invited yet. */
  referral?: { code: string; link: string; welcome: number; reward: number } | null;
  /** January to March: the tax year whose return-basis card shows (the company invoiced in it). */
  taxReturnYear?: number | null;
  /** What the member's role allows: actions they can't take are not offered. */
  abilities?: DashboardAbilities;
  /** The company's done marks and muted kinds for the deadline card (null: unknown, the card can't mark anything). */
  taxMarks?: TaxDeadlineMarks | null;
  /** The "První kroky" checklist (lib/first-steps.ts); null when it has nothing to show. */
  firstSteps?: FirstStep[] | null;
}) {
  const t = useTranslations('dashboard');
  const locale = useLocale();
  // Sealed amounts join the sums once this tab has opened them.
  const { summary, missing: sealedMissing } = useMergedSummary(serverSummary);
  const [stored, setStored] = useState(() => normalize(initialConfig));
  const [savedKeys, setSavedKeys] = useState<string[] | undefined>(initialConfig?.savedKeys);
  const recommendation = useMemo(() => forRole(recommendDashboard(usage), abilities), [usage, abilities]);
  // Saved choices win; every key the member never touched follows usage.
  const config = useMemo(() => normalize(withUsageDefaults(stored, savedKeys, recommendation)), [stored, savedKeys, recommendation]);
  const cards = config.cards.filter((card) => cardAllowed(card, abilities));
  const [customizing, setCustomizing] = useState(false);
  const money = (n: number) => formatMoney(n, summary.currency, locale);
  // Cards show whole units: on a phone two decimals cut the amount off. The exact one is in the title.
  const amount = (n: number) => {
    try {
      return { value: new Intl.NumberFormat(locale, { style: 'currency', currency: summary.currency, maximumFractionDigits: 0 }).format(n), exact: money(n) };
    } catch {
      return { value: money(n), exact: money(n) };
    }
  };
  const { kpi } = summary;
  // The accountant's main job here is the exports; others issue invoices.
  const primary =
    abilities.role === 'accountant' && abilities.exports
      ? { href: '/settings/exports', icon: Download, label: t('exportsCta') }
      : abilities.createInvoices
        ? { href: '/invoices/new', icon: Plus, label: t('newInvoice') }
        : null;
  // A "new invoice" tile next to the "new invoice" button says the same thing twice.
  const tiles = (config.tiles ?? DEFAULT_TILES).filter(
    (id): id is QuickTile =>
      (QUICK_TILES as readonly string[]).includes(id) && tileAllowed(id as QuickTile, abilities) && !(id === 'new_invoice' && primary?.href === '/invoices/new')
  );

  const cardValue: Record<KpiCard, { value: string; exact?: string; sub: string }> = {
    revenue_month: { ...amount(kpi.revenueMonth), sub: t('cards.revenue_month.sub') },
    unpaid: { ...amount(kpi.unpaidTotal), sub: t('cards.unpaid.sub', { count: kpi.unpaidCount }) },
    overdue: { ...amount(kpi.overdueTotal), sub: t('cards.overdue.sub', { count: kpi.overdueCount }) },
    expenses_month: { ...amount(kpi.expensesMonth), sub: t('cards.expenses_month.sub') },
    revenue_year: { ...amount(kpi.revenueYear), sub: t('cards.revenue_year.sub') },
    drafts: { value: String(kpi.draftCount), sub: t('cards.drafts.sub') },
    profit_month: { ...amount(kpi.profitMonth), sub: t('cards.profit_month.sub') },
    vat_month: { ...amount(kpi.vatMonth), sub: t('cards.vat_month.sub') },
    due_soon: { ...amount(kpi.dueSoonTotal ?? 0), sub: t('cards.due_soon.sub', { count: kpi.dueSoonCount ?? 0 }) },
    unviewed: { value: String(kpi.unviewedCount ?? 0), sub: t('cards.unviewed.sub') },
    missing_receipts: { value: String(kpi.missingReceiptsCount ?? 0), sub: t('cards.missing_receipts.sub') }
  };

  const hasData = summary.recent.length > 0;

  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <h1 className="text-2xl font-extrabold tracking-tight">{firstName ? t('greeting', { name: firstName }) : t('title')}</h1>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setCustomizing(true)} className={buttonClass.ghost} title={t('customize')} aria-label={t('customize')}>
            <Settings2 className="h-4 w-4" />
            <span className="hidden sm:inline">{t('customize')}</span>
          </button>
          {primary && (
            <Link href={primary.href} className={buttonClass.primary}>
              <primary.icon className="h-4 w-4" />
              {primary.label}
            </Link>
          )}
        </div>
      </div>

      {firstSteps && <FirstSteps steps={firstSteps} />}

      {cards.length > 0 && (
        <div className="mt-5 grid grid-cols-2 gap-2 sm:mt-6 sm:gap-3 lg:grid-cols-4">
          {cards.map((card) => {
            const meta = CARD_META[card];
            const alert = card === 'overdue' && kpi.overdueCount > 0;
            return (
              <Link
                key={card}
                href={card === 'due_soon' ? dueSoonHref() : card === 'vat_month' && !abilities.exports ? '/invoices?type=invoice' : meta.href}
                className={cn(
                  'group min-w-0 rounded-xl border bg-card p-2.5 transition-colors hover:border-primary sm:p-4',
                  alert ? 'border-destructive/40' : 'border-border'
                )}
              >
                <span className="block truncate text-[11px] font-semibold text-muted-foreground sm:text-xs">{t(`cards.${card}.label`)}</span>
                <p title={cardValue[card].exact} className={cn('mt-1 truncate text-base font-extrabold tabular-nums sm:text-2xl', alert && 'text-destructive', cardValue[card].exact && 'amount')}>
                  {cardValue[card].value}
                </p>
                <p className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground sm:text-xs">
                  <span className="truncate">{cardValue[card].sub}</span>
                  <ChevronRight className="ml-auto h-3.5 w-3.5 shrink-0 opacity-0 transition-opacity group-hover:opacity-100" />
                </p>
              </Link>
            );
          })}
        </div>
      )}
      {summary.foreignCurrencyCount > 0 && <p className="mt-2 text-xs text-muted-foreground">{t('foreignNote', { count: summary.foreignCurrencyCount })}</p>}
      {sealedMissing > 0 && <p className="mt-2 text-xs text-muted-foreground">{t('sealedNote', { count: sealedMissing })}</p>}

      {tiles.length > 0 && (
        // One swipeable row on a phone: wrapped, the shortcuts took up a whole screen.
        <div className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
          {tiles.map((tile) => {
            const { href, icon: Icon } = TILE_META[tile];
            return (
              <Link
                key={tile}
                href={href}
                className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full border border-border bg-card px-4 py-2 text-sm font-semibold transition-colors hover:border-primary hover:text-primary"
              >
                <Icon className="h-4 w-4" />
                {t(`tiles.${tile}`)}
              </Link>
            );
          })}
        </div>
      )}

      {/* The checklist already leads to the first invoice; this box would say it twice. */}
      {!hasData && !firstSteps && (
        <div className="mt-6 rounded-xl border border-dashed border-border p-8 text-center">
          <p className="font-bold">{t('emptyTitle')}</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">{t(abilities.createInvoices ? 'emptyHint' : 'emptyHintReadOnly')}</p>
          {abilities.createInvoices && (
            <Link href="/invoices/new" className={cn(buttonClass.primary, 'mt-4')}>
              {t('newInvoice')}
            </Link>
          )}
        </div>
      )}

      {summary.overdue.length > 0 && (
        <section className="mt-6 rounded-xl border border-destructive/30 bg-destructive/5 p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-bold text-destructive">
              <AlertTriangle className="h-4 w-4" />
              {t('overdueTitle', { count: kpi.overdueCount })}
            </h2>
            <Link href="/invoices?status=overdue" className="text-sm font-semibold text-destructive hover:underline">
              {t('showAll')}
            </Link>
          </div>
          <DocList docs={summary.overdue} showDue />
        </section>
      )}

      {config.showDueSoon && (summary.dueSoon?.length ?? 0) > 0 && (
        <section className="mt-6 rounded-xl border border-warning/30 bg-warning/5 p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-bold">
              <CalendarClock className="h-4 w-4 text-warning" />
              {t('dueSoonTitle', { count: kpi.dueSoonCount ?? 0 })}
            </h2>
            <Link href={dueSoonHref()} className="text-sm font-semibold text-primary hover:underline">
              {t('showAll')}
            </Link>
          </div>
          <DocList docs={summary.dueSoon ?? []} showDue />
        </section>
      )}

      {taxReturnYear != null && <TaxReturnNudge year={taxReturnYear} />}
      {referral && <ReferralNudge {...referral} />}
      {time && <TimeCard time={time} />}
      {config.showTaxDeadlines && countryFeatures(country).taxDeadlines && <TaxDeadlines kinds={taxKindsOf(config, profile)} profile={profile} advances={advances} amounts={config.taxAmounts ?? {}} country={country} abilities={abilities} initialMarks={taxMarks} />}
      {config.showTaxDeadlines && hasPackTaxCalendar(country) && (
        <PackTaxDeadlines profile={profile} keys={chosenPackTaxKeys(profile, config.taxDeadlines)} initialMarks={taxMarks} canMark={abilities.markDeadlines} />
      )}
      {country === 'CZ' && (config.showFxRates ?? true) && <FxRates currencies={config.fxCurrencies ?? DEFAULT_FX} />}

      <div className={cn('mt-6 grid gap-4', config.showChart && config.showTopCustomers && 'lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]')}>
        {config.showChart && hasData && (stats ? <PeriodReport initial={stats} compact usage={usage} home={homeCurrencyForCountry(country)} /> : <RevenueChart chart={summary.chart} money={money} />)}
        {config.showTopCustomers && summary.topCustomers.length > 0 && (
          <section className="rounded-xl border border-border bg-card p-4">
            <h2 className="font-bold">
              {t('topCustomers')} <span className="text-xs font-normal text-muted-foreground">{t('topCustomersHint')}</span>
            </h2>
            <ol className="mt-3 space-y-1">
              {summary.topCustomers.map((c, i) => {
                const top = summary.topCustomers[0]?.total ?? 0;
                const share = top > 0 ? (c.total / top) * 100 : 0;
                return (
                  <li key={c.contactId}>
                    <Link href={`/contacts/${c.contactId}`} className="block rounded-lg px-2 py-1.5 hover:bg-secondary">
                      <span className="flex items-center gap-2 text-sm">
                        <span className="w-4 text-xs font-bold text-muted-foreground">{i + 1}.</span>
                        <span className="min-w-0 flex-1 truncate font-medium">{c.name}</span>
                        <span className="shrink-0 font-semibold tabular-nums"><span className="amount">{money(c.total)}</span></span>
                      </span>
                      <span className="ml-6 mt-1 block h-1 rounded-full bg-secondary">
                        <span className="block h-1 rounded-full bg-primary" style={{ width: `${share}%` }} />
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ol>
          </section>
        )}
      </div>

      {config.showRecent && hasData && (
        <section className="mt-4 rounded-xl border border-border bg-card p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-bold">{t('recent')}</h2>
            <Link href="/invoices" className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">
              {t('showAll')} <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <DocList docs={summary.recent} />
        </section>
      )}

      <CustomizeModal
        open={customizing}
        onClose={() => setCustomizing(false)}
        config={config}
        profile={profile}
        country={country}
        usage={usage}
        recommendation={recommendation}
        savedKeys={savedKeys}
        abilities={abilities}
        onSaved={(patch) => {
          const kept = Object.fromEntries(Object.entries(patch).filter(([, v]) => v != null)) as Partial<DashboardConfig>;
          setStored((cur) => normalize({ ...cur, ...kept }));
          setSavedKeys((cur) => {
            const keys = new Set(cur ?? []);
            for (const [k, v] of Object.entries(patch)) {
              if (v == null) keys.delete(k);
              else keys.add(k);
            }
            return [...keys];
          });
          setCustomizing(false);
        }}
      />
    </div>
  );
}

function DocList({ docs, showDue = false }: { docs: DashboardDoc[]; showDue?: boolean }) {
  const t = useTranslations('dashboard');
  const tDoc = useTranslations('doc');
  const tStatus = useTranslations('invoices.status');
  const tGloss = useTranslations('glossary');
  const tColors = useTranslations('contacts.colors');
  const locale = useLocale();
  return (
    <ul className="mt-2 divide-y divide-border">
      {docs.map((doc) => {
        const status = displayStatus(doc);
        return (
          <li key={doc.id}>
            <Link href={`/invoices/${doc.id}`} className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-2.5 text-sm hover:bg-secondary/60">
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 truncate font-semibold">
                  <ColorDot color={doc.contactColor} label={isContactColor(doc.contactColor) ? tGloss('contactColor', { color: tColors(doc.contactColor) }) : undefined} />
                  <span className="truncate">{doc.contactName ? <ConfidentialText value={doc.contactName} compact /> : tDoc('noCustomer')}</span>
                </span>
                <span className="block truncate text-xs text-muted-foreground">
                  {tDoc(`type.${doc.documentType}`)} {doc.invoiceNumber ?? tDoc('unnumbered')}
                  {' · '}
                  {showDue ? t('dueOn', { date: formatDate(doc.dueDate, locale) ?? '–' }) : formatDate(doc.issueDate, locale) ?? '–'}
                </span>
              </span>
              <span title={tGloss(`status.${status}`)} className={cn('hidden shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold sm:inline-flex', STATUS_BADGE_CLASSES[status])}>
                {status === 'overdue' ? tDoc('overdue') : tStatus(status)}
              </span>
              <span className="flex w-28 shrink-0 flex-col items-end text-right font-semibold tabular-nums">
                {doc.total == null ? (
                  <SealedTotal cipher={doc.encAmounts} currency={doc.currency} compact />
                ) : (
                  <span className="amount">{formatMoney(doc.total, doc.currency, locale)}</span>
                )}
                {/* The full badge does not fit next to the amount on phones, so it sits under it, smaller. */}
                <span title={tGloss(`status.${status}`)} className={cn('mt-0.5 inline-flex rounded-full px-1.5 py-px text-[10px] font-semibold leading-4 sm:hidden', STATUS_BADGE_CLASSES[status])}>
                  {status === 'overdue' ? tDoc('overdue') : tStatus(status)}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function RevenueChart({ chart, money }: { chart: DashboardSummary['chart']; money: (n: number) => string }) {
  const t = useTranslations('dashboard');
  const locale = useLocale();
  const max = Math.max(1, ...chart.flatMap((m) => [m.revenue, m.expenses]));
  const monthLabel = (key: string) => new Intl.DateTimeFormat(locale, { month: 'short' }).format(new Date(`${key}-01T00:00:00`));
  const totalRevenue = chart.reduce((s, m) => s + m.revenue, 0);
  const totalExpenses = chart.reduce((s, m) => s + m.expenses, 0);

  return (
    <section className="rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-bold">{t('chart.title')}</h2>
          <p className="text-xs text-muted-foreground">{t('chart.hint')}</p>
        </div>
        <div className="flex gap-4 text-xs">
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-primary" />
            {t('chart.revenue')} <strong className="tabular-nums"><span className="amount">{money(totalRevenue)}</span></strong>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-muted-foreground/40" />
            {t('chart.expenses')} <strong className="tabular-nums"><span className="amount">{money(totalExpenses)}</span></strong>
          </span>
        </div>
      </div>
      <div className="mt-4 flex h-44 items-end gap-1 sm:gap-2" role="img" aria-label={t('chart.title')}>
        {chart.map((m) => (
          <div key={m.month} className="group relative flex h-full flex-1 flex-col justify-end">
            <div className="flex h-full items-end justify-center gap-0.5">
              <div className="w-1/2 max-w-4 rounded-t bg-primary transition-opacity group-hover:opacity-80" style={{ height: `${(m.revenue / max) * 100}%` }} />
              <div className="w-1/2 max-w-4 rounded-t bg-muted-foreground/40" style={{ height: `${(m.expenses / max) * 100}%` }} />
            </div>
            <span className="mt-1 text-center text-[10px] text-muted-foreground">{monthLabel(m.month)}</span>
            <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-lg bg-foreground px-2 py-1 text-[11px] text-background shadow group-hover:block">
              {monthLabel(m.month)}: {money(m.revenue)} / {money(m.expenses)}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

function CustomizeModal({
  open,
  onClose,
  config,
  onSaved,
  profile,
  country,
  usage,
  recommendation,
  savedKeys,
  abilities
}: {
  open: boolean;
  onClose: () => void;
  config: DashboardConfig;
  onSaved: (patch: DashboardConfigPatch) => void;
  profile: TaxProfile;
  country: string;
  usage: Usage | null;
  recommendation: DashboardRecommendation;
  savedKeys: string[] | undefined;
  abilities: DashboardAbilities;
}) {
  const t = useTranslations('dashboard');
  const router = useRouter();
  const [cards, setCards] = useState<KpiCard[]>(config.cards);
  const [tiles, setTiles] = useState<string[]>(config.tiles ?? DEFAULT_TILES);
  const [sections, setSections] = useState({
    showChart: config.showChart,
    showRecent: config.showRecent,
    showTopCustomers: config.showTopCustomers,
    showDueSoon: config.showDueSoon,
    showTaxDeadlines: config.showTaxDeadlines,
    showFxRates: config.showFxRates ?? true
  });
  const [fx, setFx] = useState<string[]>(config.fxCurrencies ?? DEFAULT_FX);
  // Usage-driven keys the member changed (or saved before); the others are sent as null and keep following usage.
  const [touched, setTouched] = useState<Set<UsageDrivenKey>>(
    () => new Set(USAGE_DRIVEN_KEYS.filter((k) => (savedKeys ?? USAGE_DRIVEN_KEYS).includes(k)))
  );
  const touch = (key: UsageDrivenKey) => setTouched((cur) => (cur.has(key) ? cur : new Set(cur).add(key)));
  // Every currency ČNB publishes; the short fallback list is used when cnb.cz is unreachable.
  const [fxList, setFxList] = useState<{ code: string; country: string; name: string }[] | null>(null);
  useEffect(() => {
    let alive = true;
    fetch('/api/dashboard/fx-rates/currencies')
      .then((r) => (r.ok ? r.json() : null))
      .then((json: { currencies?: { code: string; country: string; name: string }[] | null } | null) => alive && setFxList(json?.currencies ?? null))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  const fxChoices = fxList
    ? [...fxList].sort((a, b) => a.code.localeCompare(b.code)).map((c) => ({ code: c.code, label: `${c.name} (${c.country})` }))
    : FX_CHOICES.map((code) => ({ code, label: '' }));
  const fxNames: Record<string, string> = Object.fromEntries(fxChoices.map((c) => [c.code, c.label]));
  const [taxKinds, setTaxKinds] = useState<TaxDeadlineKind[]>(() => taxKindsOf(config, profile));
  const defaultKinds = defaultTaxDeadlineKinds(profile.vatStatus, profile.flatTax ?? null, profile.country);
  // Pack countries (GB, US, …) save the pack's own keys in the same `taxDeadlines` slot.
  const packCalendar = hasPackTaxCalendar(country);
  const defaultPackKeys = defaultPackTaxKeys(profile);
  const [packKeys, setPackKeys] = useState<string[]>(() => chosenPackTaxKeys(profile, config.taxDeadlines));
  const savedTaxKinds = packCalendar
    ? sameKinds(packKeys, defaultPackKeys) ? null : packKeys
    : sameKinds(taxKinds, defaultKinds) ? null : taxKinds;
  const [taxAmounts, setTaxAmounts] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(config.taxAmounts ?? {}).map(([k, v]) => [k, String(v)]))
  );
  const [saving, start] = useTransition();

  // Cards keep the user's order; unchecked ones are listed after, in default order.
  const ordered = [...cards, ...KPI_CARDS.filter((c) => !cards.includes(c))].filter((c) => cardAllowed(c, abilities));
  const toggleCard = (card: KpiCard) => {
    touch('cards');
    setCards((cur) => (cur.includes(card) ? cur.filter((c) => c !== card) : [...cur, card]));
  };
  const move = (card: KpiCard, dir: -1 | 1) => setCards((cur) => moveBy(cur, card, dir));
  const sort = useDragSort(cards, (next) => {
    touch('cards');
    setCards(next);
  });
  const tReports = useTranslations('reports.customize');
  /** Same tags as the report customizer: why the usage-based defaults leave a card out. */
  const unusedTag = (card: KpiCard): string | null => {
    if (!usage) return null;
    if (card === 'vat_month' && !usage.has.vat) return usage.vatStatus === 'non_payer' ? tReports('notVatPayer') : tReports('notUsed');
    if ((card === 'expenses_month' || card === 'profit_month') && !usage.has.expenses) return tReports('notUsed');
    return null;
  };
  const toggleTile = (tile: string) => {
    touch('tiles');
    setTiles((cur) => (cur.includes(tile) ? cur.filter((x) => x !== tile) : [...cur, tile]));
  };
  /** Untouched usage-driven keys go out as null, so they keep adapting. */
  const choices = (next: DashboardConfigPatch): DashboardConfigPatch => {
    const out: DashboardConfigPatch = { ...next };
    for (const key of USAGE_DRIVEN_KEYS) if (!touched.has(key)) out[key] = null;
    return out;
  };

  const save = (next: DashboardConfigPatch) =>
    start(async () => {
      const result = await saveDashboardConfig(next);
      if (!result.ok) {
        toast({ text: t('customizeFailed', { reason: result.error }), tone: 'err' });
        return;
      }
      toast({ text: t('customizeSaved'), tone: 'ok' });
      onSaved(next);
      router.refresh();
    });

  const check = 'h-4 w-4 accent-primary';
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('customize')}
      className="max-w-lg"
      footer={
        <>
          <button
            type="button"
            className={cn(buttonClass.ghost, 'mr-auto')}
            disabled={saving}
            onClick={() => {
              setCards(recommendation.cards.filter((c): c is KpiCard => (KPI_CARDS as readonly string[]).includes(c)));
              setTiles(recommendation.tiles);
              setSections({ showChart: true, showRecent: true, showTopCustomers: true, showDueSoon: true, showTaxDeadlines: true, showFxRates: recommendation.showFxRates });
              setFx(recommendation.fxCurrencies);
              setTouched(new Set());
              setTaxKinds(defaultKinds);
              setPackKeys(defaultPackKeys);
            }}
          >
            {t('customizeReset')}
          </button>
          <button type="button" className={buttonClass.secondary} onClick={onClose}>
            {t('cancel')}
          </button>
          <button type="button" className={buttonClass.primary} disabled={saving} onClick={() => save(choices({ cards, tiles, ...sections, taxDeadlines: savedTaxKinds, fxCurrencies: fx, taxAmounts: amountsOf(taxAmounts, taxKinds) }))}>
            {t('save')}
          </button>
        </>
      }
    >
      {usage && <UsageNote usage={usage} />}
      <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{t('customizeCards')}</h3>
      <ul className="mt-2 space-y-1">
        {ordered.map((card) => {
          const on = cards.includes(card);
          const i = cards.indexOf(card);
          const tag = unusedTag(card);
          return (
            <li
              key={card}
              {...(on ? sort.itemProps(card) : {})}
              className={cn(
                'flex items-center gap-2 rounded-lg border py-2 pr-3 text-sm',
                on ? 'border-border bg-card pl-1' : 'border-dashed border-border pl-3 opacity-70',
                sort.dragging === card && 'border-primary shadow-md ring-2 ring-primary/20'
              )}
            >
              {on && <DragHandle label={t('dragToReorder')} {...sort.handleProps(card)} />}
              <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                <input type="checkbox" className={check} checked={on} onChange={() => toggleCard(card)} />
                <span className="min-w-0">
                  {t(`cards.${card}.label`)}
                  {tag && <span className="ml-1 text-[11px] text-muted-foreground">({tag})</span>}
                </span>
              </label>
              {on && (
                <>
                  <button type="button" aria-label={t('moveUp')} disabled={i === 0} onClick={() => {
                      touch('cards');
                      move(card, -1);
                    }} className="rounded p-1 text-muted-foreground hover:bg-secondary disabled:opacity-30">
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={t('moveDown')}
                    disabled={i === cards.length - 1}
                    onClick={() => {
                      touch('cards');
                      move(card, 1);
                    }}
                    className="rounded p-1 text-muted-foreground hover:bg-secondary disabled:opacity-30"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
            </li>
          );
        })}
      </ul>

      <h3 className="mt-5 text-xs font-bold uppercase tracking-wider text-muted-foreground">{t('customizeTiles')}</h3>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {QUICK_TILES.filter((tile) => tileAllowed(tile, abilities)).map((tile) => {
          const on = tiles.includes(tile);
          return (
            <button
              key={tile}
              type="button"
              aria-pressed={on}
              onClick={() => toggleTile(tile)}
              className={cn(
                'rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors',
                on ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-muted-foreground hover:text-foreground'
              )}
            >
              {t(`tiles.${tile}`)}
            </button>
          );
        })}
      </div>

      <h3 className="mt-5 text-xs font-bold uppercase tracking-wider text-muted-foreground">{t('customizeSections')}</h3>
      <div className="mt-2 space-y-2 text-sm">
        {(['showDueSoon', 'showTaxDeadlines', 'showFxRates', 'showChart', 'showTopCustomers', 'showRecent'] as const)
          .filter((key) => (key !== 'showFxRates' || country === 'CZ') && (key !== 'showTaxDeadlines' || countryFeatures(country).taxDeadlines || packCalendar))
          .map((key) => (
          <label key={key} className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              className={check}
              checked={sections[key]}
              onChange={(e) => {
                if (key === 'showFxRates') touch('showFxRates');
                setSections((s) => ({ ...s, [key]: e.target.checked }));
              }}
            />
            {t(`sections.${key}`)}
          </label>
        ))}
      </div>

      {sections.showFxRates && country === 'CZ' && (
        <>
          <h3 className="mt-5 text-xs font-bold uppercase tracking-wider text-muted-foreground">{t('fxRates.customizeTitle')}</h3>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
            {fx.map((code) => (
              <span key={code} className="flex h-9 items-center gap-1 rounded-lg border border-border px-2" title={fxNames[code]}>
                {code}
                <button
                  type="button"
                  className="text-muted-foreground hover:text-destructive"
                  aria-label={t('fxRates.remove', { code })}
                  onClick={() => {
                    touch('fxCurrencies');
                    setFx((prev) => prev.filter((c) => c !== code));
                  }}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
            ))}
            {fx.length < FX_MAX ? (
              <select
                aria-label={t('fxRates.add')}
                className="h-9 rounded-lg border border-border bg-background px-2 text-sm"
                value=""
                onChange={(e) => {
                  const code = e.target.value;
                  if (!code) return;
                  touch('fxCurrencies');
                  setFx((prev) => (prev.includes(code) ? prev : [...prev, code]));
                }}
              >
                <option value="">{t('fxRates.add')}</option>
                {fxChoices
                  .filter((c) => !fx.includes(c.code))
                  .map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code}
                      {c.label ? ` – ${c.label}` : ''}
                    </option>
                  ))}
              </select>
            ) : (
              <span className="text-xs text-muted-foreground">{t('fxRates.limit', { max: FX_MAX })}</span>
            )}
          </div>
        </>
      )}

      {sections.showTaxDeadlines && packCalendar && (
        <PackTaxKindsPicker profile={profile} value={packKeys} onChange={setPackKeys} />
      )}

      {sections.showTaxDeadlines && countryFeatures(country).taxDeadlines && (
        <>
          <h3 className="mt-5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
            <InfoHint hint={t('taxDeadlines.customizeHint')}>{t('taxDeadlines.customizeTitle')}</InfoHint>
          </h3>
          <div className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
            {relevantTaxDeadlineKinds(TAX_DEADLINE_KINDS, profile).map((kind) => (
              <label key={kind} className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  className={check}
                  checked={taxKinds.includes(kind)}
                  onChange={(e) =>
                    setTaxKinds((prev) => (e.target.checked ? TAX_DEADLINE_KINDS.filter((k) => k === kind || prev.includes(k)) : prev.filter((k) => k !== kind)))
                  }
                />
                {t(`taxDeadlines.kinds.${kind}`)}
              </label>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">{t('taxDeadlines.manualKindsHint')}</p>
          {!profile.legalEntity && profile.country.toUpperCase() === 'CZ' && profile.flatTax == null && (
            <p className="mt-1 text-xs text-muted-foreground">
              {t('taxDeadlines.regimeUnknown')}{' '}
              {abilities.manage && (
                <Link href="/settings/company#zalohy" className="font-semibold text-primary hover:underline" onClick={onClose}>
                  {t('taxDeadlines.regimeAnswer')}
                </Link>
              )}
            </p>
          )}
          {/* Social / health / flat tax amounts live in Settings, by period (one source for the dashboard, iCal and reports). */}
          {relevantTaxDeadlineKinds(taxKinds, profile).some(isTaxAdvanceKind) && (
            <p className="mt-4 text-xs text-muted-foreground">
              {t('taxDeadlines.advancesInSettings')}{' '}
              {abilities.manage && (
                <Link href="/settings/company#zalohy" className="font-semibold text-primary hover:underline" onClick={onClose}>
                  {t('taxDeadlines.editAdvances')}
                </Link>
              )}
            </p>
          )}
          {AMOUNT_KINDS.some((k) => taxKinds.includes(k)) && (
            <>
              <h3 className="mt-5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                <InfoHint hint={t('taxDeadlines.amountsHint')}>{t('taxDeadlines.amountsTitle')}</InfoHint>
              </h3>
              <div className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
                {AMOUNT_KINDS.filter((k) => taxKinds.includes(k)).map((kind) => (
                  <label key={kind} className="flex flex-col gap-1">
                    <span className="text-xs text-muted-foreground">{t(`taxDeadlines.kinds.${kind}`)}</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="1"
                      className="h-10 rounded-lg border border-border bg-background px-3 text-sm"
                      value={taxAmounts[kind] ?? ''}
                      onChange={(e) => setTaxAmounts((prev) => ({ ...prev, [kind]: e.target.value }))}
                    />
                  </label>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </Modal>
  );
}

/** "Recommended from what you use": a one-line summary of the facts the defaults came from. */
function UsageNote({ usage }: { usage: Usage }) {
  const t = useTranslations('dashboard.usage');
  const facts: string[] = [];
  if (usage.has.foreignCurrencies) facts.push(t('currencies', { list: usage.foreignCurrencies.slice(0, 6).join(', ') }));
  else if (usage.has.invoices) facts.push(t('onlyHome', { currency: usage.homeCurrency }));
  if (usage.has.invoices) facts.push(usage.has.expenses ? t('expenses') : t('noExpenses'));
  if (usage.has.paypal) facts.push(t('paypal'));
  if (usage.has.bank && (usage.bank.bankApi || !usage.has.paypal)) facts.push(t('bank'));
  if (usage.has.proformas) facts.push(t('proformas'));
  if (usage.has.quotes) facts.push(t('quotes'));
  return (
    <p className="mb-4 rounded-lg bg-secondary/60 px-3 py-2 text-xs text-muted-foreground">
      <span className="font-semibold text-foreground">{t('title')}:</span> {usage.has.invoices ? facts.join(' · ') : t('newAccount')}
    </p>
  );
}

/**
 * Kinds paid as a regular amount the member can type in here (shown next to
 * the deadline). The OSVČ advances (social, health, flat tax) are not here:
 * they are set by period in Settings → Fakturační údaje (#zalohy).
 */
const AMOUNT_KINDS: TaxDeadlineKind[] = ['payroll'];
/** Kinds an SK company books as a tax expense (odvody are deductible there, unlike CZ OSVČ advances). */
const SK_EXPENSE_KINDS: TaxDeadlineKind[] = ['health', 'social'];
/** Payments people usually send by standing order: the mute option is worded for that. */
const STANDING_ORDER_KINDS: TaxDeadlineKind[] = ['health', 'social', 'flat_tax'];

function amountsOf(input: Record<string, string>, kinds: TaxDeadlineKind[]): Record<string, number> | null {
  const out: Record<string, number> = {};
  for (const kind of AMOUNT_KINDS) {
    const value = Number((input[kind] ?? '').replace(',', '.'));
    if (kinds.includes(kind) && value > 0) out[kind] = Math.round(value * 100) / 100;
  }
  return Object.keys(out).length ? out : null;
}

const sameKinds = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((k) => b.includes(k));

/** The member's saved kinds win; until they pick, the defaults follow VAT status and the paušální režim answer. */
function taxKindsOf(config: DashboardConfig, profile: TaxProfile): TaxDeadlineKind[] {
  if (!config.taxDeadlines) return defaultTaxDeadlineKinds(profile.vatStatus, profile.flatTax ?? null, profile.country);
  return TAX_DEADLINE_KINDS.filter((k) => config.taxDeadlines!.includes(k));
}

/** Upcoming Czech tax & insurance due days (calendar only, weekends/holidays shifted). */
function TaxDeadlines({
  kinds,
  profile,
  advances,
  amounts,
  country,
  abilities,
  initialMarks
}: {
  kinds: TaxDeadlineKind[];
  profile: TaxProfile;
  /** Advances by period: each deadline shows the amount for the month it pays. */
  advances: TaxAdvances;
  /** The member's own amounts for the other kinds (e.g. payroll). */
  amounts: Record<string, number | undefined>;
  country: string;
  abilities: DashboardAbilities;
  /** The company's done marks and muted kinds; null = unknown (older backend), nothing can be marked then. */
  initialMarks: TaxDeadlineMarks | null;
}) {
  const t = useTranslations('dashboard.taxDeadlines');
  const locale = useLocale();
  const [marks, setMarks] = useState<TaxDeadlineMarks>(initialMarks ?? NO_TAX_DEADLINE_MARKS);
  const [showHidden, setShowHidden] = useState(false);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const canMark = abilities.markDeadlines && initialMarks !== null;
  useEffect(() => {
    if (!menuFor) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !(e.target as Element).closest?.('[data-deadline-menu]')) setMenuFor(null);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [menuFor]);
  // Optimistic: the row moves at once and comes back if the save fails.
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
  const toggleDone = (item: TaxDeadline) => {
    const key = taxDeadlineKey(item);
    const done = !marks.done.includes(key);
    update(
      { ...marks, done: done ? [...marks.done, key] : marks.done.filter((k) => k !== key) },
      () => setTaxDeadlineDone(item.kind, taxDeadlineDay(item.date), done),
      t(done ? 'markedDone' : 'markedOpen')
    );
  };
  const toggleMuted = (kind: TaxDeadlineKind, muted: boolean) => {
    setMenuFor(null);
    update(
      { ...marks, muted: muted ? [...marks.muted, kind] : marks.muted.filter((k) => k !== kind) },
      () => setTaxDeadlineMuted(kind, muted),
      muted ? t('mutedToast', { kind: t(`kinds.${kind}`) }) : t('unmutedToast', { kind: t(`kinds.${kind}`) })
    );
  };
  const kindsKey = kinds.join(',');
  // Months with EU services / foreign purchases decide souhrnné hlášení and the identified person's return.
  const needsActivity = kinds.includes('ec_sales_list') || kinds.includes('vat_identified');
  const [activity, setActivity] = useState<TaxProfile['activity'] | null | undefined>(needsActivity ? undefined : null);
  useEffect(() => {
    if (!needsActivity) return;
    let alive = true;
    fetch('/api/dashboard/vat-activity')
      .then((r) => (r.ok ? r.json() : null))
      .then((json: TaxProfile['activity'] | null) => alive && setActivity(json?.euSalesMonths ? json : null))
      .catch(() => alive && setActivity(null));
    return () => {
      alive = false;
    };
  }, [needsActivity]);
  // Official rows load on the client (the first fetch from Finanční správa can
  // take a few seconds); "today" is the browser's, so server and client agree.
  const [official, setOfficial] = useState<OfficialTaxEvent[] | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    fetch('/api/dashboard/tax-calendar')
      .then((r) => (r.ok ? r.json() : null))
      .then((json: { events?: OfficialTaxEvent[] | null } | null) => alive && setOfficial(json?.events ?? null))
      .catch(() => alive && setOfficial(null));
    return () => {
      alive = false;
    };
  }, []);
  const { country: pCountry, vatStatus, legalEntity } = profile;
  const all = useMemo<TaxDeadline[] | null>(
    () =>
      official === undefined || activity === undefined
        ? null
        : taxDeadlinesFor(
            kindsKey ? (kindsKey.split(',') as TaxDeadlineKind[]) : [],
            { country: pCountry, vatStatus, legalEntity, activity: activity ?? undefined },
            official
          ),
    [official, activity, kindsKey, pCountry, vatStatus, legalEntity]
  );
  // Muted kinds the member would otherwise see here, listed even with no row in the next 45 days, so they can be turned back on.
  const mutedKinds = TAX_DEADLINE_KINDS.filter((k) => marks.muted.includes(k) && (kinds.includes(k) || all?.some((d) => d.kind === k)));
  if (!all || (all.length === 0 && mutedKinds.length === 0)) return null;
  const split = splitTaxDeadlines(all, marks);
  const items = split.open.slice(0, 6);
  const hiddenCount = split.done.length + split.muted.length;
  const fmt = new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'numeric' });
  const currency = country === 'SK' ? 'EUR' : 'CZK';
  // The 20 January social payment covers December, so it shows December's amount (see advanceMonthOf).
  const amountOf = (item: TaxDeadline) => (isTaxAdvanceKind(item.kind) ? advanceForDeadline(advances, item.kind, item.date) : amounts[item.kind]);
  const expenseHref = (item: TaxDeadline) => {
    const params = new URLSearchParams({ description: t(`kinds.${item.kind}`) });
    const amount = amountOf(item);
    if (amount) params.set('amount', String(amount));
    return `/expenses/new?${params}`;
  };
  return (
    <section className="mt-6 rounded-xl border border-border bg-card p-4">
      <InfoHint hint={t('hint')}>
        <h2 className="flex items-center gap-2 font-bold">
          <Landmark className="h-4 w-4 text-primary" />
          {t('title')}
        </h2>
      </InfoHint>
      {items.length === 0 && <p className="mt-3 text-sm text-muted-foreground">{t('nothingOpen')}</p>}
      <ul className="mt-3 divide-y divide-border">
        {items.map((item) => (
          <li key={taxDeadlineKey(item)} className="flex items-center gap-3 py-2 text-sm">
            {canMark && (
              <input
                type="checkbox"
                checked={false}
                onChange={() => toggleDone(item)}
                aria-label={t('markDone', { kind: t(`kinds.${item.kind}`), date: fmt.format(item.date) })}
                title={t('markDoneTitle')}
                className="h-4 w-4 shrink-0 cursor-pointer accent-primary"
              />
            )}
            <span className="w-24 shrink-0 font-semibold tabular-nums">{fmt.format(item.date)}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate">{t(`kinds.${item.kind}`)}</span>
              {item.conditional && (
                <span className="block text-xs text-muted-foreground">{t(item.kind === 'ec_sales_list' ? 'onlyIfEuSales' : 'onlyIfForeignPurchase')}</span>
              )}
              {item.details && (
                <span className="block truncate text-xs text-muted-foreground" title={item.details.join('\n')}>
                  {item.details.join(' · ')}
                </span>
              )}
            </span>
            {amountOf(item) !== undefined ? (
              <span className="shrink-0 text-sm font-semibold tabular-nums"><span className="amount">{formatMoney(amountOf(item)!, currency, locale)}</span></span>
            ) : (
              isTaxAdvanceKind(item.kind) && abilities.manage && (
                <Link href="/settings/company#zalohy" className="shrink-0 text-xs font-semibold text-primary hover:underline">
                  {t('fillAmount')}
                </Link>
              )
            )}
            {country === 'SK' && SK_EXPENSE_KINDS.includes(item.kind) && abilities.createExpenses && (
              <Link href={expenseHref(item)}className="shrink-0 text-xs font-semibold text-primary hover:underline">
                {t('bookExpense')}
              </Link>
            )}
            {item.kind.startsWith('vat_') && abilities.exports && (
              <Link href="/settings/exports#epo" className="hidden shrink-0 text-xs font-semibold text-primary hover:underline sm:inline">
                {t('prepareXml')}
              </Link>
            )}
            <span
              className={cn(
                'shrink-0 whitespace-nowrap text-right text-xs font-semibold',
                item.daysLeft <= 3 ? 'text-destructive' : item.daysLeft <= 7 ? 'text-warning' : 'text-muted-foreground'
              )}
            >
              {t('daysLeft', { count: item.daysLeft })}
            </span>
            {canMark && (
              <span className="relative shrink-0" data-deadline-menu>
                <button
                  type="button"
                  onClick={() => setMenuFor(menuFor === taxDeadlineKey(item) ? null : taxDeadlineKey(item))}
                  aria-label={t('menu')}
                  aria-expanded={menuFor === taxDeadlineKey(item)}
                  className="rounded p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
                >
                  <MoreHorizontal className="h-4 w-4" />
                </button>
                {menuFor === taxDeadlineKey(item) && (
                  <span role="menu" className="absolute right-0 top-full z-20 mt-1 block w-64 rounded-lg border border-border bg-card p-1 shadow-lg">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => toggleMuted(item.kind, true)}
                      className="flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-secondary"
                    >
                      <BellOff className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                      <span>
                        <span className="block font-semibold">{t(STANDING_ORDER_KINDS.includes(item.kind) ? 'muteStandingOrder' : 'muteKind')}</span>
                        <span className="block text-xs text-muted-foreground">{t('muteHint')}</span>
                      </span>
                    </button>
                  </span>
                )}
              </span>
            )}
          </li>
        ))}
      </ul>
      {showHidden && (
        <div className="mt-2 rounded-lg bg-secondary/50 p-3 text-sm">
          {split.done.length > 0 && (
            <>
              <h3 className="text-xs font-semibold text-muted-foreground">{t('doneTitle')}</h3>
              <ul className="mt-1">
                {split.done.map((item) => (
                  <li key={taxDeadlineKey(item)} className="flex items-center gap-3 py-1">
                    {canMark && (
                      <input
                        type="checkbox"
                        checked
                        onChange={() => toggleDone(item)}
                        aria-label={t('markOpen', { kind: t(`kinds.${item.kind}`), date: fmt.format(item.date) })}
                        title={t('markOpenTitle')}
                        className="h-4 w-4 shrink-0 cursor-pointer accent-primary"
                      />
                    )}
                    <span className="w-24 shrink-0 tabular-nums text-muted-foreground line-through">{fmt.format(item.date)}</span>
                    <span className="min-w-0 flex-1 truncate text-muted-foreground line-through">{t(`kinds.${item.kind}`)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {mutedKinds.length > 0 && (
            <>
              <h3 className={cn('text-xs font-semibold text-muted-foreground', split.done.length > 0 && 'mt-3')}>{t('mutedTitle')}</h3>
              <ul className="mt-1">
                {mutedKinds.map((kind) => (
                  <li key={kind} className="flex items-center gap-3 py-1">
                    <BellOff className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1 truncate">{t(`kinds.${kind}`)}</span>
                    {canMark && (
                      <button type="button" onClick={() => toggleMuted(kind, false)} className="shrink-0 text-xs font-semibold text-primary hover:underline">
                        {t('unmute')}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
          <Link href="/settings/notifications#tax-deadlines" className="mt-2 inline-block text-xs font-semibold text-primary hover:underline">
            {t('manageInSettings')}
          </Link>
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="text-xs text-muted-foreground">
          {official ? (
            <>
              {t('sourceOfficial')}{' '}
              <a href="https://financnisprava.gov.cz/cs/danovy-kalendar" target="_blank" rel="noreferrer" className="font-semibold text-primary hover:underline">
                financnisprava.gov.cz
              </a>
            </>
          ) : (
            t('sourceLocal')
          )}
        </p>
        {(hiddenCount > 0 || mutedKinds.length > 0) && (
          <button type="button" onClick={() => setShowHidden(!showHidden)} aria-expanded={showHidden} className="text-xs font-semibold text-primary hover:underline">
            {showHidden ? t('hideHidden') : t('hiddenLink', { count: hiddenCount })}
          </button>
        )}
      </div>
    </section>
  );
}

interface FxRow {
  code: string;
  rate: number | null;
  weekAgo: number | null;
}

/** This week, unbilled work and the running timer; hidden until there's something to show. */
function TimeCard({ time }: { time: TimeSummary }) {
  const t = useTranslations('time.dashboard');
  const locale = useLocale();
  // Clock starts after mount so the server and client render the same text.
  const [now, setNow] = useState<number | null>(null);
  const running = time.running;
  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [running]);
  if (!running && time.weekMinutes === 0 && time.unbilledMinutes === 0) return null;
  const unbilled = time.unbilled.filter((u) => u.amount > 0);
  return (
    <section className="mt-6 rounded-xl border border-border bg-card p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-bold">
          <Timer className="h-4 w-4 text-primary" />
          {t('title')}
        </h2>
        <Link href="/time" className="text-sm font-semibold text-primary hover:underline">
          {t('open')}
        </Link>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
        <div className="rounded-lg bg-secondary/60 px-3 py-2">
          <div className="text-xs font-semibold text-muted-foreground">{t('week')}</div>
          <div className="font-mono text-lg font-bold tabular-nums">{formatMinutes(time.weekMinutes)} h</div>
        </div>
        <Link href="/time?period=all&state=unbilled" className="rounded-lg bg-secondary/60 px-3 py-2 hover:bg-secondary">
          <div className="text-xs font-semibold text-muted-foreground">{t('unbilled')}</div>
          <div className="text-lg font-bold tabular-nums text-warning">
            {unbilled.length ? unbilled.map((u) => formatMoney(u.amount, u.currency, locale)).join(' · ') : `${formatMinutes(time.unbilledMinutes)} h`}
          </div>
        </Link>
        {running && (
          <Link href="/time" className="col-span-2 rounded-lg bg-primary/10 px-3 py-2 hover:bg-primary/15 sm:col-span-1">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-primary">
              <span className="h-2 w-2 rounded-full bg-destructive motion-safe:animate-pulse" />
              {t('running')}
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="min-w-0 truncate text-sm font-semibold">{running.description || running.projectName || '–'}</span>
              <span className="shrink-0 font-mono text-lg font-bold tabular-nums">{now == null ? '–:––:––' : formatElapsed((now - new Date(running.startedAt).getTime()) / 1000)}</span>
            </div>
          </Link>
        )}
      </div>
    </section>
  );
}

/** Local calendar day as YYYY-MM-DD. */
function isoToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** ČNB rates (CZK per unit) for a chosen day, the change against a week before and a small CZK converter. */
function FxRates({ currencies }: { currencies: string[] }) {
  const t = useTranslations('dashboard.fxRates');
  const locale = useLocale();
  const key = currencies.join(',');
  // Empty = today; set after mount so the server and client render the same.
  const [day, setDay] = useState('');
  const [today, setToday] = useState('');
  const [data, setData] = useState<{ rows: FxRow[]; publishedDate: string | null } | null | undefined>(undefined);
  const [amount, setAmount] = useState('100');
  const [from, setFrom] = useState('');
  useEffect(() => setToday(isoToday()), []);
  useEffect(() => {
    if (!key) return;
    let alive = true;
    const query = new URLSearchParams({ currencies: key });
    if (day) query.set('date', day);
    fetch(`/api/dashboard/fx-rates?${query}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json: { rates?: FxRow[]; publishedDate?: string | null } | null) =>
        alive && setData(json?.rates ? { rows: json.rates.filter((r) => r.rate != null), publishedDate: json.publishedDate ?? null } : null)
      )
      .catch(() => alive && setData(null));
    return () => {
      alive = false;
    };
  }, [key, day]);
  // Hide the widget only when today's rates can't be loaded at all; a bad past day shows a message instead.
  if (!key || (!day && (data === null || (data && data.rows.length === 0)))) return null;
  const num = new Intl.NumberFormat(locale, { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  const pct = new Intl.NumberFormat(locale, { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: 'exceptZero' });
  const rows = data?.rows ?? [];
  const requested = day || today;
  const published = data?.publishedDate ?? null;
  const fromRow = rows.find((r) => r.code === from) ?? rows[0];
  const parsedAmount = Number(amount.replace(/\s/g, '').replace(',', '.'));
  const converted = fromRow?.rate != null && amount.trim() !== '' && Number.isFinite(parsedAmount) ? parsedAmount * fromRow.rate : null;
  const control = 'h-9 rounded-lg border border-border bg-background px-2 text-sm';
  return (
    <section className="mt-6 rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <InfoHint hint={t('hint')}>
          <h2 className="flex items-center gap-2 font-bold">
            <Landmark className="h-4 w-4 text-primary" />
            {t('title')}
          </h2>
        </InfoHint>
        <label className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">{t('date')}</span>
          <input
            type="date"
            className={control}
            value={requested}
            min="1991-01-01"
            max={today || undefined}
            onChange={(e) => setDay(e.target.value && e.target.value < today ? e.target.value : '')}
          />
        </label>
      </div>
      {data === null || (data && rows.length === 0) ? (
        <p className="mt-3 text-sm text-muted-foreground">{t('unavailable')}</p>
      ) : (
        <>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(data ? rows : currencies.map((code) => ({ code, rate: null, weekAgo: null }))).map((row) => {
              const change = row.rate != null && row.weekAgo ? row.rate / row.weekAgo - 1 : null;
              return (
                <div key={row.code} className="rounded-lg bg-secondary/60 px-3 py-2">
                  <div className="text-xs font-semibold text-muted-foreground">1 {row.code}</div>
                  <div className="text-lg font-bold tabular-nums">{row.rate != null ? `${num.format(row.rate)} Kč` : '…'}</div>
                  {change != null && (
                    <div className={cn('text-xs font-semibold tabular-nums', change > 0 ? 'text-destructive' : change < 0 ? 'text-success' : 'text-muted-foreground')} title={t('weekChange')}>
                      {pct.format(change)} {t('weekShort')}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {fromRow && (
            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
              <span className="font-semibold">{t('converter')}</span>
              <input
                type="text"
                inputMode="decimal"
                aria-label={t('amount')}
                className={cn(control, 'w-28 tabular-nums')}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
              <select aria-label={t('currency')} className={control} value={fromRow.code} onChange={(e) => setFrom(e.target.value)}>
                {rows.map((r) => (
                  <option key={r.code} value={r.code}>
                    {r.code}
                  </option>
                ))}
              </select>
              <span className="text-muted-foreground">=</span>
              <span className="font-bold tabular-nums"><span className="amount">{converted != null ? formatMoney(converted, 'CZK', locale) : '–'}</span></span>
            </div>
          )}
        </>
      )}
      {/* The publish date sits with the source: it matters only when it differs from the day picked. */}
      <p className="mt-3 text-xs text-muted-foreground">
        {published && (
          <>
            {t('publishedOn', { date: formatDate(published, locale) ?? published })}
            {requested && published !== requested && <> ({t('fallbackNote')})</>}
            {' · '}
          </>
        )}
        <a href="https://www.cnb.cz/cs/financni-trhy/devizovy-trh/kurzy-devizoveho-trhu/" target="_blank" rel="noreferrer" className="font-semibold text-primary hover:underline">
          cnb.cz
        </a>
      </p>
    </section>
  );
}
