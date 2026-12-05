'use server';

import { revalidatePath } from 'next/cache';
import { backendMessage } from '@/lib/action-error';
import { apiFetch } from '@/lib/api-client';
import type { ActiveSiteBanner, SiteBannerPreset, SiteBannerRow, SiteBannerSeverity } from '@/lib/site-banner';

export interface SiteBannerInput {
  enabled: boolean;
  preset: SiteBannerPreset;
  params: { at?: string };
  custom_text: string | null;
  severity: SiteBannerSeverity;
  expires_at: string | null;
}

export async function saveSiteBanner(
  input: SiteBannerInput
): Promise<{ ok: true; data: { row: SiteBannerRow; active: ActiveSiteBanner | null } } | { ok: false; error: string }> {
  try {
    const data = await apiFetch<{ row: SiteBannerRow; active: ActiveSiteBanner | null }>('/api/v1/admin/site-banner', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input)
    });
    revalidatePath('/[locale]/(dashboard)/admin/site-banner', 'page');
    return { ok: true, data };
  } catch (error) {
    return { ok: false, error: backendMessage(error) };
  }
}
