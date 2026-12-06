import { BadRequestException, Body, Controller, Get, Put, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { createZodDto } from "nestjs-zod";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import type { TenantScopedRequest } from "../tenancy/tenant-context.middleware";
import { daysBefore, loadTaxDeadlineMarks, markableDay, markDoneSchema, muteSchema, setTaxDeadlineDone, setTaxDeadlineMuted } from "./tax-deadline-marks";

class MarkDoneDto extends createZodDto(markDoneSchema) {}
class MuteDto extends createZodDto(muteSchema) {}

/**
 * The company's done marks and muted kinds for the tax-deadline reminder.
 * `v1/tax-deadlines` is outside the permission areas, so reads are open to
 * every member and writes follow the role: viewers can't change them
 * (role-access.guard.spec.ts).
 */
@ApiTags("dashboard")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller("v1/tax-deadlines")
export class TaxDeadlineMarksController {
  @Get("marks")
  @ApiOperation({ summary: "Occurrences marked as paid or filed (kind:YYYY-MM-DD, last 60 days on) and the kinds with reminders turned off" })
  marks(@Req() req: TenantScopedRequest) {
    return loadTaxDeadlineMarks(req.tenantDb!, daysBefore(new Date(), 60));
  }

  @Put("done")
  @ApiOperation({ summary: "Mark one occurrence (kind + due day) as done, or take the mark back" })
  async done(@Req() req: TenantScopedRequest, @Body() body: MarkDoneDto) {
    if (!markableDay(body.date)) throw new BadRequestException("invalid_deadline_date");
    await setTaxDeadlineDone(req.tenantDb!, req.user!.tenantId, req.user!.id, body);
    return { ok: true };
  }

  @Put("muted")
  @ApiOperation({ summary: "Turn reminders of one deadline kind off for the company (e.g. paid by a standing order), or back on" })
  async muted(@Req() req: TenantScopedRequest, @Body() body: MuteDto) {
    await setTaxDeadlineMuted(req.tenantDb!, req.user!.tenantId, req.user!.id, body);
    return { ok: true };
  }
}
