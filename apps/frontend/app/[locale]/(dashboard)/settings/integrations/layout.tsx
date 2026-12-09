import { getTranslations } from 'next-intl/server';
import { SettingsHeader } from '@/components/settings-header';
import { TwoFactorNotice } from '@/components/two-factor-notice';
import { IntegrationsTabs } from './integrations-tabs';

/** Integrace a API: one header and the tabs; each tab page checks its own role gate. */
export default async function IntegrationsLayout({ children }: { children: React.ReactNode }) {
  const t = await getTranslations('settings.integrationsHub');
  return (
    <div className="mx-auto max-w-3xl">
      <SettingsHeader title={t('title')} description={t('description')} />
      <IntegrationsTabs />
      <TwoFactorNotice className="mt-4" />
      {children}
    </div>
  );
}
