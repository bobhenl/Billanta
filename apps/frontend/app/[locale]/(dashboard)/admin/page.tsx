import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { Banner } from '@/components/banner';
import { intlLocale } from '@/i18n/locales';
import { Link, redirect } from '@/i18n/navigation';
import { ApiError, apiFetch, NotSignedInError } from '@/lib/api-client';
import { NOINDEX } from '@/lib/seo';
import { buttonClass, inputClass } from '@/lib/ui-classes';
import { cn } from '@/lib/utils';
import { CustomerRows, type CustomerRowView, type CustomerStatus } from './customer-rows';
import { InsightsStepUp } from './insights-step-up';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('adminInsights');
  return { title: t('title'), robots: NOINDEX };
}

/** The backend's DTOs (src/platform-insights/platform-insights.ts); nothing else reaches this page. */
interface Overview {
  generatedAt: string;
  weeks: number;
  users: number;
  companies: number;
  demoCompanies: number;
  paying: { plan: string; currency: string; source: 'card' | 'prepaid'; companies: number }[];
  trials: number;
  pastDue: number;
  mrr: { currency: string; amountMinor: number }[];
  mrrByPlan: { plan: string; currency: string; amountMinor: number }[];
  signupsByWeek: { week: string; users: number; companies: number }[];
  invoicesByMonth: { month: string; count: number }[];
  countries: { country: string; companies: number }[];
  revenueByMonth: { month: string; currency: string; source: 'card' | 'transfer'; payments: number; amountMinor: number }[];
}

interface Customer {
  companyName: string;
  country: string | null;
  plan: string;
  status: CustomerStatus;
  createdAt: string;
  trialEndsAt: string | null;
  lastLoginAt: string | null;
  lastActivityAt: string | null;
  dormant: boolean;
  userCount: number;
  invoiceCount: number;
  ownerEmail: string | null;
  ownerEmailVerified: boolean;
  ownerSignupSource: string | null;
  ownerLastLoginAt: string | null;
  ownerLastActivityAt: string | null;
}

/** The same lists as the backend's CUSTOMER_SORTS / CUSTOMER_FILTERS / DEFAULT_DIR; the backend checks them again. */
const SORTS = ['created', 'name', 'plan', 'trialEnds', 'lastLogin', 'lastActivity', 'users', 'invoices'] as const;
type Sort = (typeof SORTS)[number];
type Dir = 'asc' | 'desc';
const DEFAULT_DIR: Record<Sort, Dir> = {
  created: 'desc',
  name: 'asc',
  plan: 'desc',
  trialEnds: 'asc',
  lastLogin: 'desc',
  lastActivity: 'desc',
  users: 'desc',
  invoices: 'desc'
};
const FILTERS = ['paying', 'past_due', 'trial', 'free', 'dormant', 'trial_ending', 'new30', 'active7', 'inactive30', 'no_invoices', 'unverified'] as const;
type Filter = (typeof FILTERS)[number];
/** Cards that ask for a look rather than report good news. */
const ATTENTION: ReadonlySet<Filter> = new Set(['past_due', 'dormant', 'trial_ending', 'inactive30', 'unverified']);
const WEEKS = [12, 26, 52] as const;

interface CustomersPage {
  page: number;
  pageSize: number;
  pages: number;
  total: number;
  grandTotal: number;
  truncated: boolean;
  query: { sort: Sort; dir: Dir; q: string; filter: Filter | null; plan: string | null; country: string | null };
  counts: Record<Filter, number>;
  sources: { source: string | null; companies: number }[];
  customers: Customer[];
}

const PLANS = ['free', 'start', 'plus', 'business'] as const;
const PLAN_SET = new Set<string>(PLANS);

type Loaded = { kind: 'ok'; overview: Overview; customers: CustomersPage } | { kind: 'stepUp' } | { kind: 'rateLimited' } | { kind: 'error' };

type Params = { page?: string; sort?: string; dir?: string; q?: string; filter?: string; plan?: string; country?: string; weeks?: string };
const PARAM_KEYS = ['page', 'sort', 'dir', 'q', 'filter', 'plan', 'country', 'weeks'] as const;

