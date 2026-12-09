'use server';

import { revalidatePath } from 'next/cache';
import { backendMessage } from '@/lib/action-error';
import { apiFetch } from '@/lib/api-client';
import type { FeedbackReview, FeedbackStatus } from '@/lib/feedback';

export type AdminFeedbackResult<T> = { ok: true; data: T } | { ok: false; error: string };

const isId = (id: string) => /^[0-9a-f-]{36}$/i.test(id);

async function run<T>(path: string, method: string, body?: unknown): Promise<AdminFeedbackResult<T>> {
  try {
    const data = await apiFetch<T>(`/api/v1/admin/feedback${path}`, {
      method,
      ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    });
    revalidatePath('/[locale]/(dashboard)/admin/feedback', 'page');
    revalidatePath('/[locale]/[marketCountry]/(marketing)/feedback', 'page');
    return { ok: true, data };
  } catch (error) {
    return { ok: false, error: backendMessage(error) };
  }
}

export async function reviewFeedback(id: string, review: FeedbackReview) {
  if (!isId(id)) return { ok: false, error: 'not_found' } as const;
  return run<{ id: string; review: FeedbackReview }>(`/${id}/review`, 'POST', { review });
}

/** Planned, done and declined e-mail the author once (the backend decides and reports `mailed`). */
export async function setFeedbackStatus(id: string, status: FeedbackStatus, adminNote: string | null) {
  if (!isId(id)) return { ok: false, error: 'not_found' } as const;
  return run<{ id: string; status: FeedbackStatus; adminNote: string | null; mailed: boolean }>(`/${id}/status`, 'POST', { status, admin_note: adminNote });
}

export async function deleteFeedback(id: string) {
  if (!isId(id)) return { ok: false, error: 'not_found' } as const;
  return run<{ deleted: true }>(`/${id}`, 'DELETE');
}
