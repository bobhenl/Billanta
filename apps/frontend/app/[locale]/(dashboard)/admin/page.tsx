import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { Banner } from '@/components/banner';
import { intlLocale } from '@/i18n/locales';
import { Link, redirect } from '@/i18n/navigation';
import { ApiError, apiFetch, NotSignedInError } from '@/lib/api-client';
import { NOINDEX } from '@/lib/seo';
import { cn } from '@/lib/utils';
import { InsightsStepUp } from './insights-step-up';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('adminInsights');
  return { title: t('title'), robots: NOINDEX };
}

/** The backend's DTOs (src/platform-insights/platform-insights.ts); nothing else reaches this page. */
interface Overview {
  generatedAt: string;
  users: number;
  companies: number;
  demoCompanies: number;
  paying: { plan: string; currency: string; source: 'card' | 'prepaid'; companies: number }[];
  trials: number;
  pastDue: number;
  mrr: { currency: string; amountMinor: number }[];
  signupsByWeek: { week: string; users: number; companies: number }[];
  invoicesByMonth: { month: string; count: number }[];
  countries: { country: string; companies: number }[];
}

type CustomerStatus = 'paying' | 'past_due' | 'trial' | 'free';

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

interface CustomersPage {
  page: number;
  pageSize: number;
  customers: Customer[];
}

const PLANS = new Set(['free', 'start', 'plus', 'business']);
const STATUS_TONE: Record<CustomerStatus, string> = {
  paying: 'bg-success/15 text-success',
  past_due: 'bg-destructive/15 text-destructive',
  trial: 'bg-primary/10 text-primary',
  free: 'bg-secondary text-muted-foreground'
};

type Loaded = { kind: 'ok'; overview: Overview; customers: CustomersPage } | { kind: 'stepUp' } | { kind: 'rateLimited' } | { kind: 'error' };

/**
 * Billanta's owner: totals and the customer list, read-only. The backend
 * decides everything (staff guard as a 404, a fresh step-up, a rate limit);
 * this page only renders what it gets. Not linked from any menu, noindex,
 * and /admin is in the robots.txt PRIVATE list.
 */
export default async function AdminInsightsPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const locale = await getLocale();
  const t = await getTranslations('adminInsights');
  const rawPage = Number((await searchParams).page);
  const page = Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1;

  let loaded: Loaded;
  try {
    const [overview, customers] = await Promise.all([
      apiFetch<Overview>('/api/v1/admin/insights/overview'),
      apiFetch<CustomersPage>(`/api/v1/admin/insights/customers?page=${page}`)
    ]);
    loaded = { kind: 'ok', overview, customers };
  } catch (error) {
    if (error instanceof NotSignedInError) redirect({ href: '/login', locale });
    if (error instanceof ApiError && error.status === 403 && error.body.includes('step_up_required')) loaded = { kind: 'stepUp' };
    else if (error instanceof ApiError && (error.status === 401 || error.status === 403 || error.status === 404)) notFound();
    else if (error instanceof ApiError && error.status === 429) loaded = { kind: 'rateLimited' };
    else loaded = { kind: 'error' };
  }

  const tag = intlLocale(locale);
  const int = new Intl.NumberFormat(tag);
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
  const planName = (plan: string) => (PLANS.has(plan) ? t(`plans.${plan as 'free'}`) : plan);

  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="text-2xl font-extrabold tracking-tight">{t('title')}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{t('description')}</p>

      {loaded.kind === 'stepUp' && <InsightsStepUp />}
      {loaded.kind === 'rateLimited' && <Banner tone="warn" title={t('rateLimited')} className="mt-6" />}
      {loaded.kind === 'error' && <Banner tone="err" title={t('loadError')} className="mt-6" />}
      {loaded.kind === 'ok' && (
        <Insights
          overview={loaded.overview}
          customers={loaded.customers}
          t={t}
          fmt={{ int: (n) => int.format(n), date, money, planName }}
        />
      )}
    </div>
  );
}

