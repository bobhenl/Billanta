import { Body, Controller, Delete, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { createZodDto } from "nestjs-zod";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { PlatformAdminGuard } from "../partners/platform-admin.guard";
import type { TenantScopedRequest } from "../tenancy/tenant-context.middleware";
import { isChangelogLocale, type ChangelogLocale } from "./changelog-logic";
import { ChangelogService, changelogEntrySchema } from "./changelog.service";

class CreateChangelogEntryDto extends createZodDto(changelogEntrySchema) {}
class UpdateChangelogEntryDto extends createZodDto(changelogEntrySchema.partial()) {}

const locale = (raw: string | undefined): ChangelogLocale => {
  if (!raw || !isChangelogLocale(raw)) throw new NotFoundException("Unknown locale");
  return raw;
};

/** PUBLIC changelog: published entries only, no guard, no tenant context. */
@ApiTags("public-changelog")
@Controller("v1/public/changelog")
export class PublicChangelogController {
  constructor(private readonly changelog: ChangelogService) {}

  @Get("sitemap")
  @ApiOperation({ summary: "Every published entry in every locale (for the sitemap)" })
  sitemap() {
    return this.changelog.listForSitemap();
  }

  @Get(":locale")
  @ApiOperation({ summary: "Published entries for a locale (with fallback), one per change, newest first" })
  list(@Param("locale") raw: string) {
    return this.changelog.listPublic(locale(raw));
  }

  @Get(":locale/:slug")
  @ApiOperation({ summary: "One entry as shown in a locale, with the locales that have their own text" })
  get(@Param("locale") raw: string, @Param("slug") slug: string) {
    return this.changelog.getPublic(locale(raw), slug.slice(0, 100));
  }
}

/**
 * The dashboard's "Novinky" panel. JwtAuthGuard only: the entries and the
 * last-seen time belong to the user, not to a company, so no tenant context.
 */
@ApiTags("changelog")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller("v1/me/changelog")
export class MeChangelogController {
  constructor(private readonly changelog: ChangelogService) {}

  @Get()
  @ApiOperation({ summary: "Latest entries and how many came out since the panel was last opened" })
  latest(@Req() req: TenantScopedRequest, @Query("locale") raw?: string) {
    return this.changelog.latestForUser(req.user!.id, raw && isChangelogLocale(raw) ? raw : "cs");
  }

  @Post("seen")
  @HttpCode(200)
  @ApiOperation({ summary: "Mark everything published so far as seen" })
  seen(@Req() req: TenantScopedRequest) {
    return this.changelog.markSeen(req.user!.id);
  }
}

/** Changelog management for Billanta staff (`PLATFORM_ADMIN_EMAILS`). */
@ApiTags("admin-changelog")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PlatformAdminGuard)
@Controller("v1/admin/changelog")
export class AdminChangelogController {
  constructor(private readonly changelog: ChangelogService) {}

  @Get()
  list() {
    return this.changelog.listAll();
  }

  @Get(":id")
  get(@Param("id", ParseUUIDPipe) id: string) {
    return this.changelog.get(id);
  }

  @Post()
  create(@Body() dto: CreateChangelogEntryDto) {
    return this.changelog.create(dto);
  }

  @Patch(":id")
  update(@Param("id", ParseUUIDPipe) id: string, @Body() dto: UpdateChangelogEntryDto) {
    return this.changelog.update(id, dto);
  }

  @Post(":id/publish")
  @HttpCode(200)
  @ApiOperation({ summary: "Publish; the first published row of a change is posted to Discord when the webhook is set" })
  publish(@Param("id", ParseUUIDPipe) id: string) {
    return this.changelog.publish(id);
  }

  @Post(":id/unpublish")
  @HttpCode(200)
  unpublish(@Param("id", ParseUUIDPipe) id: string) {
    return this.changelog.unpublish(id);
  }

  @Delete(":id")
  remove(@Param("id", ParseUUIDPipe) id: string) {
    return this.changelog.remove(id);
  }
}
