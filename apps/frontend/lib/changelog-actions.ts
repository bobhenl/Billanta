'use server';

import { apiFetch } from '@/lib/api-client';
import type { MyChangelog } from '@/lib/changelog';

export async function fetchMyChangelog(locale: string): Promise<MyChangelog | null> {
  try {
    return await apiFetch<MyChangelog>(`/api/v1/me/changelog?locale=${encodeURIComponent(locale)}`);
  } catch {
    return null;
  }
}

export async function markChangelogSeen(): Promise<void> {
  try {
    await apiFetch('/api/v1/me/changelog/seen', { method: 'POST' });
  } catch {
    // The dot just stays lit until the next open.
  }
}
