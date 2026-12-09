import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { redirect } from '@/i18n/navigation';
import { apiFetch, ApiError, NotSignedInError } from '@/lib/api-client';
import { Banner } from '@/components/banner';
import { TwoFactorNotice } from '@/components/two-factor-notice';
import { SettingsHeader } from '@/components/settings-header';
import { settingsGate } from '@/components/settings-gate';
import { fetchTaxCountry } from '@/lib/tenant';
import {
  BackupDestinationsManager,
  type BackupDestinationListItem,
  type ProviderAvailability
} from './backup-destinations-manager';

const CONNECTED: Record<string, 'connectGoogleDrive.connectedBanner' | 'connectCloud.connectedDropbox' | 'connectCloud.connectedOnedrive'> = {
  google_drive: 'connectGoogleDrive.connectedBanner',
  dropbox: 'connectCloud.connectedDropbox',
  onedrive: 'connectCloud.connectedOnedrive'
};

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('settings.backup');
  return { title: t('title') };
}

interface BackupSettingsPageProps {
  searchParams: Promise<{ connected?: string; error?: string }>;
}

export default async function BackupSettingsPage({ searchParams }: BackupSettingsPageProps) {
  const gate = await settingsGate('backup');
  if (gate) return gate;
  const t = await getTranslations('settings.backup');
  const locale = await getLocale();
  const params = await searchParams;

  // Backup destinations are owner-only on the backend (OwnerOnlyGuard): a
  // 403 means "not the owner", anything else is a genuine load failure.
  let destinations: BackupDestinationListItem[] = [];
  let state: 'ok' | 'ownerOnly' | 'error' = 'ok';
  let providers: ProviderAvailability | undefined;
  try {
    [destinations, providers] = await Promise.all([
      apiFetch<BackupDestinationListItem[]>('/api/v1/backup-destinations'),
      // Without the answer the manager falls back to its default (Google Drive only).
      apiFetch<ProviderAvailability>('/api/v1/backup-destinations/providers').catch(() => undefined)
    ]);
  } catch (error) {
    if (error instanceof NotSignedInError) redirect({ href: '/login', locale });
    state = error instanceof ApiError && error.status === 403 ? 'ownerOnly' : 'error';
  }
  const connected = params.connected ? CONNECTED[params.connected] : undefined;

  return (
    <div className="mx-auto max-w-3xl">
      <SettingsHeader title={t('title')} description={t('description')} />

      {/*
        These two banners reflect REAL query params: the backend's Google
        Drive OAuth callback (GoogleDriveCallbackController) redirects here
        with `?connected=google_drive` on success (CloudOAuthCallbackController:
        `?connected=dropbox|onedrive`) or `?error=...` if the
        tenant declined consent / Google reported an error – see that
        controller's `frontendSettingsUrl` helper. Rendering them is real,
        working logic.
      */}
      {connected && (
        <Banner tone="ok" className="mt-4">
          {t(connected)}
        </Banner>
      )}
      {params.error && (
        <Banner tone="err" className="mt-4">
          {params.error === 'google_drive_unavailable'
            ? t('connectGoogleDrive.unavailable')
            : params.error === 'dropbox_unavailable' || params.error === 'onedrive_unavailable'
            ? t('unavailableHint')
            : params.error === 'dropbox_failed' || params.error === 'onedrive_failed' || params.error === 'access_denied'
            ? t('connectCloud.errorBanner')
            : params.error === 'two_factor_required'
            ? t('twoFactorRequired')
            : t('connectGoogleDrive.errorBanner', { error: params.error })}
        </Banner>
      )}
      {state === 'ownerOnly' && (
        <Banner tone="info" className="mt-4">
          {t('ownerOnly')}
        </Banner>
      )}
      {state === 'error' && <Banner tone="err" title={t('loadError')} className="mt-4" />}

      {state === 'ok' && <TwoFactorNotice className="mt-4" />}
      {state === 'ok' && <BackupDestinationsManager initialDestinations={destinations} country={await fetchTaxCountry()} providers={providers} />}
    </div>
  );
}
