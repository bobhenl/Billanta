import type { Metadata } from 'next';
import { Plug } from 'lucide-react';
import { getLocale, getTranslations } from 'next-intl/server';
import { auth } from '@/auth';
import { redirect } from '@/i18n/navigation';
import { Banner } from '@/components/banner';
import { apiFetch, ApiError, fetchMyCompanies, NoTenantError } from '@/lib/api-client';
import { backendMessage } from '@/lib/action-error';
import type { AuthorizeParams } from './actions';
import { ConsentForm } from './consent-form';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('oauthConsent');
  return { title: t('title') };
}

interface ClientInfo {
  name: string;
  homepageUrl: string | null;
  scopes: string[] | null;
  scopeValid: boolean;
  /** Registered itself (RFC 7591), so its name is unverified: an AI assistant. */
  dynamic: boolean;
  /** Host the browser returns to, shown next to the self-chosen name. */
  redirectTarget: string;
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/**
 * "Connect Billanta": a platform sends the user here (OAuth authorization
 * code + PKCE). Errors about the app itself are shown on this page and never
 * sent back, because a redirect URI that doesn't match the registered one
 * must not receive anything.
 */
export default async function OAuthAuthorizePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const locale = await getLocale();
  const t = await getTranslations('oauthConsent');

  const params: AuthorizeParams = {
    client_id: one(query.client_id) ?? '',
    redirect_uri: one(query.redirect_uri) ?? '',
    scope: one(query.scope),
    state: one(query.state),
    code_challenge: one(query.code_challenge),
    code_challenge_method: one(query.code_challenge_method),
    resource: one(query.resource)
  };

  const session = await auth().catch(() => null);
  if (!session?.user || session.twoFactor === 'pending') {
    const back = new URLSearchParams({ response_type: one(query.response_type) ?? '' });
    for (const [key, value] of Object.entries(params)) if (value) back.set(key, value);
    redirect({ href: `/login?next=${encodeURIComponent(`/oauth/authorize?${back.toString()}`)}`, locale });
  }

  let client: ClientInfo | null = null;
  let error: string | null = null;
  if (one(query.response_type) !== 'code') error = 'unsupported_response_type';
  else if (!params.client_id || !params.redirect_uri) error = 'invalid_request';
  else {
    try {
      const q = new URLSearchParams({ redirect_uri: params.redirect_uri, ...(params.scope ? { scope: params.scope } : {}) });
      client = await apiFetch<ClientInfo>(`/api/v1/oauth/clients/${encodeURIComponent(params.client_id)}?${q.toString()}`);
      if (!client.scopeValid || !client.scopes) error = 'invalid_scope';
    } catch (e) {
      if (e instanceof NoTenantError) error = 'no_company';
      else error = e instanceof ApiError ? backendMessage(e) : 'unknown';
    }
  }

  const companies = error ? [] : (await fetchMyCompanies()).tenants.filter((c) => c.role === 'owner' || c.role === 'admin');
  const known = new Set(['oauth_client_not_found', 'invalid_redirect_uri', 'invalid_scope', 'unsupported_response_type', 'invalid_request', 'no_company']);

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/30 px-4 py-20">
      <div className="w-full max-w-md rounded-lg border border-border bg-card p-6 shadow-sm">
        <div className="text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Plug className="h-6 w-6" />
          </span>
          <h1 className="mt-4 text-xl font-extrabold">{client && !error ? t('heading', { app: client.name }) : t('title')}</h1>
          {client?.homepageUrl && !error && (
            <p className="mt-1 break-all text-xs text-muted-foreground">{client.homepageUrl.replace(/^https?:\/\//, '')}</p>
          )}
        </div>
        {error ? (
          <Banner tone="err" className="mt-5">
            {t(`errors.${known.has(error) ? error : 'unknown'}`)}
          </Banner>
        ) : companies.length === 0 ? (
          <Banner tone="warn" className="mt-5">
            {t('notManager')}
          </Banner>
        ) : (
          <ConsentForm
            params={params}
            appName={client!.name}
            scopes={client!.scopes!}
            dynamic={client!.dynamic}
            redirectTarget={client!.redirectTarget}
            companies={companies.map((c) => ({ id: c.id, name: c.companyName }))}
          />
        )}
      </div>
    </div>
  );
}
