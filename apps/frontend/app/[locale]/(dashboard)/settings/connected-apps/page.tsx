import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { redirect } from '@/i18n/navigation';
import { Banner } from '@/components/banner';
import { SettingsHeader } from '@/components/settings-header';
import { settingsGate } from '@/components/settings-gate';
import { apiFetch, NotSignedInError } from '@/lib/api-client';
import { canManage, fetchMyRole } from '@/lib/tenant';
import { ConnectedAppsManager, type ConnectedApp, type OrderIssuing } from './connected-apps-manager';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('settings.connectedApps');
  return { title: t('title') };
}

/** Settings → Connected apps: platforms connected over OAuth, and the switch for issuing their order invoices. */
export default async function ConnectedAppsPage() {
  const gate = await settingsGate('connectedApps');
  if (gate) return gate;
  const locale = await getLocale();
  const t = await getTranslations('settings.connectedApps');

  let data: { apps: ConnectedApp[]; orderIssuing: OrderIssuing };
  let role: string | null;
  try {
    [data, role] = await Promise.all([apiFetch<{ apps: ConnectedApp[]; orderIssuing: OrderIssuing }>('/api/v1/platform-connections'), fetchMyRole()]);
  } catch (error) {
    if (error instanceof NotSignedInError) redirect({ href: '/login', locale });
    return <Banner tone="err" title={t('loadError')} className="mt-6" />;
  }

  return (
    <div className="mx-auto max-w-3xl">
      <SettingsHeader title={t('title')} description={t('description')} />
      <ConnectedAppsManager initialApps={data.apps} initialIssuing={data.orderIssuing} readOnly={!canManage(role)} />
    </div>
  );
}