/** Staff pages linked from here, each with its own guard. Counts only for the two review queues. */
const TOOLS = [
  { href: '/admin/feedback', title: 'adminFeedback.title', queue: '/api/v1/admin/feedback?review=pending' },
  { href: '/admin/accountants', title: 'adminAccountants.title', queue: '/api/v1/admin/accountants?status=pending' },
  { href: '/admin/classroom', title: 'adminClassroom.title' },
  { href: '/admin/blog', title: 'adminBlog.title' },
  { href: '/admin/changelog', title: 'adminChangelog.title' },
  { href: '/admin/newsletter', title: 'adminNewsletter.title' },
  { href: '/admin/promo-codes', title: 'adminPromoCodes.title' },
  { href: '/admin/site-banner', title: 'adminSiteBanner.title' },
  { href: '/admin/oauth-clients', title: 'adminOAuthClients.title' },
  { href: '/admin/posters', title: 'adminPosters.title' }
] as const;

/**
 * Billanta's owner: totals and the customer list, read-only. The backend
 * decides everything (staff guard as a 404, a fresh step-up, a rate limit,
 * the whitelists for sort, search and filters); this page only renders what
 * it gets. All state lives in the URL, so every view can be linked and the
 * page works without JavaScript except for opening a row. Not linked from
 * any menu, noindex, and /admin is in the robots.txt PRIVATE list.
 */
export default async function AdminInsightsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const locale = await getLocale();
  const t = await getTranslations('adminInsights');
  const tAll = await getTranslations();
  const raw = await searchParams;
  const pass = new URLSearchParams();
  for (const k of PARAM_KEYS) {
    const v = raw[k];
    if (typeof v === 'string' && v && k !== 'weeks') pass.set(k, v.slice(0, 120));
  }
  const weeks = WEEKS.find((w) => String(w) === raw.weeks) ?? WEEKS[0];

  let loaded: Loaded;
  try {
    const [overview, customers] = await Promise.all([
      apiFetch<Overview>(`/api/v1/admin/insights/overview?weeks=${weeks}`),
      apiFetch<CustomersPage>(`/api/v1/admin/insights/customers?${pass.toString()}`)
    ]);
    loaded = { kind: 'ok', overview, customers };
  } catch (error) {
    if (error instanceof NotSignedInError) redirect({ href: '/login', locale });
    if (error instanceof ApiError && error.status === 403 && error.body.includes('step_up_required')) loaded = { kind: 'stepUp' };
    else if (error instanceof ApiError && (error.status === 401 || error.status === 403 || error.status === 404)) notFound();
    else if (error instanceof ApiError && error.status === 429) loaded = { kind: 'rateLimited' };
    else loaded = { kind: 'error' };
  }

  // Queue depths for the tool links, as VoxelRank's admin shows them: a queue nobody sees the depth of is one nobody opens.
  const queueCounts = new Map<string, number>();
  if (loaded.kind === 'ok') {
    await Promise.all(
      TOOLS.map(async (tool) => {
        if (!('queue' in tool)) return;
        try {
          const list = await apiFetch<unknown[]>(tool.queue);
          if (Array.isArray(list)) queueCounts.set(tool.href, list.length);
        } catch {
          // A count is a nicety; the link works without it.
        }
      })
    );
  }

  const tag = intlLocale(locale);
  const int = new Intl.NumberFormat(tag);
  const pct = new Intl.NumberFormat(tag, { style: 'percent', maximumFractionDigits: 1 });
  const day = new Intl.DateTimeFormat(tag, { dateStyle: 'medium', timeZone: 'Europe/Prague' });
  const dayTime = new Intl.DateTimeFormat(tag, { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Prague' });
  const date = (iso: string | null, withTime = false) => (iso ? (withTime ? dayTime : day).format(new Date(iso)) : t('never'));
  const money = (currency: string, minor: number) => {
    try {
      return new Intl.NumberFormat(tag, { style: 'currency', currency, maximumFractionDigits: 0 }).format(minor / 100);
    } catch {
      return `${int.format(Math.round(minor / 100))} ${currency}`;
    }
  };
  const planName = (plan: string) => (PLAN_SET.has(plan) ? t(`plans.${plan as 'free'}`) : plan);

  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="text-2xl font-extrabold tracking-tight">{t('title')}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{t('description')}</p>

      {loaded.kind === 'stepUp' && <InsightsStepUp />}
      {loaded.kind === 'rateLimited' && <Banner tone="warn" title={t('rateLimited')} className="mt-6" />}
      {loaded.kind === 'error' && <Banner tone="err" title={t('loadError')} className="mt-6" />}
      {loaded.kind === 'ok' && (
        <>
          <nav className="mt-4 flex flex-wrap gap-2" aria-label={t('nav.title')}>
            {TOOLS.map((tool) => {
              const n = queueCounts.get(tool.href) ?? 0;
              return (
                <Link
                  key={tool.href}
                  href={tool.href}
                  className={cn(
                    'rounded-full border px-3 py-1 text-xs font-semibold',
                    n > 0 ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:text-foreground'
                  )}
                >
                  {tAll(tool.title)}
                  {n > 0 && <span className="ml-1 tabular-nums">({t('nav.pending', { n })})</span>}
                </Link>
              );
            })}
          </nav>
          <Insights
            overview={loaded.overview}
            customers={loaded.customers}
            weeks={weeks}
            t={t}
            fmt={{ int: (n) => int.format(n), pct: (n) => pct.format(n), date, money, planName }}
          />
        </>
      )}
    </div>
  );
}

