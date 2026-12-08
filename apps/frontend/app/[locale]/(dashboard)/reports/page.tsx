import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { Banner } from '@/components/banner';
import { Link, redirect } from '@/i18n/navigation';
import { apiFetch, NoTenantError, NotSignedInError } from '@/lib/api-client';
import { canManage, fetchHomeCurrency, fetchMyAccess, fetchTaxModelAccess } from '@/lib/tenant';
import { PERIOD_PRESETS, presetRange, type PeriodPreset } from '@/lib/period-presets';
import { inAppCalculatorPath } from '@/lib/public-tools';
import type { AccountingStatus } from '@/lib/accounting';
import { isLegalEntityName } from '@/lib/tax-deadlines';
import { countryFeatures } from '@faktur/cz-compliance';
import { fetchTenant, taxCountryOf, type TenantSettings } from '@/lib/tenant';
import { PeriodReport } from '../dashboard/period-report';
import type { Usage } from '@/lib/usage-defaults';
import type { DashboardConfig, PeriodStats } from '../dashboard/types';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('reports');
  return { title: t('pageTitle') };
}

/**
 * Reports: the dashboard's period card at full size (all KPIs, top
 * customers), opened on `?period=` (a preset) or this year by default.
 */
export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  const t = await getTranslations('reports');
  const locale = await getLocale();
  const { period } = await searchParams;
  const preset: PeriodPreset = (PERIOD_PRESETS as readonly string[]).includes(period ?? '') ? (period as PeriodPreset) : 'thisYear';
  const { from, to } = presetRange(preset);
  let stats: PeriodStats;
  let usage: Usage | null;
  let config: DashboardConfig | null;
  let tenant: TenantSettings | null;
  let access: Awaited<ReturnType<typeof fetchMyAccess>> | null;
  // Accounting is a preview: its link shows only once the company turned it on.
  let accounting: AccountingStatus | null;
  try {
    [stats, usage, config, tenant, access, accounting] = await Promise.all([
      apiFetch<PeriodStats>(`/api/v1/dashboard/stats?from=${from}&to=${to}${preset === 'all' ? '&period=all' : ''}`),
      // Both optional: without them the report shows everything, as before.
      apiFetch<Usage>('/api/v1/dashboard/usage').catch(() => null),
      apiFetch<DashboardConfig>('/api/v1/dashboard/config').catch(() => null),
      fetchTenant().catch(() => null),
      fetchMyAccess().catch(() => null),
      apiFetch<AccountingStatus>('/api/v1/accounting/status').catch(() => null)
    ]);
  } catch (error) {
    if (error instanceof NotSignedInError) redirect({ href: '/login', locale });
    return (
      <Banner tone={error instanceof NoTenantError ? 'info' : 'err'} className="mt-6">
        {t(error instanceof NoTenantError ? 'noTenant' : 'loadError')}
      </Banner>
    );
  }

  // Only the backend knows who is linked to a partner; owners and admins skip the request.
  // The after-tax model is Czech (paušál, ČSSZ, ZP) and counts in CZK.
  const home = await fetchHomeCurrency();
  const seesNetIncome = home === 'CZK' && !!access && (canManage(access.role) || (await fetchTaxModelAccess()) !== null);
  const features = countryFeatures(tenant ? taxCountryOf(tenant) : 'CZ');
  const taxReturn = features.selfEmployedTaxTools;

  const link =
    'inline-flex h-9 shrink-0 items-center whitespace-nowrap rounded-full border border-border bg-card px-3 text-sm font-semibold text-primary transition-colors hover:bg-accent';

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h1 className="text-2xl font-extrabold tracking-tight">{t('pageTitle')}</h1>
        {/* Related pages as one swipeable row on a phone, so they never wrap under each other. */}
        <nav className="-mx-4 flex w-[calc(100%+2rem)] gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:w-auto sm:flex-wrap sm:px-0">
          {/* The paušální režim is for Czech sole traders only. */}
          {tenant && taxCountryOf(tenant) === 'CZ' && !isLegalEntityName(tenant.legalName) && (
            <Link href={inAppCalculatorPath('flat-tax')!} className={link}>
              {t('flatTaxLink')}
            </Link>
          )}
          {/* Per-partner after-tax numbers are for owners, admins and members linked to a partner. */}
          {seesNetIncome && (
            <Link href="/reports/net-income" className={link}>
              {t('netIncomeLink')}
            </Link>
          )}
          {/* Lists every payment with its customer: the same owner/admin rule as the net income. */}
          {access && canManage(access.role) && (
            <Link href="/reports/payment-audit" className={link}>
              {t('paymentAuditLink')}
            </Link>
          )}
          {accounting?.enabled && (
            <Link href="/reports/accounting" className={link}>
              {t('accountingLink')}
            </Link>
          )}
          {taxReturn && (
            <Link href="/reports/tax-return" className={link}>
              {t('taxReturnLink')}
            </Link>
          )}
          {features.packReturnSummary && (
            <Link href="/reports/return-summary" className={link}>
              {t('returnSummaryLink')}
            </Link>
          )}
          <Link href="/settings/exports" className={link}>
            {t('exportsLink')}
          </Link>
        </nav>
      </div>
      <PeriodReport key={preset} initial={stats} initialPreset={preset} usage={usage} savedKpis={config?.reportKpis ?? null} home={home} />
    </div>
  );
}
