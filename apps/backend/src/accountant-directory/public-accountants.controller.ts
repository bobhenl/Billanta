import { Body, Controller, Get, Header, Param, ParseUUIDPipe, Patch, Query, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { assertStepUp } from "../auth/step-up";
import { PUBLIC_LIST } from "../common/cache-control";
import { HiddenPlatformAdminGuard } from "../partners/platform-admin.guard";
import type { TenantScopedRequest } from "../tenancy/tenant-context.middleware";
import { AccountantDirectoryService } from "./accountant-directory.service";
import { ReviewListingDto, ReviewPartnerDto } from "./dto";

/** PUBLIC accountant directory behind /accountants. No JWT, no tenant context. */
@ApiTags("public-accountants")
@Controller("v1/public/accountants")
export class PublicAccountantsController {
  constructor(private readonly directory: AccountantDirectoryService) {}

  @Get()
  @Header("Cache-Control", PUBLIC_LIST)
  @ApiOperation({ summary: "Approved accountant listings (`?region=CZ-64`, `?service=vat`)" })
  list(@Query("region") region?: string, @Query("service") service?: string, @Query("country") country?: string) {
    return this.directory.listPublic({ region, service, country });
  }
}

/**
 * Review queue for Billanta staff (`PLATFORM_ADMIN_EMAILS`): nothing is
 * listed before approval. Anyone else gets a 404, and every decision needs
 * a fresh step-up, since it puts a company on a public page.
 */
@ApiTags("admin-accountants")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, HiddenPlatformAdminGuard)
@Controller("v1/admin/accountants")
export class AdminAccountantsController {
  constructor(private readonly directory: AccountantDirectoryService) {}

  @Get()
  @ApiOperation({ summary: "Listings with company name and IČO (`?status=pending`)" })
  list(@Query("status") status?: string) {
    return this.directory.listForReview(status);
  }

  // Declared before ":id" so "partner" is never parsed as a listing id.
  @Patch("partner/:tenantId")
  @ApiOperation({ summary: "Approve, reject or revoke a company's accountant partner tier (approving needs an approved listing)" })
  reviewPartner(@Req() req: TenantScopedRequest, @Param("tenantId", ParseUUIDPipe) tenantId: string, @Body() dto: ReviewPartnerDto) {
    assertStepUp(req.user);
    return this.directory.reviewPartner(tenantId, dto.status, dto.note, req.user!.id);
  }

  @Patch(":id")
  @ApiOperation({ summary: "Approve or reject one listing, optionally with its partner request (409 listing_changed if it was edited meanwhile)" })
  review(@Req() req: TenantScopedRequest, @Param("id", ParseUUIDPipe) id: string, @Body() dto: ReviewListingDto) {
    assertStepUp(req.user);
    return this.directory.review(id, dto.status, dto.note, dto.updatedAt, dto.partner === true, req.user!.id);
  }
}
