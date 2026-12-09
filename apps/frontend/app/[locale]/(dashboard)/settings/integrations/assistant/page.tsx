import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { ChevronDown, ShieldAlert } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { Banner } from '@/components/banner';
import { settingsGate } from '@/components/settings-gate';
import { aiExampleFor } from '@/lib/ai-examples';
import { apiFetch } from '@/lib/api-client';
import { publicApiBase } from '@/lib/public-api';
import { canManage, fetchMyAccess, fetchTaxCountry } from '@/lib/tenant';
import { CopyBlock } from './copy-block';
import { AssistantAbilities } from './assistant-abilities';
import { AssistantConnections, type AssistantConnection } from './assistant-connections';
import type { AssistantPrefs } from './abilities';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('settings.integrationsHub');
  return { title: `${t('tabs.assistant')} – ${t('title')}` };
}

const CLIENTS = ['claude', 'claudeCode', 'cursor', 'other'] as const;

/**
 * Integrace a API → AI asistent. The simple way first: add a custom
 * connector with the MCP URL and sign in (OAuth). Then what the assistant
 * may do, the signed-in assistants with Disconnect, and the API-key way
 * folded under "Advanced".
 */
export default async function AssistantPage() {
  const gate = await settingsGate('apiKeys');
  if (gate) return gate;
  const t = await getTranslations('settings.integrationsHub.assistant');
  const tKeys = await getTranslations('settings.apiKeys');
  // The sample customer comes from the company's own country (a Czech s.r.o. only in CZ / SK).
  const example = aiExampleFor(await fetchTaxCountry(), await getLocale());

  const [access, prefs, connections, contacts] = await Promise.all([
    fetchMyAccess().catch(() => null),
    apiFetch<AssistantPrefs>('/api/v1/tenants/me/assistant').catch(() => null),
    apiFetch<{ apps: (AssistantConnection & { assistant?: boolean })[] }>('/api/v1/platform-connections').catch(() => null),
    apiFetch<{ id: string; legalName: string }[]>('/api/v1/contacts').catch(() => [])
  ]);
  const manager = canManage(access?.role ?? null);

  const url = `${publicApiBase()}/api/v1/mcp`;
  const copy = { copyLabel: tKeys('reveal.copy'), copiedLabel: tKeys('reveal.copied') };
  const claudeCode = `claude mcp add --transport http billanta ${url}`;
  const claudeCodeKey = `claude mcp add --transport http billanta ${url} --header "Authorization: Bearer sk_live_..."`;
  // mcp-remote bridges clients that only speak stdio; the key stays in an env var instead of the args.
  // No space in the header arg: Claude Desktop on Windows splits args with spaces, so "Bearer " lives in the env value.
  const desktopConfig = JSON.stringify(
    {
      mcpServers: {
        billanta: {
          command: 'npx',
          args: ['-y', 'mcp-remote', url, '--header', 'Authorization:${BILLANTA_API_KEY}'],
          env: { BILLANTA_API_KEY: 'Bearer sk_live_...' }
        }
      }
    },
    null,
    2
  );
  const cursorConfig = JSON.stringify({ mcpServers: { billanta: { url } } }, null, 2);

  const section = 'rounded-xl border border-border bg-card p-4 sm:p-5';

  return (
    <div className="mt-6 space-y-4">
      <section className={section}>
        <h2 className="font-bold">{t('connect.title')}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t('connect.description')}</p>
        <CopyBlock code={url} {...copy} />
        <div className="mt-4 space-y-4">
          {CLIENTS.map((client) => (
            <div key={client}>
              <h3 className="text-sm font-semibold">{t(`connect.clients.${client}.title`)}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{t(`connect.clients.${client}.steps`)}</p>
              {client === 'claudeCode' && <CopyBlock code={claudeCode} {...copy} />}
              {client === 'cursor' && <CopyBlock code={cursorConfig} {...copy} />}
            </div>
          ))}
        </div>
        <p className="mt-4 text-sm text-muted-foreground">{t('connect.signIn')}</p>
        <p className="mt-2 text-sm text-muted-foreground">{example ? t('connect.tryGeneric', { customer: example.customer }) : t('connect.try')}</p>
      </section>

      {prefs ? (
        <AssistantAbilities initial={prefs} contacts={contacts.map((c) => ({ id: c.id, name: c.legalName }))} canEdit={manager} />
      ) : (
        <Banner tone="err" title={t('loadError')} />
      )}

      {connections && <AssistantConnections initial={connections.apps.filter((a) => a.assistant)} canRevoke={manager} />}

      <details className={`${section} group`}>
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-bold">
          {t('advanced.title')}
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
        </summary>
        <p className="mt-2 text-sm text-muted-foreground">{t('advanced.description')}</p>
        <ol className="mt-3 list-decimal space-y-3 pl-5 text-sm">
          <li>
            {t('advanced.step1')}{' '}
            <Link href="/settings/integrations/api-keys" className="font-semibold text-primary hover:underline">
              {t('advanced.keysLink')}
            </Link>
          </li>
          <li>
            {t('advanced.claudeCode')}
            <CopyBlock code={claudeCodeKey} {...copy} />
          </li>
          <li>
            {t('advanced.desktop')}
            <CopyBlock code={desktopConfig} {...copy} />
            <p className="mt-2 text-xs text-muted-foreground">{t('advanced.desktopHint')}</p>
          </li>
        </ol>
        <p className="mt-3 text-sm">
          <Link href="/developers" className="font-semibold text-primary hover:underline">
            {t('advanced.docsLink')}
          </Link>
        </p>
      </details>

      <Banner tone="info" title={t('security.title')}>
        <span className="inline-flex gap-2">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{t('security.body')}</span>
        </span>
      </Banner>
    </div>
  );
}
