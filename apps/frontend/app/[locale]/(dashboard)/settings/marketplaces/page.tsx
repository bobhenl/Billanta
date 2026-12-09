import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { redirect } from '@/i18n/navigation';
import { apiFetch, NotSignedInError } from '@/lib/api-client';
import { Banner } from '@/components/banner';
import { SettingsHeader } from '@/components/settings-header';
import { settingsGate } from '@/components/settings-gate';
import { TwoFactorNotice } from '@/components/two-factor-notice';
import { canManage, fetchMyAccess, fetchTaxCountry } from '@/lib/tenant';
import { MarketplacesManager } from './marketplaces-manager';
import type { MarketplacesOverview } from './types';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('settings.marketplaces');
  return { title: t('title') };
}

interface MarketplacesPageProps {
  searchParams: Promise<{ connected?: string; error?: string }>;
}

export default async function MarketplacesSettingsPage({ searchParams }: MarketplacesPageProps) {
  const gate = await settingsGate('marketplaces');
  if (gate) return gate;
  const t = await getTranslations('settings.marketplaces');
  const locale = await getLocale();
  const params = await searchParams;

  let overview: MarketplacesOverview | null = null;
  try {
    overview = await apiFetch<MarketplacesOverview>('/api/v1/marketplaces');
  } catch (error) {
    if (error instanceof NotSignedInError) redirect({ href: '/login', locale });
  }
  const [access, country] = await Promise.all([fetchMyAccess().catch(() => null), fetchTaxCountry()]);
  const errorCode = params.error && /^[a-z_]+$/.test(params.error) ? params.error : null;

  return (
    <div className="mx-auto max-w-3xl">
      <SettingsHeader title={t('title')} description={t('description')} />

      {/* Set by the Allegro callback page after it finished (or failed) the connection. */}
      {params.connected === 'allegro' && (
        <Banner tone="ok" className="mt-4">
          {t('connectedBanner', { marketplace: 'Allegro' })}
        </Banner>
      )}
      {errorCode && (
        <Banner tone="err" className="mt-4">
          {t.has(`errors.${errorCode}`) ? t(`errors.${errorCode}`) : t('errors.generic')}
        </Banner>
      )}

      {overview ? (
        <>
          <TwoFactorNotice className="mt-4" />
          <MarketplacesManager initial={overview} country={country} canEdit={!access || canManage(access.role)} />
        </>
      ) : (
        <Banner tone="err" title={t('loadError')} className="mt-4" />
      )}
    </div>
  );
}
