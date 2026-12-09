import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ChevronRight } from 'lucide-react';
import { Banner } from '@/components/banner';
import { settingsGate } from '@/components/settings-gate';
import { Link } from '@/i18n/navigation';
import { apiFetch } from '@/lib/api-client';
import { chatBotsLive } from '@/lib/chat-bots';
import { catalogFor } from '@/lib/integration-catalog';
import { fetchIntegrations } from '@/lib/integration-actions';
import { canManage, fetchMyAccess, fetchTaxCountry, forbiddenSettings } from '@/lib/tenant';
import { ConnectedAppsManager, type ConnectedApp, type OrderIssuing } from './connected-apps-manager';
import { IntegrationsSettings } from './integrations-settings';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('settings.integrationsHub');
  return { title: t('title') };
}

/**
 * Integrace a API → Aplikace: what can be connected (only what the code
 * really talks to, the company's country first), the apps connected over
 * OAuth, and the calendar / RSS feed.
 */
export default async function IntegrationsAppsPage() {
  const gate = await settingsGate('integrations');
  if (gate) return gate;
  const t = await getTranslations('settings.integrationsHub.apps');
  const tApps = await getTranslations('settings.connectedApps');
  const tFeed = await getTranslations('settings.integrations');

  const [access, country, marketplaces, psd2, feed] = await Promise.all([
    fetchMyAccess().catch(() => null),
    fetchTaxCountry(),
    apiFetch<{ available: { allegro: boolean; kaufland: boolean; emag: boolean } }>('/api/v1/marketplaces').catch(() => null),
    apiFetch<{ available: boolean; countries: string[] }>('/api/v1/bank-reconciliation/connections/psd2').catch(() => null),
    fetchIntegrations()
  ]);
  const showConnected = !forbiddenSettings(access).has('connectedApps');
  const connected = showConnected
    ? await apiFetch<{ apps: (ConnectedApp & { assistant?: boolean })[]; orderIssuing: OrderIssuing }>('/api/v1/platform-connections').catch(() => null)
    : null;

  const items = catalogFor(country, {
    psd2: psd2?.available ?? false,
    psd2Countries: psd2?.countries ?? [],
    marketplaces: marketplaces?.available ?? { allegro: false, kaufland: false, emag: false },
    chatBots: chatBotsLive()
  });
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3100').replace(/\/$/, '');

  return (
    <div>
      <section className="mt-6">
        <h2 className="font-bold">{t('catalogTitle')}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t('catalogHint')}</p>
        <ul className="mt-3 divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {items.map((item) => {
            const body = (
              <>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-sm font-bold">{t(`items.${item.id}.title`)}</span>
                    {item.home && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">{t('home')}</span>}
                    {item.coming && <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">{t('coming')}</span>}
                  </span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">{item.names.join(' · ')}</span>
                  <span className="mt-1 block text-sm">{t(`items.${item.id}.description`)}</span>
                  <span className="mt-1 block text-xs text-muted-foreground">{t(`items.${item.id}.steps`)}</span>
                </span>
                {!item.coming && <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-muted-foreground group-hover:text-primary" aria-hidden="true" />}
              </>
            );
            return (
              <li key={item.id}>
                {item.coming ? (
                  <div className="flex items-start gap-3 px-4 py-3">{body}</div>
                ) : (
                  <Link href={item.href} className="group flex items-start gap-3 px-4 py-3 transition-colors hover:bg-accent/50">
                    {body}
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {showConnected && (
        <section id="connected" className="mt-8 scroll-mt-20">
          <h2 className="font-bold">{tApps('title')}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{tApps('description')}</p>
          {connected ? (
            <ConnectedAppsManager
              initialApps={connected.apps.filter((a) => !a.assistant)}
              initialIssuing={connected.orderIssuing}
              readOnly={!canManage(access?.role ?? null)}
            />
          ) : (
            <Banner tone="err" title={tApps('loadError')} className="mt-4" />
          )}
        </section>
      )}

      {feed ? <IntegrationsSettings initial={feed} siteUrl={siteUrl} part="feed" /> : <Banner tone="err" title={tFeed('loadError')} className="mt-6" />}
    </div>
  );
}
