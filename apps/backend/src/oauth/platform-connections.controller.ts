import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Put, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { OrderIssuingSettingsService } from "../order-invoices/order-issuing-settings.service";
import type { TenantScopedRequest } from "../tenancy/tenant-context.middleware";
import { OrderIssuingDto } from "./dto/oauth.dto";
import { OAuthService } from "./oauth.service";

/**
 * Settings → Connected apps: the platforms this company connected, and its
 * switch for issuing their order invoices. Dashboard only; a connected app
 * can't see or change its own access.
 */
@ApiTags("platform-connections")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller("v1/platform-connections")
export class PlatformConnectionsController {
  constructor(
    private readonly oauth: OAuthService,
    private readonly orderIssuing: OrderIssuingSettingsService,
  ) {}

  @Get()
  @ApiOperation({ summary: "Connected apps and the order issuing settings" })
  async list(@Req() req: TenantScopedRequest) {
    return {
      apps: await this.oauth.listConnections(req.tenantDb!),
      orderIssuing: await this.orderIssuing.get(req.tenantDb!, req.user!.tenantId),
    };
  }

  @Delete("apps/:id")
  @ApiOperation({ summary: "Disconnect an app: its tokens stop working at once" })
  revoke(@Req() req: TenantScopedRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.oauth.revokeConnection(req.tenantDb!, req.user!, id);
  }

  @Put("order-issuing")
  @ApiOperation({ summary: "Switch order issuing on or off and set its limits (step-up to switch on or raise a limit)" })
  updateOrderIssuing(@Req() req: TenantScopedRequest, @Body() dto: OrderIssuingDto) {
    return this.orderIssuing.update(req.tenantDb!, req.user!, dto);
  }
}
