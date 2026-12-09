'use server';

import { revalidatePath } from 'next/cache';
import { apiFetch } from '@/lib/api-client';
import { backendMessage } from '@/lib/action-error';
import type { OrderIssuing } from './connected-apps-manager';

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

const PAGE = '/[locale]/(dashboard)/settings/connected-apps';

/** `DELETE /api/v1/platform-connections/apps/:id`: the app's tokens stop working at once. */
export async function disconnectApp(id: string): Promise<Result<{ id: string }>> {
  try {
    const data = await apiFetch<{ id: string }>(`/api/v1/platform-connections/apps/${encodeURIComponent(id)}`, { method: 'DELETE' });
    revalidatePath(PAGE, 'page');
    return { ok: true, data };
  } catch (error) {
    return { ok: false, error: backendMessage(error) };
  }
}

/** `PUT /api/v1/platform-connections/order-issuing`. Switching on or raising a limit asks for step-up. */
export async function saveOrderIssuing(input: { enabled: boolean; daily_limit: number; max_amount: number | null }): Promise<Result<OrderIssuing>> {
  try {
    const data = await apiFetch<OrderIssuing>('/api/v1/platform-connections/order-issuing', {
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
