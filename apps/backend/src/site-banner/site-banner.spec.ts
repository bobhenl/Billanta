import { readFileSync } from "node:fs";
import { join } from "node:path";
import { GUARDS_METADATA } from "@nestjs/common/constants";
import { describe, expect, it } from "vitest";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { PlatformAdminGuard } from "../partners/platform-admin.guard";
import { activeBanner, siteBannerSchema } from "./site-banner";
import { AdminSiteBannerController, PublicSiteBannerController } from "./site-banner.controller";

const now = new Date("2026-12-05T12:00:00Z");
const base = {
  enabled: true,
  preset: "incident" as const,
  params: {},
  customText: null,
  severity: "warn" as const,
  expiresAt: null,
  updatedAt: new Date("2026-12-05T10:00:00Z"),
};

describe("activeBanner", () => {
  it("shows an enabled preset banner", () => {
    expect(activeBanner(base, now)).toMatchObject({ preset: "incident", severity: "warn", customText: null });
  });

  it("hides a disabled, missing or expired banner", () => {
    expect(activeBanner(null, now)).toBeNull();
    expect(activeBanner({ ...base, enabled: false }, now)).toBeNull();
    expect(activeBanner({ ...base, expiresAt: new Date("2026-12-05T12:00:00Z") }, now)).toBeNull();
    expect(activeBanner({ ...base, expiresAt: new Date("2026-12-05T12:00:01Z") }, now)).not.toBeNull();
  });

  it("hides a banner with no preset and only whitespace text", () => {
    expect(activeBanner({ ...base, preset: "", customText: "   " }, now)).toBeNull();
    expect(activeBanner({ ...base, preset: "", customText: " Hi " }, now)?.customText).toBe("Hi");
  });

  it("drops an unparseable maintenance time instead of passing it on", () => {
    const m = { ...base, preset: "maintenance" as const };
    expect(activeBanner({ ...m, params: { at: "tomorrow-ish" } }, now)?.params).toEqual({});
    expect(activeBanner({ ...m, params: { at: "2026-12-06T22:00:00+01:00" } }, now)?.params).toEqual({ at: "2026-12-06T22:00:00+01:00" });
  });
});

describe("siteBannerSchema", () => {
  const ok = { enabled: true, preset: "incident", severity: "info" };

  it("accepts a preset banner and a disabled empty one", () => {
    expect(siteBannerSchema.safeParse(ok).success).toBe(true);
    expect(siteBannerSchema.safeParse({ ...ok, enabled: false, preset: "" }).success).toBe(true);
  });

  it("refuses an enabled banner with nothing to show", () => {
    const r = siteBannerSchema.safeParse({ ...ok, preset: "", custom_text: "  " });
    expect(r.success).toBe(false);
    expect(r.error?.issues.map((i) => i.message)).toContain("empty_banner");
  });

  it("requires a time for maintenance", () => {
    const r = siteBannerSchema.safeParse({ ...ok, preset: "maintenance" });
    expect(r.error?.issues.map((i) => i.message)).toContain("maintenance_needs_time");
    expect(siteBannerSchema.safeParse({ ...ok, preset: "maintenance", params: { at: "2026-12-06T22:00:00Z" } }).success).toBe(true);
  });

  it("refuses unknown presets and severities", () => {
    expect(siteBannerSchema.safeParse({ ...ok, preset: "promo" }).success).toBe(false);
    expect(siteBannerSchema.safeParse({ ...ok, severity: "critical" }).success).toBe(false);
  });
});

describe("site banner controllers and grants", () => {
  it("guards the admin controller and leaves the public one open", () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, AdminSiteBannerController)).toEqual([JwtAuthGuard, PlatformAdminGuard]);
    expect(Reflect.getMetadata(GUARDS_METADATA, PublicSiteBannerController)).toBeUndefined();
  });

  it("lets the runtime role read and update the row but not add or delete rows", () => {
    const migration = readFileSync(join(__dirname, "../../drizzle/migrations/0134_site_banner.sql"), "utf8");
    expect(migration).toMatch(/GRANT SELECT, UPDATE ON "site_banner" TO faktur_app/);
    const grants = readFileSync(join(__dirname, "../../drizzle/app-role-grants.sql"), "utf8");
    expect(grants).toMatch(/REVOKE INSERT, DELETE ON site_banner FROM faktur_app/);
  });
});
