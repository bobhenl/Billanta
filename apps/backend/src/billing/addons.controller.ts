import { Body, Controller, Get, Post, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { createZodDto } from "nestjs-zod";
import { z } from "zod";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import type { TenantScopedRequest } from "../tenancy/tenant-context.middleware";
import { AddonsService } from "./addons.service";
import { EXTRA_PLAN_CURRENCIES } from "./plan-currencies";
import { MAX_ADDON_QUANTITY, MAX_PACK_QUANTITY, PACK_KEYS, RECURRING_ADDON_KEYS, type PackKey, type RecurringAddonKey } from "./plans";

const pack = z.enum(PACK_KEYS as [PackKey, ...PackKey[]]);
const addon = z.enum(RECURRING_ADDON_KEYS as [RecurringAddonKey, ...RecurringAddonKey[]]);
const packQuantity = z.number().int().min(1).max(MAX_PACK_QUANTITY).default(1);

export class PackCheckoutDto extends createZodDto(
  z.object({
    pack,
    quantity: packQuantity,
    currency: z.enum(["CZK", "EUR", ...EXTRA_PLAN_CURRENCIES]).default("CZK"),
    locale: z.string().regex(/^[a-z]{2}$/).optional(),
  }),
) {}
export class PackTransferDto extends createZodDto(z.object({ pack, quantity: packQuantity })) {}
// 0 removes the add-on from the subscription.
export class CardAddonDto extends createZodDto(z.object({ addon, quantity: z.number().int().min(0).max(MAX_ADDON_QUANTITY) })) {}
export class AddonTransferDto extends createZodDto(
  z.object({
    addon,
    quantity: z.number().int().min(1).max(MAX_ADDON_QUANTITY).default(1),
    months: z.union([z.literal(1), z.literal(12)]).default(1),
  }),
) {}

/**
 * Packs and recurring add-ons. Tenant-scoped, and `v1/billing` is an admin
 * prefix in the role guard, so only owners and admins buy; every member can
 * read the balances.
 */
@ApiTags("billing")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller("v1/billing/addons")
export class AddonsController {
  constructor(private readonly addons: AddonsService) {}

  @Get()
  @ApiOperation({ summary: "Pack and add-on prices, balances, active add-ons and how they can be paid" })
  status(@Req() req: TenantScopedRequest) {
    return this.addons.status(req.tenantDb!, req.user!.tenantId);
  }

  @Post("packs/checkout")
  @ApiOperation({ summary: "Stripe Checkout URL for packs paid by card; credited when paid" })
  packCheckout(@Req() req: TenantScopedRequest, @Body() dto: PackCheckoutDto) {
    return this.addons.packCheckout(req.tenantDb!, req.user!.tenantId, req.user!.email, dto);
  }

  @Post("packs/bank-transfer")
  @ApiOperation({ summary: "Issue a proforma for packs paid by bank transfer; credited when the payment arrives" })
  packTransfer(@Req() req: TenantScopedRequest, @Body() dto: PackTransferDto) {
    return this.addons.packTransfer(req.tenantDb!, req.user!.tenantId, req.user!.id, dto.pack, dto.quantity);
  }

  @Post("recurring/card")
  @ApiOperation({ summary: "Set how many units of a recurring add-on the card subscription carries (0 cancels)" })
  setCardAddon(@Req() req: TenantScopedRequest, @Body() dto: CardAddonDto) {
    return this.addons.setCardAddon(req.tenantDb!, req.user!.tenantId, dto.addon, dto.quantity);
  }

  @Post("recurring/bank-transfer")
  @ApiOperation({ summary: "Issue a proforma for a month or a year of a recurring add-on" })
  addonTransfer(@Req() req: TenantScopedRequest, @Body() dto: AddonTransferDto) {
    return this.addons.addonTransfer(req.tenantDb!, req.user!.tenantId, req.user!.id, dto.addon, dto.quantity, dto.months);
  }
}
