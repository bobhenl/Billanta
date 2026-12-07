import { Controller, Get, HttpException, HttpStatus, Injectable, Logger, Query, Req, UseGuards } from "@nestjs/common";
import { ApiExcludeController } from "@nestjs/swagger";
import { sql } from "drizzle-orm";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { assertStepUp } from "../auth/step-up";
import { DbService } from "../db/db.service";
import { SlidingWindowLimiter } from "../guest-invoices/guest-limits";
import { HiddenPlatformAdminGuard } from "../partners/platform-admin.guard";
import type { TenantScopedRequest } from "../tenancy/tenant-context.middleware";
import {
  CUSTOMERS_PAGE_SIZE,
  pageNumber,
  planStats,
  toCustomerDto,
  toOverviewDto,
  type AdminCustomerDto,
  type AdminOverviewDto,
  type CompanyRow,
  type PlanRow,
} from "./platform-insights";

/** Read-only and cross-company on purpose: every read goes through the 0147 functions, never a tenant table from the pool. */
@Injectable()
export class PlatformInsightsService {
  constructor(private readonly dbService: DbService) {}

  async overview(now = new Date()): Promise<AdminOverviewDto> {
    const db = this.dbService.db;
    const [counts, plans] = await Promise.all([
      db.execute<{ overview: unknown }>(sql`SELECT platform_admin_overview(12, 12) AS overview`),
      db.execute<PlanRow>(sql`SELECT * FROM platform_admin_plan_rows()`),
    ]);
    return toOverviewDto(counts[0]?.overview, planStats([...plans], now), now);
  }

  async customers(page: number, now = new Date()): Promise<{ page: number; pageSize: number; customers: AdminCustomerDto[] }> {
    const rows = await this.dbService.db.execute<CompanyRow>(
      sql`SELECT * FROM platform_admin_companies(${CUSTOMERS_PAGE_SIZE}, ${(page - 1) * CUSTOMERS_PAGE_SIZE})`,
    );
    return { page, pageSize: CUSTOMERS_PAGE_SIZE, customers: [...rows].map((r) => toCustomerDto(r, now)) };
  }
}

/**
 * The owner's customer list and totals. Three locks on top of the sign-in:
 * PlatformAdminGuard (as a 404 for everyone else, so the route does not
 * admit it exists), a step-up from the last few minutes, and a per-person
 * rate limit. There is no platform-wide audit table (audit_log belongs to a
 * company), so each view is logged the way the proforma admin logs its
 * actions.
 */
@ApiExcludeController()
@UseGuards(JwtAuthGuard, HiddenPlatformAdminGuard)
@Controller("v1/admin/insights")
export class PlatformInsightsController {
  private readonly logger = new Logger(PlatformInsightsController.name);
  private readonly limiter = new SlidingWindowLimiter(10 * 60 * 1000, 60);

  constructor(private readonly insights: PlatformInsightsService) {}

  private gate(req: TenantScopedRequest, view: string): void {
    const userId = req.user!.id;
    if (!this.limiter.hit(userId)) throw new HttpException({ error: "rate_limited" }, HttpStatus.TOO_MANY_REQUESTS);
    const method = assertStepUp(req.user);
    this.logger.log(`platform insights: ${view} viewed by user ${userId} (step-up ${method})`);
  }

  @Get("overview")
  overview(@Req() req: TenantScopedRequest) {
    this.gate(req, "overview");
    return this.insights.overview();
  }

  @Get("customers")
  customers(@Req() req: TenantScopedRequest, @Query("page") page?: string) {
    const n = pageNumber(page);
    this.gate(req, `customers page ${n}`);
    return this.insights.customers(n);
  }
}
