'use server';

import { revalidatePath } from 'next/cache';
import { apiFetch } from '@/lib/api-client';
import { backendMessage } from '@/lib/action-error';
import type { AssistantAbility, AssistantPrefs } from './abilities';

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

const PAGE = '/[locale]/(dashboard)/settings/integrations/assistant';

/**
 * `PUT /api/v1/tenants/me/assistant`. The two acknowledgements come from the
 * confirmation dialog; the backend refuses a grant without them and asks for
 * a two-factor session when the change gives the assistant more.
 */
export async function saveAssistantPrefs(input: {
  abilities: AssistantAbility[];
  contact_ids: string[] | null;
  acknowledged: boolean;
  webhooks_acknowledged: boolean;
}): Promise<Result<AssistantPrefs>> {
  try {
    const data = await apiFetch<AssistantPrefs>('/api/v1/tenants/me/assistant', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input)
    });
    revalidatePath(PAGE, 'page');
    return { ok: true, data };
  } catch (error) {
    return { ok: false, error: backendMessage(error) };
  }
}

/** Disconnect a signed-in assistant: its grant and every token it holds stop at once. */
export async function disconnectAssistant(id: string): Promise<Result<{ id: string }>> {
  try {
    const data = await apiFetch<{ id: string }>(`/api/v1/platform-connections/apps/${encodeURIComponent(id)}`, { method: 'DELETE' });
    revalidatePath(PAGE, 'page');
    revalidatePath('/[locale]/(dashboard)/settings/integrations/api-keys', 'page');
    return { ok: true, data };
  } catch (error) {
    return { ok: false, error: backendMessage(error) };
  }
}
