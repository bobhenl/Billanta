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
  CUSTOMERS_CHUNK,
  CUSTOMERS_MAX,
  parseCustomerQuery,
  planStats,
  queryCustomers,
  revenueByMonth,
  revenueRange,
  signupWeeks,
  toCustomerDto,
  toOverviewDto,
  type AdminCustomerDto,
  type AdminOverviewDto,
  type CompanyRow,
  type CustomerQuery,
  type CustomersPageDto,
  type PlanRow,
  type SaleRow,
} from "./platform-insights";

/** Read-only and cross-company on purpose: every read goes through the 0147 functions, never a tenant table from the pool. */
@Injectable()
export class PlatformInsightsService {
  constructor(private readonly dbService: DbService) {}

  async overview(weeks: number, now = new Date()): Promise<AdminOverviewDto> {
    const db = this.dbService.db;
    const range = revenueRange(now);
    const from = range.from.toISOString();
    const to = range.to.toISOString();
    const [counts, plans, sales, paddleSales] = await Promise.all([
      db.execute<{ overview: unknown }>(sql`SELECT platform_admin_overview(${weeks}, 12) AS overview`),
      db.execute<PlanRow>(sql`SELECT * FROM platform_admin_plan_rows()`),
      // The function the EC Sales List already reads (0140); only source, date, currency and amount are added up here.
      db.execute<SaleRow>(
        sql`SELECT source, paid_at, currency, amount_minor FROM platform_ec_sales_list(${from}::timestamptz, ${to}::timestamptz)`,
      ),
      // Paddle is the merchant of record, so its sales have their own function (0153), outside the EC Sales List.
      db.execute<SaleRow>(sql`SELECT source, paid_at, currency, amount_minor FROM platform_paddle_sales(${from}::timestamptz, ${to}::timestamptz)`),
    ]);
    return toOverviewDto(counts[0]?.overview, planStats([...plans], now), now, weeks, revenueByMonth([...sales, ...paddleSales]));
  }

  /** Every company through 0147's function, CUSTOMERS_CHUNK at a time (its own cap), up to CUSTOMERS_MAX. */
  private async allCustomers(now: Date): Promise<{ rows: AdminCustomerDto[]; truncated: boolean }> {
    const out: AdminCustomerDto[] = [];
    for (let offset = 0; offset < CUSTOMERS_MAX; offset += CUSTOMERS_CHUNK) {
      const rows = await this.dbService.db.execute<CompanyRow>(sql`SELECT * FROM platform_admin_companies(${CUSTOMERS_CHUNK}, ${offset})`);
      out.push(...[...rows].map((r) => toCustomerDto(r, now)));
      if (rows.length < CUSTOMERS_CHUNK) return { rows: out, truncated: false };
    }
    return { rows: out, truncated: true };
  }

  async customers(query: CustomerQuery, now = new Date()): Promise<CustomersPageDto> {
    const { rows, truncated } = await this.allCustomers(now);
    return queryCustomers(rows, query, now, truncated);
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
  overview(@Req() req: TenantScopedRequest, @Query("weeks") weeks?: string) {
    this.gate(req, "overview");
    return this.insights.overview(signupWeeks(weeks));
  }

  /** ?page, ?sort, ?dir, ?q, ?filter, ?plan, ?country; see parseCustomerQuery for what each accepts. */
  @Get("customers")
  customers(@Req() req: TenantScopedRequest, @Query() raw: Record<string, unknown> = {}) {
    const query = parseCustomerQuery(raw);
    // The search term is left out of the log: it may be a name or an address.
    this.gate(req, `customers page ${query.page}${query.q ? " (search)" : ""}`);
    return this.insights.customers(query);
  }
}