type T = Awaited<ReturnType<typeof getTranslations<'adminInsights'>>>;
interface Fmt {
  int: (n: number) => string;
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

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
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

function Insights({ overview: o, customers, t, fmt }: { overview: Overview; customers: CustomersPage; t: T; fmt: Fmt }) {
  const payingTotal = o.paying.reduce((sum, g) => sum + g.companies, 0);
  const { page, pageSize, customers: list } = customers;
  const firstRow = (page - 1) * pageSize + 1;

  return (
    <>
      <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        <Stat label={t('stats.users')} value={fmt.int(o.users)} />
        <Stat label={t('stats.companies')} value={fmt.int(o.companies)} hint={t('stats.demoCompanies', { n: o.demoCompanies })} />
        <Stat label={t('stats.paying')} value={fmt.int(payingTotal)} />
        <Stat label={t('stats.trials')} value={fmt.int(o.trials)} />
        <Stat label={t('stats.pastDue')} value={fmt.int(o.pastDue)} />
        <Stat
          label={t('stats.mrr')}
          value={o.mrr.length === 0 ? '0' : o.mrr.map((m) => <span key={m.currency} className="block text-lg">{fmt.money(m.currency, m.amountMinor)}</span>)}
          hint={t('stats.mrrNote')}
        />
      </div>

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
                    <td className="px-3 py-2 font-semibold">{fmt.planName(g.plan)}</td>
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

      <div className="grid gap-x-8 md:grid-cols-2">
        <Section title={t('signups.title')} note={t('signups.note')}>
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

      <Section title={t('countries.title')}>
        {o.countries.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('countries.empty')}</p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {o.countries.map((c) => (
              <li key={c.country} className="rounded-full border border-border px-3 py-1 text-sm">
                <span className="font-semibold">{c.country}</span> <span className="tabular-nums text-muted-foreground">{fmt.int(c.companies)}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={t('customers.title')} note={t('customers.note')}>
        {list.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('customers.empty')}</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[60rem] text-sm">
              <thead className="bg-secondary/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">#</th>
                  <th className="px-3 py-2">{t('customers.company')}</th>
                  <th className="px-3 py-2">{t('customers.plan')}</th>
                  <th className="px-3 py-2">{t('customers.created')}</th>
                  <th className="px-3 py-2">{t('customers.trialEnds')}</th>
                  <th className="px-3 py-2">{t('customers.lastLogin')}</th>
                  <th className="px-3 py-2">{t('customers.lastActivity')}</th>
                  <th className="px-3 py-2 text-right">{t('customers.users')}</th>
                  <th className="px-3 py-2 text-right">{t('customers.invoices')}</th>
                  <th className="px-3 py-2">{t('customers.owner')}</th>
                </tr>
              </thead>
              <tbody>
                {list.map((c, i) => (
                  <tr key={`${firstRow + i}`} className="border-t border-border align-top">
                    <td className="px-3 py-2 text-muted-foreground tabular-nums">{firstRow + i}</td>
                    <td className="px-3 py-2">
                      <span className="font-semibold">{c.companyName}</span>
                      <span className="block text-xs text-muted-foreground">{c.country ?? '?'}</span>
                    </td>
                    <td className="px-3 py-2">
                      <span className="font-semibold">{fmt.planName(c.plan)}</span>
                      <span className="mt-1 flex flex-wrap gap-1">
                        <span className={cn('rounded-full px-2 py-0.5 text-xs font-semibold', STATUS_TONE[c.status])}>{t(`status.${c.status}`)}</span>
                        {c.dormant && (
                          <span title={t('customers.dormantHint')} className="rounded-full bg-warning/15 px-2 py-0.5 text-xs font-semibold text-warning">
                            {t('customers.dormant')}
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2">{fmt.date(c.createdAt)}</td>
                    <td className="whitespace-nowrap px-3 py-2">{c.trialEndsAt ? fmt.date(c.trialEndsAt) : '–'}</td>
                    <td className="whitespace-nowrap px-3 py-2">{fmt.date(c.lastLoginAt, true)}</td>
                    <td className="whitespace-nowrap px-3 py-2">{fmt.date(c.lastActivityAt, true)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{fmt.int(c.userCount)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{fmt.int(c.invoiceCount)}</td>
                    <td className="px-3 py-2 text-xs">
                      <span className="font-mono text-sm">{c.ownerEmail ?? '–'}</span>
                      <span className={cn('ml-1 rounded-full px-1.5 py-0.5 font-semibold', c.ownerEmailVerified ? 'bg-success/15 text-success' : 'bg-secondary text-muted-foreground')}>
                        {c.ownerEmailVerified ? t('customers.verified') : t('customers.unverified')}
                      </span>
                      <span className="mt-1 block text-muted-foreground">
                        {t('customers.source')}: {c.ownerSignupSource ?? '–'}
                      </span>
                      <span className="block text-muted-foreground">
                        {t('customers.ownerLastLogin')}: {fmt.date(c.ownerLastLoginAt, true)}
                      </span>
                      <span className="block text-muted-foreground">
                        {t('customers.ownerLastActivity')}: {fmt.date(c.ownerLastActivityAt, true)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <nav className="mt-3 flex items-center justify-between text-sm" aria-label={t('customers.pages')}>
          {page > 1 ? (
            <Link href={`/admin?page=${page - 1}`} className="font-semibold text-primary hover:underline">
              {t('customers.prev')}
            </Link>
          ) : (
            <span />
          )}
          <span className="text-muted-foreground">{t('customers.page', { page })}</span>
          {list.length === pageSize ? (
            <Link href={`/admin?page=${page + 1}`} className="font-semibold text-primary hover:underline">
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
