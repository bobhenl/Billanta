import {
  BadRequestException,
  Controller,
  Get,
  Injectable,
  Logger,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { sql } from "drizzle-orm";
import type { Response } from "express";
import { getCnbRate } from "../exports/cnb-rates";
import { ecSalesList, ecSalesListCsv, monthRange, type PlatformSale } from "./ec-sales-list";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { DbService } from "../db/db.service";
import { NotificationsService } from "../notifications/notifications.service";
import { PlatformAdminGuard } from "../partners/platform-admin.guard";
import type { TenantScopedRequest } from "../tenancy/tenant-context.middleware";
import { planPaidMessage } from "./billing-messages";
import { isPaidPlan } from "./plans";
import { TenantBillingRepository } from "./tenant-billing.repository";
import { last12Months, worldwideRevenueChf } from "./worldwide-revenue";

/**
 * Proformas across all companies. Companies are tenants, so both the list
 * and the "paid" switch go through SECURITY DEFINER functions (migration
 * 0051) rather than reading `platform_proformas` from the pool.
 */
@Injectable()
export class AdminBillingService {
  private readonly logger = new Logger(AdminBillingService.name);

  constructor(
    private readonly dbService: DbService,
    private readonly notifications: NotificationsService,
    private readonly tenantBilling: TenantBillingRepository,
  ) {}

  list(status: string | undefined) {
    const s = status === "pending" || status === "paid" || status === "canceled" ? status : null;
    return this.dbService.db.execute(sql`SELECT * FROM list_platform_proformas(${s})`);
  }

  async markPaid(id: string, adminEmail: string) {
    const rows = await this.dbService.db.execute<{
      result: string;
      tenant_id: string | null;
      kind: string | null;
      plan: string | null;
      item: string | null;
      prepaid_until: string | null;
    }>(sql`SELECT * FROM mark_platform_proforma_paid(${id}::uuid, ${adminEmail})`);
    const r = rows[0];
    if (!r || r.result === "not_found") throw new NotFoundException("proforma_not_found");
    if (r.result !== "paid" || !r.tenant_id) throw new BadRequestException("proforma_not_pending");
    const tenantId = r.tenant_id;
    const until = r.prepaid_until ? String(r.prepaid_until).slice(0, 10) : null;
    // Packs and add-ons are credited by the function itself; they earn no referral reward and send no plan notice.
    if (r.kind === "pack" || r.kind === "addon") {
      this.logger.log(`proforma ${id} marked paid by a platform admin; tenant ${tenantId} got ${r.kind} ${r.item}${until ? ` until ${until}` : ""}`);
      return { id, tenantId, kind: r.kind, item: r.item, plan: null, prepaidUntil: until };
    }
    if (!r.plan || !until) throw new BadRequestException("proforma_not_pending");
    this.logger.log(`proforma ${id} marked paid by a platform admin; tenant ${tenantId} prepaid ${r.plan} until ${until}`);

    let locale: string | null = null;
    const proforma = await this.dbService.sql.begin(async (tx) => {
      await tx`SELECT set_config('app.current_tenant_id', ${tenantId}, true)`;
      const [t] = await tx<{ default_locale: string | null }[]>`SELECT default_locale FROM tenants WHERE id = ${tenantId}`;
      locale = t?.default_locale ?? null;
      const [p] = await tx<{ amount_minor: number; currency: string; months: number }[]>`
        SELECT amount_minor, currency, months FROM platform_proformas WHERE id = ${id}`;
      return p;
    });
    // A bank transfer counts towards the inviter's reward like a card payment:
    // a month waits for the next one, a prepaid year for the refund window.
    if (proforma && (proforma.currency === "CZK" || proforma.currency === "EUR")) {
      await this.tenantBilling.recordReferralPayment(tenantId, {
        amountMinor: Number(proforma.amount_minor),
        currency: proforma.currency,
        longPeriod: Number(proforma.months) > 1,
      });
    }
    if (isPaidPlan(r.plan)) {
      await this.notifications.deliverBilling(tenantId, planPaidMessage(locale, r.plan, until)).catch((err: Error) => {
        this.logger.warn(`plan-paid notice for tenant ${tenantId} failed: ${err.message}`);
      });
    }
    return { id, tenantId, kind: "plan", item: null, plan: r.plan, prepaidUntil: until };
  }

  /** The souhrnné hlášení lines for `month` (YYYY-MM), from card invoices and paid proformas of every company. */
  async ecSalesList(month: string | undefined) {
    const range = monthRange(month);
    if (!range) throw new BadRequestException("invalid_month");
    // Cross-company on purpose; why the function itself is not narrowed further: migration 0144.
    const sales = await this.dbService.db.execute<PlatformSale>(
      sql`SELECT * FROM platform_ec_sales_list(${range.from.toISOString()}::timestamptz, ${range.to.toISOString()}::timestamptz)`,
    );
    return { month: month!, ...(await ecSalesList([...sales], (currency, date) => getCnbRate(currency, date))) };
  }

  /** Billanta's own sales of the last 12 months in CHF, for the Swiss VAT threshold (worldwide-revenue.ts). */
  async worldwideRevenue(now = new Date()) {
    const range = last12Months(now);
    // Same cross-company function as the EC Sales List: it returns every paid platform sale, not only EU ones.
    const sales = await this.dbService.db.execute<PlatformSale>(
      sql`SELECT * FROM platform_ec_sales_list(${range.from.toISOString()}::timestamptz, ${range.to.toISOString()}::timestamptz)`,
    );
    return worldwideRevenueChf([...sales], range, (currency, date) => getCnbRate(currency, date));
  }
}

/** Billanta staff confirm bank transfers here (`PLATFORM_ADMIN_EMAILS`). */
@ApiTags("admin-billing")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PlatformAdminGuard)
@Controller("v1/admin/billing/proformas")
export class AdminBillingController {
  constructor(private readonly adminBilling: AdminBillingService) {}

