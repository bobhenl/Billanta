import type { Metadata } from 'next';
import { ArrowLeft, BookOpen, Lock } from 'lucide-react';
import { getLocale, getTranslations } from 'next-intl/server';
import { Banner } from '@/components/banner';
import { Link, redirect } from '@/i18n/navigation';
import {
  ACCOUNTING_VIEWS,
  accountingError,
  accountingRange,
  type AccountingStatus,
  type AccountingView,
  type AccountLedger,
  type JournalPage,
  type LedgerAccount,
  type TrialBalance
} from '@/lib/accounting';
import { apiFetch, ApiError, NoTenantError, NotSignedInError } from '@/lib/api-client';
import { formatDate } from '@/lib/invoice-ui';
import { canManage, fetchMyAccess } from '@/lib/tenant';
import { buttonClass, inputClass } from '@/lib/ui-classes';
import { cn } from '@/lib/utils';
import { AccountActiveToggle, AddAccountForm, DisableAccountingButton, EnableAccountingButton, LockForm, SyncButton } from './accounting-controls';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('accounting');
  return { title: t('title') };
}

type Search = { view?: string; from?: string; to?: string; account?: string; page?: string };

/**
 * Podvojné účetnictví (preview): the ledger the backend posts from the
 * company's documents. Hidden unless the company turned it on; owners and
 * admins turn it on where the deployment offers it.
 */
export default async function AccountingPage({ searchParams }: { searchParams: Promise<Search> }) {
  const t = await getTranslations('accounting');
  const locale = await getLocale();
  const sp = await searchParams;
  let status: AccountingStatus;
  let access: Awaited<ReturnType<typeof fetchMyAccess>> | null;
  try {
    [status, access] = await Promise.all([apiFetch<AccountingStatus>('/api/v1/accounting/status'), fetchMyAccess().catch(() => null)]);
  } catch (error) {
    if (error instanceof NotSignedInError) redirect({ href: '/login', locale });
    return (
      <Banner tone={error instanceof NoTenantError ? 'info' : 'err'} className="mt-6">
        {t(error instanceof NoTenantError ? 'noTenant' : 'loadError')}
      </Banner>
    );
  }
  const manager = !!access && canManage(access.role);

  const header = (
    <>
      <Link href="/reports" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-primary">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {t('back')}
      </Link>
      <h1 className="mt-2 flex items-start gap-2 text-2xl font-extrabold tracking-tight">
        <BookOpen className="mt-1 h-6 w-6 shrink-0 text-primary" aria-hidden="true" />
        <span>{t('title')}</span>
      </h1>
      <p className="mt-1 text-sm text-muted-foreground">{t('intro')}</p>
    </>
  );

  if (!status.enabled) {
    return (
      <div className="mx-auto max-w-3xl">
        {header}
        <div className="mt-6 rounded-xl border border-border bg-card p-6">
          {status.available ? (
            <>
              <h2 className="text-lg font-bold">{t('enable.title')}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{t('enable.body')}</p>
              <div className="mt-4">{manager ? <EnableAccountingButton /> : <p className="text-sm text-muted-foreground">{t('enable.managersOnly')}</p>}</div>
            </>
          ) : (
            <>
              <h2 className="text-lg font-bold">{t('unavailable.title')}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{t('unavailable.body')}</p>
            </>
          )}
        </div>
      </div>
    );
  }

  const view: AccountingView = (ACCOUNTING_VIEWS as readonly string[]).includes(sp.view ?? '') ? (sp.view as AccountingView) : 'journal';
  const { from, to } = accountingRange(sp.from, sp.to);
  const tab = (v: AccountingView) => `/reports/accounting?${new URLSearchParams({ view: v, from, to }).toString()}`;

  return (
    <div className="mx-auto max-w-6xl">
      {header}

      <div className="mt-5 grid gap-4 md:grid-cols-2">
        <section className="rounded-xl border border-border bg-card p-4">
          <SyncButton />
          <p className="mt-2 text-xs text-muted-foreground">{t('sync.hint')}</p>
        </section>
        <section className="rounded-xl border border-border bg-card p-4">
          <p className="flex items-center gap-1.5 text-sm font-semibold">
            <Lock className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            {status.lockedThrough ? t('lock.current', { date: formatDate(status.lockedThrough, locale) ?? status.lockedThrough }) : t('lock.none')}
          </p>
          {manager && (
            <div className="mt-3 space-y-3">
              <LockForm lockedThrough={status.lockedThrough} />
              <p className="text-xs text-muted-foreground">{t('lock.hint')}</p>
              <DisableAccountingButton />
            </div>
          )}
        </section>
      </div>

      <nav className="-mx-4 mt-6 flex w-[calc(100%+2rem)] gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:w-auto sm:px-0" aria-label={t('viewsLabel')}>
        {ACCOUNTING_VIEWS.map((v) => (
          <Link
            key={v}
            href={tab(v)}
            aria-current={v === view ? 'page' : undefined}
            className={cn(
              'inline-flex h-9 shrink-0 items-center whitespace-nowrap rounded-full border px-3 text-sm font-semibold transition-colors',
              v === view ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-primary hover:bg-accent'
            )}
          >
            {t(`views.${v}`)}
          </Link>
        ))}
      </nav>

      {view !== 'accounts' && (
        <form method="get" className="mt-4 flex flex-wrap items-end gap-2">
          <input type="hidden" name="view" value={view} />
          <label className="text-sm">
            <span className="mb-1 block text-muted-foreground">{t('range.from')}</span>
            <input type="date" name="from" defaultValue={from} className={cn(inputClass, 'w-auto')} />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-muted-foreground">{t('range.to')}</span>
            <input type="date" name="to" defaultValue={to} className={cn(inputClass, 'w-auto')} />
          </label>
          {view === 'ledger' && (
            <label className="text-sm">
              <span className="mb-1 block text-muted-foreground">{t('range.account')}</span>
              <input name="account" defaultValue={sp.account ?? '311'} className={cn(inputClass, 'w-32 font-mono')} pattern="[0-9]{3}(\.[0-9A-Za-z]{1,12})?" required />
            </label>
          )}
          <button type="submit" className={buttonClass.secondary}>
            {t('range.show')}
          </button>
        </form>
      )}

      <div className="mt-4">
        {view === 'journal' && <Journal from={from} to={to} page={Math.max(1, Number(sp.page) || 1)} />}
        {view === 'ledger' && <Ledger from={from} to={to} account={sp.account ?? '311'} />}
        {view === 'trial' && <Trial from={from} to={to} />}
        {view === 'accounts' && <Accounts manager={manager} />}
      </div>
    </div>
  );
}

