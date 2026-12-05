'use server';

import { backendMessage } from '@/lib/action-error';
import { apiFetch, NotSignedInError } from '@/lib/api-client';
import type { FeedbackKind, MyFeedback } from '@/lib/feedback';

export type FeedbackResult<T> = { ok: true; data: T } | { ok: false; error: string };

async function run<T>(path: string, method = 'GET', body?: unknown): Promise<FeedbackResult<T>> {
  try {
    const data = await apiFetch<T>(`/api/v1/me/feedback${path}`, {
      method,
      ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    });
    return { ok: true, data };
  } catch (error) {
    if (error instanceof NotSignedInError) return { ok: false, error: 'not_signed_in' };
    return { ok: false, error: backendMessage(error) };
  }
}

export async function fetchMyFeedback() {
  return run<MyFeedback>('');
}

export async function submitFeedback(input: { kind: FeedbackKind; subject: string; body: string; page_url: string | null; locale: string }) {
  return run<{ id: string; review: string }>('', 'POST', input);
}

export async function voteFeedback(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { ok: false, error: 'not_found' } as const;
  return run<{ voted: boolean; votes: number }>(`/${id}/vote`, 'POST');
}

export async function setFeedbackEmails(enabled: boolean) {
  return run<{ emails: boolean }>('/emails', 'PUT', { enabled });
}