  @Get()
  @ApiOperation({ summary: "Proformas of all companies, newest first (optional ?status=pending|paid|canceled)" })
  list(@Query("status") status?: string) {
    return this.adminBilling.list(status);
  }

  @Post(":id/mark-paid")
  @ApiOperation({ summary: "Record the bank transfer as received and start (or extend) the prepaid plan" })
  markPaid(@Param("id", ParseUUIDPipe) id: string, @Req() req: TenantScopedRequest) {
    return this.adminBilling.markPaid(id, req.user!.email!);
  }
}

/** Souhrnné hlášení of Billanta's own sales to companies in other EU states, for Billanta staff only. */
@ApiTags("admin-billing")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PlatformAdminGuard)
@Controller("v1/admin/billing/ec-sales-list")
export class AdminEcSalesListController {
  constructor(private readonly adminBilling: AdminBillingService) {}

  @Get()
  @ApiOperation({ summary: "EC Sales List lines for ?month=YYYY-MM (JSON, or CSV with ?format=csv); sales it can't place are listed as issues" })
  async get(@Query("month") month: string | undefined, @Query("format") format: string | undefined, @Res() res: Response) {
    const result = await this.adminBilling.ecSalesList(month);
    if (format === "csv") {
      res.set({ "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="souhrnne-hlaseni-${result.month}.csv"` });
      res.send(ecSalesListCsv(result.month, result));
      return;
    }
    res.json(result);
  }
}

/** The Swiss VAT watch: worldwide platform revenue over the last 12 months in CHF, for Billanta staff only. */
@ApiTags("admin-billing")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PlatformAdminGuard)
@Controller("v1/admin/billing/worldwide-revenue")
export class AdminWorldwideRevenueController {
  constructor(private readonly adminBilling: AdminBillingService) {}

  @Get()
  @ApiOperation({ summary: "Platform revenue of the last 12 months in CHF against the Swiss CHF 100,000 worldwide VAT threshold (estimate)" })
  get() {
    return this.adminBilling.worldwideRevenue();
  }
}
