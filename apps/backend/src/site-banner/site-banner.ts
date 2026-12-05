import { z } from "zod";
import { SITE_BANNER_PRESETS, SITE_BANNER_SEVERITIES, type SiteBannerPreset, type SiteBannerSeverity } from "../../drizzle/schema";

/** What a visitor gets: the banner to show, or null. */
export interface ActiveBanner {
  preset: SiteBannerPreset;
  params: { at?: string };
  customText: string | null;
  severity: SiteBannerSeverity;
  expiresAt: Date | null;
  updatedAt: Date;
}

/**
 * The banner as visitors see it at `now`: off when disabled, expired, or
 * empty (no preset and no text). A maintenance preset whose time has no
 * value is shown without the time rather than with a broken one.
 */
export function activeBanner(
  row: {
    enabled: boolean;
    preset: SiteBannerPreset;
    params: { at?: string } | null;
    customText: string | null;
    severity: SiteBannerSeverity;
    expiresAt: Date | null;
    updatedAt: Date;
  } | null,
  now: Date,
): ActiveBanner | null {
  if (!row?.enabled) return null;
  if (row.expiresAt && row.expiresAt.getTime() <= now.getTime()) return null;
  const customText = row.customText?.trim() || null;
  if (!row.preset && !customText) return null;
  const at = row.params?.at && !Number.isNaN(Date.parse(row.params.at)) ? row.params.at : undefined;
  return {
    preset: row.preset,
    params: at ? { at } : {},
    customText,
    severity: row.severity,
    expiresAt: row.expiresAt,
    updatedAt: row.updatedAt,
  };
}

export const siteBannerSchema = z
  .object({
    enabled: z.boolean(),
    preset: z.enum(SITE_BANNER_PRESETS),
    params: z.object({ at: z.string().datetime({ offset: true }).optional() }).default({}),
    custom_text: z.string().trim().max(300).nullish(),
    severity: z.enum(SITE_BANNER_SEVERITIES),
    expires_at: z.coerce.date().nullish(),
  })
  .refine((b) => !b.enabled || b.preset !== "" || Boolean(b.custom_text), { message: "empty_banner", path: ["custom_text"] })
  .refine((b) => b.preset !== "maintenance" || Boolean(b.params.at), { message: "maintenance_needs_time", path: ["params", "at"] });
export type SiteBannerInput = z.infer<typeof siteBannerSchema>;
