'use server';

import { revalidatePath } from 'next/cache';
import { apiFetch } from '@/lib/api-client';
import { backendMessage } from '@/lib/action-error';

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

export interface OAuthClientInput {
  name: string;
  homepage_url: string | null;
  redirect_uris: string[];
  confidential: boolean;
  allowed_scopes: string[];
}

const PAGE = '/[locale]/(dashboard)/admin/oauth-clients';

async function send<T>(path: string, method: 'POST' | 'PATCH', body?: unknown): Promise<Result<T>> {
  try {
    const data = await apiFetch<T>(path, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    revalidatePath(PAGE, 'page');
    return { ok: true, data };
  } catch (error) {
    return { ok: false, error: backendMessage(error) };
  }
}

/** The response is the only place the client secret ever appears. */
export async function createOAuthClient(input: OAuthClientInput) {
  return send<{ id: string; clientId: string; name: string; clientSecret: string | null }>('/api/v1/admin/oauth-clients', 'POST', input);
}

export async function updateOAuthClient(id: string, input: Partial<Omit<OAuthClientInput, 'confidential'>> & { disabled?: boolean }) {
  return send<{ id: string }>(`/api/v1/admin/oauth-clients/${encodeURIComponent(id)}`, 'PATCH', input);
}

export async function rotateOAuthClientSecret(id: string) {
  return send<{ id: string; clientSecret: string }>(`/api/v1/admin/oauth-clients/${encodeURIComponent(id)}/secret`, 'POST', {});
}
