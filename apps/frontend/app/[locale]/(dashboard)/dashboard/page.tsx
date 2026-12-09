import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { getLocale, getTranslations } from 'next-intl/server';
import { Banner } from '@/components/banner';
import { redirect } from '@/i18n/navigation';
import { apiFetch, NoTenantError, NotSignedInError } from '@/lib/api-client';
import { auth } from '@/auth';
import { canDo, canManage, fetchMyAccess, fetchTenant, fetchUsage, forbiddenSettings, hiddenSections, mayEditSettings, taxCountryOf, vatStatusOf, type MyAccess, type TaxAdvances } from '@/lib/tenant';
import { isLegalEntityName, type TaxProfile } from '@/lib/tax-deadlines';
import { countryFeatures, isPackLegalEntityName, normalizeTaxAdvances, taxReturnSeason, type TaxDeadlineMarks } from '@faktur/cz-compliance';
import type { TimeSummary } from '@/lib/time-ui';
import type { Usage } from '@/lib/usage-defaults';
import { firstSteps, type FirstStep } from '@/lib/first-steps';
import { REFERRAL_REWARDS } from '@/lib/referral';
import { SITE_URL } from '@/lib/site';
import { DashboardView } from './dashboard-view';
import { SwitchBanner } from '@/components/switch-banner';
import { DocumentsMeter } from '@/components/plan-lock';
import { isSwitchBrand, SWITCH_COOKIE } from '@/lib/switch';
import { presetRange } from '@/lib/period-presets';
import { FULL_ABILITIES, type DashboardAbilities, type DashboardConfig, type DashboardSummary, type PeriodStats } from './types';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('dashboard');
  return { title: t('title') };
}

/** No access info (older backend): everything shows and the backend still decides. */
function abilitiesOf(access: MyAccess | null): DashboardAbilities {
  if (!access) return FULL_ABILITIES;
  const p = access.permissions;
  const forbidden = forbiddenSettings(access);
  return {
    role: access.role,
    hidden: hiddenSections(access),
    createInvoices: canDo(access, 'invoices.create'),
    createExpenses: canDo(access, 'expenses.create') && access.modules.expenses,
    createContacts: p.contacts === 'write',
    manage: canManage(access.role),
    exports: access.modules.reports && !forbidden.has('exports'),
    integrations: !forbidden.has('integrations'),
    markDeadlines: access.role !== 'viewer'
  };
}

