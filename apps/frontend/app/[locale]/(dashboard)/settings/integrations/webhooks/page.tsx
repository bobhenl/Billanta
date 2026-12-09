import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Banner } from '@/components/banner';
import { settingsGate } from '@/components/settings-gate';
import { fetchIntegrations } from '@/lib/integration-actions';
import { SITE_URL } from '@/lib/site';
import { fetchMyAccess } from '@/lib/tenant';
import { featureLock } from '@/lib/usage';
import { IntegrationsSettings } from '../integrations-settings';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('settings.integrationsHub');
  return { title: `${t('tabs.webhooks')} – ${t('title')}` };
}

/** Integrace a API → Webhooky: Discord, Slack and signed JSON webhooks on invoice events. */
export default async function WebhooksPage() {
  const gate = await settingsGate('integrations');
  if (gate) return gate;
  const t = await getTranslations('settings.integrations');
  const [state, plan] = await Promise.all([fetchIntegrations(), fetchMyAccess().then((a) => a.plan ?? null).catch(() => null)]);
  if (!state) return <Banner tone="err" title={t('loadError')} className="mt-6" />;
  return <IntegrationsSettings initial={state} siteUrl={SITE_URL} part="webhooks" webhooksLock={featureLock(plan, 'webhooks')} />;
}
