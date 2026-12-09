import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { redirect } from '@/i18n/navigation';
import { Banner } from '@/components/banner';
import { apiFetch, NotSignedInError } from '@/lib/api-client';
import { canManage, fetchMayEditSettings, fetchMyRole, fetchUsage } from '@/lib/tenant';
import { lockOf } from '@/lib/usage';
import { PlanLock } from '@/components/plan-lock';
import { ApiKeysManager, type ApiKeyListItem } from './api-keys-manager';
import { settingsGate } from '@/components/settings-gate';
import { publicApiBase } from '@/lib/public-api';
import { Link } from '@/i18n/navigation';
import { BookOpen } from 'lucide-react';
import { AssistantConnections, type AssistantConnection } from '../assistant/assistant-connections';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('settings.apiKeys');
  return { title: t('title') };
}

/** Integrace a API → API klíče: the company's own public-API keys. The AI assistant has its own tab. */
export default async function ApiKeysSettingsPage() {
  const gate = await settingsGate('apiKeys');
  if (gate) return gate;
  const locale = await getLocale();
  const t = await getTranslations('settings.apiKeys');
  const tPlan = await getTranslations('planLimits');
  const usageLoad = fetchUsage();

  let keys: ApiKeyListItem[];
  let role: string | null;
  let assistants: AssistantConnection[] | null = null;
  try {
    [keys, role] = await Promise.all([apiFetch<ApiKeyListItem[]>('/api/v1/api-keys'), fetchMyRole()]);
    // Assistants signed in over OAuth hold tokens like keys do, so they are listed here too.
    assistants = await apiFetch<{ apps: (AssistantConnection & { assistant?: boolean })[] }>('/api/v1/platform-connections')
      .then((r) => r.apps.filter((a) => a.assistant))
      .catch(() => null);
  } catch (error) {
    if (error instanceof NotSignedInError) redirect({ href: '/login', locale });
    return <Banner tone="err" title={t('loadError')} className="mt-6" />;
  }

  const apiBase = publicApiBase();

  // Owners and admins, or a member with this settings section (Settings → Team).
  const editable = canManage(role) || (role !== null && (await fetchMayEditSettings('apiKeys')));
  const usage = await usageLoad;
  const lock = lockOf(usage, 'api_keys');
  const requests = usage?.apiRequests;

  return (
    <div>
      <p className="mt-4 text-sm text-muted-foreground">{t('description')}</p>
      {(lock || requests?.limit != null) && (
        <p className="mt-4 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          {lock ? <PlanLock plan={lock} /> : requests?.limit != null && <span>{tPlan('apiRequests', { used: requests.used, limit: requests.limit })}</span>}
        </p>
      )}
      {!editable && (
        <Banner tone="info" className="mt-4">
          {t('readOnly')}
        </Banner>
      )}
      <ApiKeysManager initialKeys={keys} apiBase={apiBase} readOnly={!editable} />
      {assistants && assistants.length > 0 && (
        <div className="mt-4">
          <AssistantConnections initial={assistants} canRevoke={canManage(role)} />
        </div>
      )}
      <Link href="/developers" className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
        <BookOpen className="h-4 w-4" aria-hidden="true" />
        {t('docsLink')}
      </Link>
    </div>
  );
}
