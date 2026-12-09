import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { auth } from '@/auth';
import { redirect } from '@/i18n/navigation';
import { Banner } from '@/components/banner';
import { SettingsHeader } from '@/components/settings-header';
import { fetchAccountants, type PublicAccountant } from '@/lib/accountant-directory';
import { apiFetch, NotSignedInError } from '@/lib/api-client';
import { countryFeatures } from '@faktur/cz-compliance';
import { canManage, fetchMyRole, fetchTenant, taxCountryOf } from '@/lib/tenant';
import { TeamManager, type TeamData } from './team-manager';
import { settingsGate } from '@/components/settings-gate';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('settings.team');
  return { title: t('title') };
}

export default async function TeamPage() {
  const gate = await settingsGate('team');
  if (gate) return gate;
  const locale = await getLocale();
  const t = await getTranslations('settings.team');
  const session = await auth();

  let team: TeamData;
  let role: string | null;
  let accountants: PublicAccountant[];
  let country = 'CZ';
  try {
    // The directory is public and fails soft to an empty list, so it never blocks the team page.
    const [teamData, myRole, directory, tenant] = await Promise.all([
      apiFetch<TeamData>('/api/v1/team'),
      fetchMyRole(),
      fetchAccountants(),
      fetchTenant().catch(() => null)
    ]);
    [team, role] = [teamData, myRole];
    // The directory lists Czech and Slovak accountants only; elsewhere the picker would offer nobody relevant.
    if (tenant) country = taxCountryOf(tenant);
    accountants = !tenant || countryFeatures(taxCountryOf(tenant)).accountantDirectory ? directory : [];
  } catch (error) {
    if (error instanceof NotSignedInError) redirect({ href: '/login', locale });
    return <Banner tone="err" title={t('loadError')} className="mt-6" />;
  }

  return (
    <div className="mx-auto max-w-3xl">
      <SettingsHeader title={t('title')} description={t('description')} />
      <TeamManager team={team} canManage={canManage(role)} isOwner={role === 'owner'} currentUserId={session?.user?.id ?? ''} accountants={accountants} country={country} />
    </div>
  );
}
