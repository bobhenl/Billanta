import { Body, Controller, Get, Post, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { createZodDto } from "nestjs-zod";
import { z } from "zod";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import type { TenantScopedRequest } from "../tenancy/tenant-context.middleware";
import { EXTRA_PLAN_CURRENCIES } from "./plan-currencies";
import { SubscriptionService } from "./subscription.service";

const plan = z.enum(["start", "plus", "business"]);
const locale = z.enum(["cs", "sk", "en"]).optional();

export class CheckoutDto extends createZodDto(
  z.object({
    plan,
    interval: z.enum(["month", "year"]),
    // The extra currencies pass validation; the service refuses them while PLAN_EXTRA_CURRENCIES is off.
    currency: z.enum(["CZK", "EUR", ...EXTRA_PLAN_CURRENCIES]).default("CZK"),
    locale,
    // One period paid by card without a subscription (Paddle one-time price).
    once: z.boolean().optional(),
  }),
) {}
export class IntervalDto extends createZodDto(z.object({ interval: z.enum(["month", "year"]) })) {}
export class PortalDto extends createZodDto(z.object({ locale })) {}
export class TrialCardConfirmDto extends createZodDto(z.object({ sessionId: z.string().regex(/^cs_[A-Za-z0-9_]+$/).max(255) })) {}
// Without `months` it is a year, as before monthly transfers existed.
export class BankTransferDto extends createZodDto(z.object({ plan, months: z.union([z.literal(1), z.literal(12)]).default(12) })) {}

/**
 * The company's plan and how it pays for it. Tenant-scoped
 * (`TenantContextMiddleware`), and `v1/billing` is an admin prefix in the
 * role guard, so only owners and admins start a payment. Reads are open to
 * every member.
 */
@ApiTags("billing")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller("v1/billing/subscription")
export class SubscriptionController {
  constructor(private readonly subscriptions: SubscriptionService) {}

  @Get()
  @ApiOperation({ summary: "Effective plan (trial, prepaid, subscription), prices, payment options and proformas" })
  status(@Req() req: TenantScopedRequest) {
    return this.subscriptions.status(req.tenantDb!, req.user!.tenantId);
  }

  @Post("checkout")
  @ApiOperation({ summary: "Stripe Checkout URL for a monthly or yearly subscription" })
  checkout(@Req() req: TenantScopedRequest, @Body() dto: CheckoutDto) {
    return this.subscriptions.checkout(req.tenantDb!, req.user!.tenantId, req.user!.email, dto);
  }

  @Post("trial-card")
  @ApiOperation({ summary: "Stripe Checkout (setup mode) to save a card for the longer trial; nothing is charged" })
  trialCard(@Req() req: TenantScopedRequest, @Body() dto: PortalDto) {
    return this.subscriptions.trialCard(req.tenantDb!, req.user!.tenantId, req.user!.email, dto.locale);
  }

  @Post("trial-card/confirm")
  @ApiOperation({ summary: "Extend the trial with the card saved in the setup Checkout" })
  confirmTrialCard(@Req() req: TenantScopedRequest, @Body() dto: TrialCardConfirmDto) {
    return this.subscriptions.confirmTrialCard(req.tenantDb!, req.user!.tenantId, dto.sessionId);
  }

  @Post("portal")
  @ApiOperation({ summary: "Stripe Customer Portal URL (payment method, invoices, cancellation)" })
  portal(@Req() req: TenantScopedRequest, @Body() dto: PortalDto) {
    return this.subscriptions.portal(req.tenantDb!, req.user!.tenantId, dto.locale);
  }

  @Post("cancel")
  @ApiOperation({ summary: "Stop the card subscription from renewing; the plan runs to the end of the paid period" })
  cancel(@Req() req: TenantScopedRequest) {
    return this.subscriptions.setCancelAtPeriodEnd(req.tenantDb!, req.user!.tenantId, true);
  }

  @Post("resume")
  @ApiOperation({ summary: "Take back a pending cancellation, so the subscription renews again" })
  resume(@Req() req: TenantScopedRequest) {
    return this.subscriptions.setCancelAtPeriodEnd(req.tenantDb!, req.user!.tenantId, false);
  }

  @Post("interval")
  @ApiOperation({ summary: "Switch the card subscription between monthly and yearly billing" })
  changeInterval(@Req() req: TenantScopedRequest, @Body() dto: IntervalDto) {
    return this.subscriptions.changeInterval(req.tenantDb!, req.user!.tenantId, dto.interval);
  }

  @Post("bank-transfer")
  @ApiOperation({ summary: "Issue a proforma for a month or a year of a plan, paid by bank transfer (QR Platba)" })
  bankTransfer(@Req() req: TenantScopedRequest, @Body() dto: BankTransferDto) {
    return this.subscriptions.requestProforma(req.tenantDb!, req.user!.tenantId, req.user!.id, dto.plan, dto.months);
  }
}
