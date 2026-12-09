'use server';

import { revalidatePath } from 'next/cache';
import { backendMessage } from '@/lib/action-error';
import { apiFetch } from '@/lib/api-client';
import type { AdminChangelogEntry, AdminChangelogInput } from '@/lib/admin-changelog';

export type AdminChangelogResult<T> = { ok: true; data: T } | { ok: false; error: string };

async function run<T>(path: string, method: string, body?: unknown): Promise<AdminChangelogResult<T>> {
  try {
    const data = await apiFetch<T>(`/api/v1/admin/changelog${path}`, {
      method,
      ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    });
    revalidatePath('/[locale]/(dashboard)/admin/changelog', 'layout');
    // The public pages read through a 5-minute cache; drop it so a change shows at once.
    revalidatePath('/[locale]/[marketCountry]/(marketing)/changelog', 'layout');
    revalidatePath('/[locale]/changelog/rss.xml', 'page');
    return { ok: true, data };
  } catch (error) {
    return { ok: false, error: backendMessage(error) };
  }
}

export async function createChangelogEntry(input: AdminChangelogInput) {
  return run<AdminChangelogEntry>('', 'POST', input);
}

export async function saveChangelogEntry(id: string, input: Partial<AdminChangelogInput>) {
  return run<AdminChangelogEntry>(`/${id}`, 'PATCH', input);
}

export async function publishChangelogEntry(id: string) {
  return run<AdminChangelogEntry>(`/${id}/publish`, 'POST');
}

export async function unpublishChangelogEntry(id: string) {
  return run<AdminChangelogEntry>(`/${id}/unpublish`, 'POST');
}

export async function deleteChangelogEntry(id: string) {
  return run<{ deleted: true }>(`/${id}`, 'DELETE');
}