type T = Awaited<ReturnType<typeof getTranslations<'adminInsights'>>>;
interface Fmt {
  int: (n: number) => string;
  pct: (n: number) => string;
  date: (iso: string | null, withTime?: boolean) => string;
  money: (currency: string, minor: number) => string;
  planName: (plan: string) => string;
}

function Stat({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-extrabold tabular-nums">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function Section({ id, title, note, children }: { id?: string; title: string; note?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="mt-8 scroll-mt-20">
      <h2 className="text-lg font-bold">{title}</h2>
      {note && <p className="mt-0.5 text-xs text-muted-foreground">{note}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

/** A horizontal bar per row, scaled to the largest value; plain CSS, no chart library. */
function Bars({ rows }: { rows: { label: string; value: number; detail?: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-1.5">
      {rows.map((r) => (
        <li key={r.label} className="grid grid-cols-[5.5rem_1fr_auto] items-center gap-2 text-sm">
          <span className="truncate text-muted-foreground tabular-nums">{r.label}</span>
          <span className="h-2.5 overflow-hidden rounded-full bg-secondary">
            <span className="block h-full rounded-full bg-primary" style={{ width: `${(r.value / max) * 100}%` }} />
          </span>
          <span className="min-w-[3rem] text-right tabular-nums">{r.detail ?? r.value}</span>
        </li>
      ))}
    </ul>
  );
}

const chip = (active: boolean) =>
  cn('rounded-full border px-3 py-1 text-sm', active ? 'border-primary bg-primary/10 text-primary' : 'border-border hover:border-primary/50');

const DAY_MS = 86_400_000;

function Insights({ overview: o, customers, weeks, t, fmt }: { overview: Overview; customers: CustomersPage; weeks: number; t: T; fmt: Fmt }) {
  const payingTotal = o.paying.reduce((sum, g) => sum + g.companies, 0);
  const { page, pageSize, pages, total, grandTotal, query, counts, customers: list } = customers;
  const firstRow = (page - 1) * pageSize + 1;
  const filtered = !!(query.q || query.filter || query.plan || query.country);

  /** A link to this page with the current state, some of it changed; a change of filter or sort starts at page 1. */
  const href = (over: Partial<Record<(typeof PARAM_KEYS)[number], string | number | null>>, hash = '#customers') => {
    const state: Record<string, string | number | null> = {
      sort: query.sort === 'created' && query.dir === 'desc' ? null : query.sort,
      dir: query.dir === DEFAULT_DIR[query.sort] ? null : query.dir,
      q: query.q || null,
      filter: query.filter,
      plan: query.plan,
      country: query.country,
      weeks: weeks === WEEKS[0] ? null : weeks,
      page: null,
      ...over
    };
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(state)) if (v !== null && v !== '') p.set(k, String(v));
    const s = p.toString();
    return `/admin${s ? `?${s}` : ''}${hash}`;
  };

  const sortHref = (key: Sort) => {
    const dir: Dir = query.sort === key ? (query.dir === 'asc' ? 'desc' : 'asc') : DEFAULT_DIR[key];
    return href({ sort: key, dir });
  };
  const Th = ({ k, label, right }: { k: Sort; label: string; right?: boolean }) => {
    const active = query.sort === k;
    return (
      <th className={cn('px-3 py-2', right && 'text-right')} aria-sort={active ? (query.dir === 'asc' ? 'ascending' : 'descending') : undefined}>
        <Link href={sortHref(k)} scroll={false} className={cn('inline-flex items-center gap-1 hover:text-foreground', active && 'text-foreground')}>
          {label}
          <span aria-hidden className="text-[0.65rem]">{active ? (query.dir === 'asc' ? '▲' : '▼') : '↕'}</span>
        </Link>
      </th>
    );
  };

  const now = Date.now();
  const rows: CustomerRowView[] = list.map((c, i) => {
    const trialLeft = c.status === 'trial' && c.trialEndsAt ? Math.max(0, Math.ceil((new Date(c.trialEndsAt).getTime() - now) / DAY_MS)) : null;
    return {
      n: firstRow + i,
      companyName: c.companyName,
      country: c.country ?? '?',
      planName: fmt.planName(c.plan),
      status: c.status,
      dormant: c.dormant,
      created: fmt.date(c.createdAt),
      trialEnds: c.trialEndsAt ? fmt.date(c.trialEndsAt) : '–',
      lastLogin: fmt.date(c.lastLoginAt, true),
      lastActivity: fmt.date(c.lastActivityAt, true),
      users: fmt.int(c.userCount),
      invoices: fmt.int(c.invoiceCount),
      ownerEmail: c.ownerEmail ?? '–',
      ownerVerified: c.ownerEmailVerified,
      source: c.ownerSignupSource ?? '–',
      ownerLastLogin: fmt.date(c.ownerLastLoginAt, true),
      ownerLastActivity: fmt.date(c.ownerLastActivityAt, true),
      ageDays: Math.max(0, Math.floor((now - new Date(c.createdAt).getTime()) / DAY_MS)),
      trialLeftDays: trialLeft,
      invoicesPerUser: c.userCount > 0 ? (c.invoiceCount / c.userCount).toFixed(1) : '–'
    };
  });

  // Received payments: one row per month and currency, card and transfer side by side.
  const revenueRows = new Map<string, { month: string; currency: string; card?: Overview['revenueByMonth'][number]; transfer?: Overview['revenueByMonth'][number] }>();
  for (const r of o.revenueByMonth) {
    const key = `${r.month}|${r.currency}`;
    const row = revenueRows.get(key) ?? { month: r.month, currency: r.currency };
    row[r.source] = r;
    revenueRows.set(key, row);
  }
  const revenueCell = (r?: Overview['revenueByMonth'][number]) =>
    r ? (
      <>
        {fmt.money(r.currency, r.amountMinor)} <span className="text-xs text-muted-foreground">({fmt.int(r.payments)})</span>
      </>
    ) : (
      '–'
    );

  return (
    <>
      <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-7">
        <Stat label={t('stats.users')} value={fmt.int(o.users)} />
        <Stat label={t('stats.companies')} value={fmt.int(o.companies)} hint={t('stats.demoCompanies', { n: o.demoCompanies })} />
        <Stat label={t('stats.paying')} value={fmt.int(payingTotal)} />
        <Stat
          label={t('stats.conversion')}
          value={o.companies > 0 ? fmt.pct(payingTotal / o.companies) : '–'}
          hint={t('stats.conversionHint', { paying: payingTotal, companies: o.companies })}
        />
        <Stat label={t('stats.trials')} value={fmt.int(o.trials)} />
        <Stat label={t('stats.pastDue')} value={fmt.int(o.pastDue)} />
        <Stat
          label={t('stats.mrr')}
          value={o.mrr.length === 0 ? '0' : o.mrr.map((m) => <span key={m.currency} className="block text-lg">{fmt.money(m.currency, m.amountMinor)}</span>)}
          hint={t('stats.mrrNote')}
        />
      </div>

      <Section title={t('cards.title')} note={t('cards.note')}>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {FILTERS.map((f) => {
            const active = query.filter === f;
            const warn = ATTENTION.has(f) && counts[f] > 0;
            return (
              <Link
                key={f}
                href={href({ filter: active ? null : f })}
                aria-current={active ? 'true' : undefined}
                className={cn(
                  'rounded-xl border bg-card p-3 transition-colors hover:border-primary/60',
                  active ? 'border-primary ring-1 ring-primary' : 'border-border'
                )}
              >
                <span className="block text-xs font-semibold text-muted-foreground">{t(`cards.${f}`)}</span>
                <span className={cn('mt-0.5 block text-xl font-extrabold tabular-nums', warn && 'text-warning')}>{fmt.int(counts[f])}</span>
              </Link>
            );
          })}
        </div>
      </Section>

      <div className="grid gap-x-8 md:grid-cols-2">
        <Section title={t('paying.title')}>
          {o.paying.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('paying.empty')}</p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full text-sm">
                <thead className="bg-secondary/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2">{t('paying.plan')}</th>
                    <th className="px-3 py-2">{t('paying.currency')}</th>
                    <th className="px-3 py-2">{t('paying.source')}</th>
                    <th className="px-3 py-2 text-right">{t('paying.companies')}</th>
                  </tr>
                </thead>
                <tbody>
                  {o.paying.map((g) => (
                    <tr key={`${g.plan}-${g.currency}-${g.source}`} className="border-t border-border">
                      <td className="px-3 py-2 font-semibold">
                        <Link href={href({ plan: g.plan, filter: 'paying' })} className="hover:underline">
                          {fmt.planName(g.plan)}
                        </Link>
                      </td>
                      <td className="px-3 py-2">{g.currency}</td>
                      <td className="px-3 py-2">{t(`paying.${g.source}`)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{fmt.int(g.companies)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Section>
        <Section title={t('mrrByPlan.title')} note={t('mrrByPlan.note')}>
          {o.mrrByPlan.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('mrrByPlan.empty')}</p>
          ) : (
            // Bars compare within one currency only; amounts in different currencies are not converted.
            <div className="space-y-4">
              {[...new Set(o.mrrByPlan.map((m) => m.currency))].map((currency) => (
                <Bars
                  key={currency}
                  rows={o.mrrByPlan
                    .filter((m) => m.currency === currency)
                    .map((m) => ({ label: `${fmt.planName(m.plan)} ${currency}`, value: m.amountMinor, detail: fmt.money(currency, m.amountMinor) }))}
                />
              ))}
            </div>
          )}
        </Section>
      </div>

      <Section title={t('revenue.title')} note={t('revenue.note')}>
        {revenueRows.size === 0 ? (
          <p className="text-sm text-muted-foreground">{t('revenue.empty')}</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-sm">
              <thead className="bg-secondary/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">{t('revenue.month')}</th>
                  <th className="px-3 py-2">{t('revenue.currency')}</th>
                  <th className="px-3 py-2 text-right">{t('revenue.card')}</th>
                  <th className="px-3 py-2 text-right">{t('revenue.transfer')}</th>
                </tr>
              </thead>
              <tbody>
                {[...revenueRows.values()].map((r) => (
                  <tr key={`${r.month}-${r.currency}`} className="border-t border-border">
                    <td className="px-3 py-2 tabular-nums">{r.month}</td>
                    <td className="px-3 py-2">{r.currency}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{revenueCell(r.card)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{revenueCell(r.transfer)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <div className="grid gap-x-8 md:grid-cols-2">
        <Section title={t('signups.title')} note={t('signups.note', { weeks: o.weeks })}>
          <nav className="mb-3 flex flex-wrap items-center gap-2 text-xs" aria-label={t('signups.range')}>
            {WEEKS.map((w) => (
              <Link key={w} href={href({ weeks: w === WEEKS[0] ? null : w, page: page > 1 ? page : null }, '')} scroll={false} className={chip(w === o.weeks)}>
                {t('signups.weeks', { n: w })}
              </Link>
            ))}
          </nav>
          <Bars
            rows={o.signupsByWeek.map((w) => ({
              label: fmt.date(w.week),
              value: w.companies,
              detail: t('signups.row', { users: w.users, companies: w.companies })
            }))}
          />
        </Section>
        <Section title={t('invoices.title')} note={t('invoices.note')}>
          <Bars rows={o.invoicesByMonth.map((m) => ({ label: m.month, value: m.count, detail: fmt.int(m.count) }))} />
        </Section>
      </div>

      <div className="grid gap-x-8 md:grid-cols-2">
        <Section title={t('countries.title')} note={t('countries.note')}>
          {o.countries.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('countries.empty')}</p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {o.countries.map((c) => {
                const active = query.country === c.country;
                const linkable = /^[A-Z]{2}$/.test(c.country);
                const inner = (
                  <>
                    <span className="font-semibold">{c.country}</span> <span className="tabular-nums text-muted-foreground">{fmt.int(c.companies)}</span>
                  </>
                );
                return (
                  <li key={c.country}>
                    {linkable ? (
                      <Link href={href({ country: active ? null : c.country })} className={chip(active)}>
                        {inner}
                      </Link>
                    ) : (
                      <span className={chip(false)}>{inner}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Section>
        <Section title={t('sources.title')} note={t('sources.note')}>
          <ul className="flex flex-wrap gap-2">
            {customers.sources.map((s) => (
              <li key={s.source ?? ''}>
                {s.source ? (
                  <Link href={href({ q: query.q === s.source ? null : s.source })} className={chip(query.q === s.source)}>
                    <span className="font-semibold">{s.source}</span> <span className="tabular-nums text-muted-foreground">{fmt.int(s.companies)}</span>
                  </Link>
                ) : (
                  <span className={chip(false)}>
                    <span className="font-semibold">{t('sources.unknown')}</span> <span className="tabular-nums text-muted-foreground">{fmt.int(s.companies)}</span>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </Section>
      </div>

      <Section id="customers" title={t('customers.title')} note={t('customers.note')}>
        {/* A plain GET form: the search goes through the same whitelisted query as the sort links, not a filter over this page's rows. */}
        <form method="get" action="#customers" className="flex flex-wrap items-center gap-2" role="search">
          {query.sort !== 'created' && <input type="hidden" name="sort" value={query.sort} />}
          {query.dir !== DEFAULT_DIR[query.sort] && <input type="hidden" name="dir" value={query.dir} />}
          {query.filter && <input type="hidden" name="filter" value={query.filter} />}
          {query.country && <input type="hidden" name="country" value={query.country} />}
          {weeks !== WEEKS[0] && <input type="hidden" name="weeks" value={weeks} />}
          <input
            type="search"
            name="q"
            defaultValue={query.q}
            maxLength={100}
            placeholder={t('customers.searchPlaceholder')}
            aria-label={t('customers.searchLabel')}
            className={cn(inputClass, 'min-w-0 flex-1 sm:max-w-sm')}
          />
          <select name="plan" defaultValue={query.plan ?? ''} aria-label={t('customers.planLabel')} className={cn(inputClass, 'w-auto')}>
            <option value="">{t('customers.allPlans')}</option>
            {PLANS.map((p) => (
              <option key={p} value={p}>
                {fmt.planName(p)}
              </option>
            ))}
          </select>
          <button type="submit" className={buttonClass.secondary}>
            {t('customers.search')}
          </button>
          {filtered && (
            <Link href={href({ q: null, filter: null, plan: null, country: null })} className="text-sm font-semibold text-primary hover:underline">
              {t('customers.clear')}
            </Link>
          )}
        </form>

        <p className="mt-3 text-xs text-muted-foreground">
          {total > 0 ? t('customers.showing', { from: firstRow, to: firstRow + list.length - 1, total }) : null}
          {filtered && <> · {t('customers.filteredOf', { n: grandTotal })}</>}
          {query.filter && <> · {t(`cards.${query.filter}`)}</>}
          {query.plan && <> · {fmt.planName(query.plan)}</>}
          {query.country && <> · {query.country}</>}
          {query.q && <> · „{query.q}“</>}
        </p>
        {customers.truncated && <Banner tone="warn" title={t('customers.truncated', { n: grandTotal })} className="mt-3" />}

        {list.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">{t('customers.empty')}</p>
        ) : (
          <div className="mt-3 overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[60rem] text-sm">
              <thead className="bg-secondary/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">#</th>
                  <Th k="name" label={t('customers.company')} />
                  <Th k="plan" label={t('customers.plan')} />
                  <Th k="created" label={t('customers.created')} />
                  <Th k="trialEnds" label={t('customers.trialEnds')} />
                  <Th k="lastLogin" label={t('customers.lastLogin')} />
                  <Th k="lastActivity" label={t('customers.lastActivity')} />
                  <Th k="users" label={t('customers.users')} right />
                  <Th k="invoices" label={t('customers.invoices')} right />
                  <th className="px-3 py-2">{t('customers.owner')}</th>
                </tr>
              </thead>
              <CustomerRows rows={rows} />
            </table>
          </div>
        )}
        <nav className="mt-3 flex items-center justify-between text-sm" aria-label={t('customers.pages')}>
          {page > 1 ? (
            <Link href={href({ page: page - 1 })} className="font-semibold text-primary hover:underline">
              {t('customers.prev')}
            </Link>
          ) : (
            <span />
          )}
          <span className="text-muted-foreground">{t('customers.pageOf', { page, pages })}</span>
          {page < pages ? (
            <Link href={href({ page: page + 1 })} className="font-semibold text-primary hover:underline">
              {t('customers.next')}
            </Link>
          ) : (
            <span />
          )}
        </nav>
      </Section>
      <p className="mt-6 text-xs text-muted-foreground">{t('generatedAt', { at: fmt.date(o.generatedAt, true) })}</p>
    </>
  );
}
