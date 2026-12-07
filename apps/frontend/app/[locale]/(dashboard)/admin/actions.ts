'use server';

import { backendMessage } from '@/lib/action-error';
import { apiFetch } from '@/lib/api-client';

type Result = { ok: true; data: undefined } | { ok: false; error: string };

/**
 * Asks the backend whether the insights page opens now. The step-up dialog
 * runs it once, and again after the code or password; on success the page
 * reloads and its server component fetches the data itself.
 */
export async function checkAdminInsights(): Promise<Result> {
  try {
    await apiFetch<unknown>('/api/v1/admin/insights/overview');
    return { ok: true, data: undefined };
  } catch (error) {
    return { ok: false, error: backendMessage(error) };
  }
}
