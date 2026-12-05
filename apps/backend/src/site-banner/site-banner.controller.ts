import { Body, Controller, Get, Injectable, NotFoundException, Put, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { eq } from "drizzle-orm";
import { createZodDto } from "nestjs-zod";
import * as schema from "../../drizzle/schema";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { DbService } from "../db/db.service";
import { PlatformAdminGuard } from "../partners/platform-admin.guard";
import type { TenantScopedRequest } from "../tenancy/tenant-context.middleware";
import { activeBanner, siteBannerSchema, type SiteBannerInput } from "./site-banner";

class SiteBannerDto extends createZodDto(siteBannerSchema) {}

const B = schema.siteBanner;

/** The single site_banner row (global, no tenant), through the pool. */
@Injectable()
export class SiteBannerService {
  constructor(private readonly dbService: DbService) {}

  async row() {
    const [row] = await this.dbService.db.select().from(B).where(eq(B.id, 1));
    return row ?? null;
  }

  async active(now = new Date()) {
    return activeBanner(await this.row(), now);
  }

  async save(input: SiteBannerInput, userId: string) {
    const values = {
      enabled: input.enabled,
      preset: input.preset,
      params: input.params,
      customText: input.custom_text || null,
      severity: input.severity,
      expiresAt: input.expires_at ?? null,
      updatedAt: new Date(),
      updatedBy: userId,
    };
    // The migration creates the row and the runtime role may only update it (app-role-grants.sql).
    const [row] = await this.dbService.db.update(B).set(values).where(eq(B.id, 1)).returning();
    if (!row) throw new NotFoundException("site_banner_row_missing");
    return row;
  }
}

/** PUBLIC: the banner to show right now, or null. No guard, no tenant context. */
@ApiTags("public-site-banner")
@Controller("v1/public/site-banner")
export class PublicSiteBannerController {
  constructor(private readonly banner: SiteBannerService) {}

  @Get()
  @ApiOperation({ summary: "The active site-wide banner, or null" })
  async get() {
    return { banner: await this.banner.active() };
  }
}

/** Billanta staff (`PLATFORM_ADMIN_EMAILS`) edit the banner. */
@ApiTags("admin-site-banner")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PlatformAdminGuard)
@Controller("v1/admin/site-banner")
export class AdminSiteBannerController {
  constructor(private readonly banner: SiteBannerService) {}

  @Get()
  async get() {
    const row = await this.banner.row();
    return { row, active: row ? activeBanner(row, new Date()) !== null : false };
  }

  @Put()
  async save(@Req() req: TenantScopedRequest, @Body() dto: SiteBannerDto) {
    const row = await this.banner.save(dto, req.user!.id);
    return { row, active: activeBanner(row, new Date()) !== null };
  }
}
