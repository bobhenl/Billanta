import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Request } from "express";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { PlatformAdminGuard } from "../partners/platform-admin.guard";
import { CreateOAuthClientDto, UpdateOAuthClientDto } from "./dto/oauth.dto";
import { OAuthService } from "./oauth.service";

/** Platform apps for Billanta staff (`PLATFORM_ADMIN_EMAILS`). Apps are disabled, never deleted. */
@ApiTags("admin-oauth-clients")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PlatformAdminGuard)
@Controller("v1/admin/oauth-clients")
export class AdminOAuthClientsController {
  constructor(private readonly oauth: OAuthService) {}

  @Get()
  list() {
    return this.oauth.listClients();
  }

  @Post()
  @ApiOperation({ summary: "Register an app; the client secret is in this response only" })
  create(@Body() dto: CreateOAuthClientDto, @Req() req: Request & { user?: { id?: string } }) {
    return this.oauth.createClient(dto, req.user?.id ?? null);
  }

  @Patch(":id")
  update(@Param("id", ParseUUIDPipe) id: string, @Body() dto: UpdateOAuthClientDto) {
    return this.oauth.updateClient(id, dto);
  }

  @Post(":id/secret")
  @ApiOperation({ summary: "Replace the client secret; the old one stops working at once" })
  rotateSecret(@Param("id", ParseUUIDPipe) id: string) {
    return this.oauth.rotateSecret(id);
  }
}