async function load<T>(path: string): Promise<{ data: T } | { error: string }> {
  try {
    return { data: await apiFetch<T>(path) };
  } catch (error) {
    if (error instanceof ApiError) {
      try {
        const body = JSON.parse(error.body) as { message?: unknown };
        if (typeof body.message === 'string') return { error: body.message };
      } catch {
        // not JSON
      }
    }
    return { error: 'generic' };
  }
}

async function Failed({ code }: { code: string }) {
  const t = await getTranslations('accounting');
  return <Banner tone="err">{t(`errors.${accountingError(code)}`)}</Banner>;
}

function moneyFormat(locale: string) {
  const nf = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (n: number) => nf.format(n);
}

const th = 'px-2 py-2 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground';
const num = 'px-2 py-1.5 text-right tabular-nums whitespace-nowrap';
const cell = 'px-2 py-1.5';

async function Journal({ from, to, page }: { from: string; to: string; page: number }) {
  const t = await getTranslations('accounting');
  const locale = await getLocale();
  const money = moneyFormat(locale);
  const result = await load<JournalPage>(`/api/v1/accounting/journal?${new URLSearchParams({ from, to, page: String(page) })}`);
  if ('error' in result) return <Failed code={result.error} />;
  const { entries, total, pageSize } = result.data;
  if (!entries.length) return <p className="text-sm text-muted-foreground">{t('empty')}</p>;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const pageLink = (p: number) => `/reports/accounting?${new URLSearchParams({ view: 'journal', from, to, page: String(p) })}`;
  return (
    <>
      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-sm">
          <thead className="border-b border-border">
            <tr>
              <th className={th}>{t('cols.number')}</th>
              <th className={th}>{t('cols.date')}</th>
              <th className={th}>{t('cols.text')}</th>
              <th className={th}>{t('cols.debitAccount')}</th>
              <th className={th}>{t('cols.creditAccount')}</th>
              <th className={cn(th, 'text-right')}>{t('cols.amount')}</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((e) =>
              e.lines.map((l, i) => (
                <tr key={`${e.id}:${i}`} className={cn(i === 0 && 'border-t border-border', e.reversesEntryId && 'text-destructive')}>
                  <td className={cn(cell, 'tabular-nums')}>{i === 0 ? e.number : ''}</td>
                  <td className={cn(cell, 'whitespace-nowrap')}>{i === 0 ? formatDate(e.entryDate, locale) : ''}</td>
                  <td className={cell}>
                    {i === 0 ? (
                      <>
                        {e.description}
                        {e.reversedByEntryId && <span className="ml-1 text-xs text-muted-foreground">({t('reversed')})</span>}
                      </>
                    ) : (
                      ''
                    )}
                  </td>
                  <td className={cn(cell, 'font-mono')} title={l.side === 'D' ? l.accountName : undefined}>
                    {l.side === 'D' ? l.account : ''}
                  </td>
                  <td className={cn(cell, 'font-mono')} title={l.side === 'C' ? l.accountName : undefined}>
                    {l.side === 'C' ? l.account : ''}
                  </td>
                  <td className={num}>
                    {money(l.amount)}
                    {l.currency && l.foreignAmount != null && (
                      <span className="block text-xs text-muted-foreground">
                        {money(l.foreignAmount)} {l.currency}
                      </span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div className="mt-3 flex items-center justify-center gap-3 text-sm">
          {page > 1 && (
            <Link href={pageLink(page - 1)} className={buttonClass.secondary}>
              {t('prev')}
            </Link>
          )}
          <span className="tabular-nums">{t('pageOf', { page, pages })}</span>
          {page < pages && (
            <Link href={pageLink(page + 1)} className={buttonClass.secondary}>
              {t('next')}
            </Link>
          )}
        </div>
      )}
    </>
  );
}

async function Ledger({ from, to, account }: { from: string; to: string; account: string }) {
  const t = await getTranslations('accounting');
  const locale = await getLocale();
  const money = moneyFormat(locale);
  const result = await load<AccountLedger>(`/api/v1/accounting/ledger?${new URLSearchParams({ from, to, account })}`);
  if ('error' in result) return <Failed code={result.error} />;
  const l = result.data;
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <p className="px-3 pt-3 font-semibold">
        <span className="font-mono">{l.account.code}</span> {l.account.name}
      </p>
      <table className="mt-2 w-full text-sm">
        <thead className="border-b border-border">
          <tr>
            <th className={th}>{t('cols.date')}</th>
            <th className={th}>{t('cols.number')}</th>
            <th className={th}>{t('cols.text')}</th>
            <th className={th}>{t('cols.account')}</th>
            <th className={cn(th, 'text-right')}>{t('cols.debit')}</th>
            <th className={cn(th, 'text-right')}>{t('cols.credit')}</th>
            <th className={cn(th, 'text-right')}>{t('cols.balance')}</th>
          </tr>
        </thead>
        <tbody>
          <tr className="border-b border-border font-semibold">
            <td className={cell} colSpan={6}>
              {t('opening')}
            </td>
            <td className={num}>{money(l.opening)}</td>
          </tr>
          {l.rows.map((r, i) => (
            <tr key={i} className="border-b border-border/50">
              <td className={cn(cell, 'whitespace-nowrap')}>{formatDate(r.entryDate, locale)}</td>
              <td className={cn(cell, 'tabular-nums')}>{r.number}</td>
              <td className={cell}>{r.description}</td>
              <td className={cn(cell, 'font-mono')}>{r.account}</td>
              <td className={num}>{r.debit ? money(r.debit) : ''}</td>
              <td className={num}>{r.credit ? money(r.credit) : ''}</td>
              <td className={num}>{money(r.balance)}</td>
            </tr>
          ))}
          <tr className="font-semibold">
            <td className={cell} colSpan={4}>
              {t('turnoverAndClosing')}
            </td>
            <td className={num}>{money(l.debit)}</td>
            <td className={num}>{money(l.credit)}</td>
            <td className={num}>{money(l.closing)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

async function Trial({ from, to }: { from: string; to: string }) {
  const t = await getTranslations('accounting');
  const locale = await getLocale();
  const money = moneyFormat(locale);
  const result = await load<TrialBalance>(`/api/v1/accounting/trial-balance?${new URLSearchParams({ from, to })}`);
  if ('error' in result) return <Failed code={result.error} />;
  const tb = result.data;
  if (!tb.rows.length) return <p className="text-sm text-muted-foreground">{t('empty')}</p>;
  return (
    <>
      {!tb.balanced && (
        <Banner tone="err" className="mb-3">
          {t('unbalanced')}
        </Banner>
      )}
      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-sm">
          <thead className="border-b border-border">
            <tr>
              <th className={th}>{t('cols.account')}</th>
              <th className={th}>{t('cols.name')}</th>
              <th className={cn(th, 'text-right')}>{t('cols.opening')}</th>
              <th className={cn(th, 'text-right')}>{t('cols.debit')}</th>
              <th className={cn(th, 'text-right')}>{t('cols.credit')}</th>
              <th className={cn(th, 'text-right')}>{t('cols.closing')}</th>
            </tr>
          </thead>
          <tbody>
            {tb.rows.map((r) => (
              <tr key={r.code} className={cn('border-b border-border/50', r.level === 'synthetic' ? 'font-semibold' : 'text-muted-foreground')}>
                <td className={cn(cell, 'font-mono', r.level === 'analytic' && 'pl-6')}>
                  <Link href={`/reports/accounting?${new URLSearchParams({ view: 'ledger', from, to, account: r.code })}`} className="hover:text-primary hover:underline">
                    {r.code}
                  </Link>
                </td>
                <td className={cell}>{r.name}</td>
                <td className={num}>{money(r.opening)}</td>
                <td className={num}>{money(r.debit)}</td>
                <td className={num}>{money(r.credit)}</td>
                <td className={num}>{money(r.closing)}</td>
              </tr>
            ))}
            <tr className="font-bold">
              <td className={cell} colSpan={2}>
                {t('total')}
              </td>
              <td className={num}>{money(tb.totals.opening)}</td>
              <td className={num}>{money(tb.totals.debit)}</td>
              <td className={num}>{money(tb.totals.credit)}</td>
              <td className={num}>{money(tb.totals.closing)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </>
  );
}

async function Accounts({ manager }: { manager: boolean }) {
  const t = await getTranslations('accounting');
  const result = await load<LedgerAccount[]>('/api/v1/accounting/accounts');
  if ('error' in result) return <Failed code={result.error} />;
  return (
    <>
      {manager && (
        <section className="mb-4 rounded-xl border border-border bg-card p-4">
          <h2 className="mb-1 font-semibold">{t('accounts.addTitle')}</h2>
          <p className="mb-3 text-xs text-muted-foreground">{t('accounts.addHint')}</p>
          <AddAccountForm />
        </section>
      )}
      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-sm">
          <thead className="border-b border-border">
            <tr>
              <th className={th}>{t('cols.account')}</th>
              <th className={th}>{t('cols.name')}</th>
              <th className={th}>{t('cols.kind')}</th>
              <th className={th} />
            </tr>
          </thead>
          <tbody>
            {result.data.map((a) => (
              <tr key={a.id} className={cn('border-b border-border/50', !a.code.includes('.') && 'font-semibold', !a.active && 'opacity-60')}>
                <td className={cn(cell, 'font-mono', a.code.includes('.') && 'pl-6')}>{a.code}</td>
                <td className={cell}>{a.name}</td>
                <td className={cn(cell, 'whitespace-nowrap')}>{t(`kinds.${a.kind}`)}</td>
                <td className={cn(cell, 'text-right')}>{!a.isSystem && manager && <AccountActiveToggle id={a.id} active={a.active} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
