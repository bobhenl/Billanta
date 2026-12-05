import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Req, UploadedFile, UseGuards, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiTags } from "@nestjs/swagger";
import { createZodDto } from "nestjs-zod";
import { z } from "zod";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { assertMayDo } from "../tenancy/permissions";
import type { TenantScopedRequest } from "../tenancy/tenant-context.middleware";
import { PayoutImportsService } from "./payout-imports.service";
import { isPayoutPlatform, PAYOUT_PLATFORMS } from "./platforms";

const MAX_PAYOUT_FILE_BYTES = 5 * 1024 * 1024;

const recordSelfBilledSchema = z.object({
  number: z.string().trim().min(1).max(32),
  issueDate: z.coerce.date().nullish(),
});
class RecordSelfBilledDto extends createZodDto(recordSelfBilledSchema) {}

@ApiTags("payout-imports")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller("v1/payout-imports")
export class PayoutImportsController {
  constructor(private readonly payouts: PayoutImportsService) {}

  @Post()
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: MAX_PAYOUT_FILE_BYTES } }))
  @ApiConsumes("multipart/form-data")
  @ApiBody({
    schema: {
      type: "object",
      properties: { file: { type: "string", format: "binary" }, platform: { type: "string", enum: [...PAYOUT_PLATFORMS] } },
      required: ["file", "platform"],
    },
  })
  @ApiOperation({
    summary: "Import a creator platform's payout export as drafts (?dryRun=1 only previews)",
    description:
      "One income draft (pending_review) and, where the platform charges a commission, one expense (needs review) per month and currency. " +
      "Payments already imported (same platform payment id) are left out. Nothing is issued.",
  })
  upload(@Req() req: TenantScopedRequest, @Query("dryRun") dryRun?: string, @UploadedFile() file?: { buffer: Buffer }, @Body() body?: Record<string, unknown>) {
    if (!file) throw new BadRequestException({ error: "no_file" });
    const platform = body?.platform;
    if (!isPayoutPlatform(platform)) throw new BadRequestException({ error: "payout_import_unknown_platform" });
    if (dryRun === "1" || dryRun === "true") return this.payouts.preview(req.tenantDb!, req.user!.tenantId, platform, file.buffer);
    assertMayDo(req.user, "invoices.create");
    assertMayDo(req.user, "expenses.create");
    return this.payouts.commit(req.tenantDb!, req.user!.tenantId, req.user!.id, platform, file.buffer);
  }

  @Get("pending")
  @ApiOperation({ summary: "Self-billed income drafts still waiting for the platform's invoice number" })
  pending(@Req() req: TenantScopedRequest) {
    return this.payouts.pendingSelfBilled(req.tenantDb!);
  }

  @Post("self-billed/:id")
  @ApiOperation({ summary: "Record a self-billed draft under the platform's invoice number (paid; never numbered by Billanta)" })
  recordSelfBilled(@Req() req: TenantScopedRequest, @Param("id", ParseUUIDPipe) id: string, @Body() dto: RecordSelfBilledDto) {
    assertMayDo(req.user, "invoices.issue");
    return this.payouts.recordSelfBilled(req.tenantDb!, req.user!.tenantId, req.user!.id, id, dto);
  }
}
