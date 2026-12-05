import type { BannerTone } from '@/components/banner';

export const SITE_BANNER_PRESETS = ['', 'maintenance', 'incident', 'new_feature'] as const;
export type SiteBannerPreset = (typeof SITE_BANNER_PRESETS)[number];
export const SITE_BANNER_SEVERITIES = ['info', 'warn', 'err'] as const;
export type SiteBannerSeverity = (typeof SITE_BANNER_SEVERITIES)[number];

/** `GET /v1/public/site-banner` → `banner` (null when nothing is shown). */
export interface ActiveSiteBanner {
  preset: SiteBannerPreset;
  params: { at?: string };
  customText: string | null;
  severity: SiteBannerSeverity;
  expiresAt: string | null;
  updatedAt: string;
}

/** The settings row for the admin form (`GET /v1/admin/site-banner`). */
export interface SiteBannerRow {
  enabled: boolean;
  preset: SiteBannerPreset;
  params: { at?: string };
  customText: string | null;
  severity: SiteBannerSeverity;
  expiresAt: string | null;
  updatedAt: string;
}

export const BANNER_TONE: Record<SiteBannerSeverity, BannerTone> = { info: 'info', warn: 'warn', err: 'err' };

/**
 * What a dismissal is tied to: the content and the expiry. Editing the
 * text, the time or the expiry shows the banner again to everyone who
 * closed the old one; re-saving the same banner does not.
 */
export function bannerKey(b: Pick<ActiveSiteBanner, 'preset' | 'params' | 'customText' | 'severity' | 'expiresAt'>): string {
  return JSON.stringify([b.preset, b.params.at ?? '', b.customText ?? '', b.severity, b.expiresAt ?? '']);
}