export default async function DashboardHomePage() {
  const t = await getTranslations('dashboard');
  const locale = await getLocale();
  let summary: DashboardSummary;
  let config: DashboardConfig | null;
  let profile: (TaxProfile & { region?: string | null }) | undefined;
  let advances: TaxAdvances = [];
  let country = 'CZ';
  let time: TimeSummary | null = null;
  let stats: PeriodStats | null = null;
  let usage: Usage | null = null;
  let referral: { code: string; link: string; welcome: number; reward: number; country: string } | null = null;
  let abilities = FULL_ABILITIES;
  let taxReturnYear: number | null = null;
  let taxMarks: TaxDeadlineMarks | null = null;
  let usageLoad: ReturnType<typeof fetchUsage> = Promise.resolve(null);
  let steps: FirstStep[] | null = null;
  try {
    let tenant;
    const { from, to } = presetRange('last12');
    // All in one round: the time summary waits only for the access check
    // that decides whether to load it, not for the slower summary/stats.
    const access = fetchMyAccess().catch(() => null);
    // Only plan-limited companies get a meter; fetchUsage fails soft.
    usageLoad = fetchUsage();
    [summary, config, tenant, usage, stats, time, taxMarks] = await Promise.all([
      apiFetch<DashboardSummary>('/api/v1/dashboard/summary'),
      apiFetch<DashboardConfig>('/api/v1/dashboard/config').catch(() => null),
      fetchTenant().catch(() => null),
      apiFetch<Usage>('/api/v1/dashboard/usage').catch(() => null),
      apiFetch<PeriodStats>(`/api/v1/dashboard/stats?from=${from}&to=${to}`).catch(() => null),
      access.then((a) => (hiddenSections(a).includes('time') ? null : apiFetch<TimeSummary>('/api/v1/time-entries/summary').catch(() => null))),
      // Older backend or a failed read: the card shows every deadline, as before.
      apiFetch<TaxDeadlineMarks>('/api/v1/tax-deadlines/marks').catch(() => null)
    ]);
    const myAccess = await access;
    abilities = abilitiesOf(myAccess);
    // Ticked from the company and usage reads above; without either the card could only guess.
    if (tenant && usage) {
      steps = firstSteps({
        tenant,
        country: taxCountryOf(tenant),
        usage,
        can: { company: mayEditSettings(myAccess, 'company'), contacts: abilities.createContacts, invoices: abilities.createInvoices },
        show: config?.showFirstSteps !== false
      });
    }
    country = taxCountryOf(tenant);
    profile = { country, vatStatus: vatStatusOf(tenant), legalEntity: isLegalEntityName(tenant?.legalName) || isPackLegalEntityName(tenant?.legalName), flatTax: tenant?.flatTaxRegime ?? null, region: tenant?.holidayRegion ?? null };
    advances = normalizeTaxAdvances(tenant?.taxAdvances);
    // Only after money has actually come in (last 12 months is close enough to "ever").
    // Inviting others is the company's call (Settings → Doporučení is for owners and admins).
    if (abilities.manage && (stats?.current.paidCount ?? 0) > 0) {
      const overview = await apiFetch<{ code: string; program: keyof typeof REFERRAL_REWARDS; stats: { invited: number } }>('/api/v1/referrals').catch(() => null);
      if (overview && overview.stats.invited === 0) {
        const rewards = REFERRAL_REWARDS[overview.program] ?? REFERRAL_REWARDS.friend;
        referral = { code: overview.code, link: `${SITE_URL}/${locale}/signup?ref=${overview.code}`, ...rewards, country };
      }
    }
    // January to March: the "Podklady pro daňové přiznání" card, only when
    // the company invoiced in the year that just ended (same rule as the digest).
    const season = taxReturnSeason(new Date());
    // The card links to the CZ/SK tax return files, which a pack country does not have.
    if (season && abilities.exports && countryFeatures(country).selfEmployedTaxTools) {
      const y = season.taxYear;
      const last = await apiFetch<PeriodStats>(`/api/v1/dashboard/stats?from=${y}-01-01&to=${y}-12-31`).catch(() => null);
      if ((last?.current.invoiceCount ?? 0) > 0) taxReturnYear = y;
    }
  } catch (error) {
    if (error instanceof NotSignedInError) redirect({ href: '/login', locale });
    if (error instanceof NoTenantError) {
      return (
        <Banner tone="info" className="mt-6">
          {t('noTenant')}
        </Banner>
      );
    }
    return (
      <Banner tone="err" className="mt-6">
        {t('loadError')}
      </Banner>
    );
  }
  const planUsage = await usageLoad;
  const session = await auth().catch(() => null);
  const firstName = session?.user?.name?.trim().split(/\s+/)[0] ?? null;

  // Nothing issued yet: offer the import of the history from the previous app.
  const from = (await cookies()).get(SWITCH_COOKIE)?.value;
  const switchBanner = abilities.manage && summary.recent.length === 0 ? <SwitchBanner source={isSwitchBrand(from) ? from : null} /> : null;

  return (
    <>
      {switchBanner}
      <DocumentsMeter meter={planUsage?.documents} className="mb-3" />
      <DashboardView summary={summary} initialConfig={config} firstName={firstName} profile={profile} advances={advances} country={country} time={time} stats={stats} usage={usage} referral={referral} taxReturnYear={taxReturnYear} abilities={abilities} taxMarks={taxMarks} firstSteps={steps} />
    </>
  );
}
