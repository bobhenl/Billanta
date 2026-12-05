import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { TwoFactorGuard } from "../auth/two-factor.guard";
import { RequirePlan } from "../billing/plan.guard";
import type { TenantScopedRequest } from "../tenancy/tenant-context.middleware";
import { CompleteAllegroDto, ConnectKeysDto, StartAllegroDto, UpdateConnectionDto } from "./marketplaces.dto";
import { MarketplacesService } from "./marketplaces.service";

/**
 * Settings → Marketplaces. Writes are owner/admin only (`v1/marketplaces` is
 * in ADMIN_PREFIXES); reads never include credentials.
 */
@ApiTags("marketplaces")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller("v1/marketplaces")
export class MarketplacesController {
  constructor(private readonly service: MarketplacesService) {}

  @Get()
  @ApiOperation({ summary: "Marketplaces this server offers and the company's connections" })
  overview(@Req() req: TenantScopedRequest) {
    return this.service.overview(req.tenantDb!);
  }

  @Get("invoice/:invoiceId")
  @ApiOperation({ summary: "The marketplace order an invoice was made from, or null" })
  forInvoice(@Req() req: TenantScopedRequest, @Param("invoiceId", ParseUUIDPipe) invoiceId: string) {
    return this.service.forInvoice(req.tenantDb!, invoiceId);
  }

  @Get(":id/orders")
  @ApiOperation({ summary: "The last 50 orders seen on a connection and what became of them" })
  orders(@Req() req: TenantScopedRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.service.recentOrders(req.tenantDb!, id);
  }

  @Post("allegro/authorize")
  @UseGuards(TwoFactorGuard)
  @RequirePlan("marketplace_sync")
  @ApiOperation({ summary: "Start connecting an Allegro account; returns the Allegro URL to send the user to" })
  startAllegro(@Req() req: TenantScopedRequest, @Body() dto: StartAllegroDto) {
    return this.service.startAllegro(req.tenantDb!, req.user!.tenantId, dto);
  }

  @Post("allegro/complete")
  @UseGuards(TwoFactorGuard)
  @RequirePlan("marketplace_sync")
  @ApiOperation({ summary: "Finish connecting Allegro with the code it returned" })
  completeAllegro(@Req() req: TenantScopedRequest, @Body() dto: CompleteAllegroDto) {
    return this.service.completeAllegro(req.tenantDb!, dto);
  }

  @Post("connect")
  @UseGuards(TwoFactorGuard)
  @RequirePlan("marketplace_sync")
  @ApiOperation({ summary: "Connect Kaufland or eMAG with the seller's API keys (checked before saving)" })
  connect(@Req() req: TenantScopedRequest, @Body() dto: ConnectKeysDto) {
    return this.service.connectWithKeys(req.tenantDb!, req.user!.tenantId, dto);
  }

  @Patch(":id")
  @UseGuards(TwoFactorGuard)
  @ApiOperation({ summary: "Rename, pause, set OSS, or turn auto-issue on or off with its daily cap" })
  update(@Req() req: TenantScopedRequest, @Param("id", ParseUUIDPipe) id: string, @Body() dto: UpdateConnectionDto) {
    return this.service.update(req.tenantDb!, id, { id: req.user!.id, role: req.user!.role }, dto);
  }

  @Delete(":id")
  @HttpCode(204)
  @ApiOperation({ summary: "Disconnect and forget the credentials; the order records stay" })
  async remove(@Req() req: TenantScopedRequest, @Param("id", ParseUUIDPipe) id: string) {
    await this.service.remove(req.tenantDb!, id);
  }

  @Post(":id/sync")
  @RequirePlan("marketplace_sync")
  @ApiOperation({ summary: "Fetch new paid orders now and upload pending invoices" })
  sync(@Req() req: TenantScopedRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.service.syncNow(req.tenantDb!, req.user!.tenantId, id);
  }
}
