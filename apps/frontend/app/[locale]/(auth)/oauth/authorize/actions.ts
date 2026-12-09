'use server';

import { apiFetchAs, fetchMyCompanies } from '@/lib/api-client';
import { backendMessage } from '@/lib/action-error';

export interface AuthorizeParams {
  client_id: string;
  redirect_uri: string;
  scope?: string;
  state?: string;
  code_challenge?: string;
  code_challenge_method?: string;
  /** RFC 8707: the server the token is for (the MCP endpoint, for AI assistants). */
  resource?: string;
}

type Result = { ok: true; redirect: string } | { ok: false; error: string };

/**
 * Allow or Deny on the consent screen, as the company picked there. The
 * backend checks the role and the redirect URI again and builds the URL back
 * to the app, so the page never constructs it.
 */
export async function decideAuthorization(params: AuthorizeParams, tenantId: string, decision: 'allow' | 'deny'): Promise<Result> {
  try {
    const { tenants } = await fetchMyCompanies();
    const company = tenants.find((t) => t.id === tenantId);
    if (!company || (company.role !== 'owner' && company.role !== 'admin')) return { ok: false, error: 'owner_or_admin_required' };
    const data = await apiFetchAs<{ redirect: string }>(tenantId, '/api/v1/oauth/authorize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...params, decision })
    });
    return { ok: true, redirect: data.redirect };
  } catch (error) {
    return { ok: false, error: backendMessage(error) };
  }
}
