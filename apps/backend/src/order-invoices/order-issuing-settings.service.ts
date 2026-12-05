import { BadRequestException, ForbiddenException, Injectable, Optional } from "@nestjs/common";
import { and, count, eq, gte } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "../../drizzle/schema";
import { AuditService } from "../audit/audit.service";
import { assertStepUp, stepUpChange } from "../auth/step-up";
import { pragueDayStart } from "../public-profiles/profile-orders.util";
import type { AuthenticatedUser } from "../tenancy/tenant-context.middleware";
import { tenantHomeCurrencyOf } from "../tenants/home-currency";
import { DEFAULT_DAILY_LIMIT, DEFAULT_MAX_AMOUNT, MAX_AMOUNT_CEILING, effectiveMaxAmount } from "./order-issuing";

type TenantDb = PostgresJsDatabase<typeof schema>;

/** Order invoices issued since midnight in Prague, across all apps and keys (RLS keeps it to this company). */
export async function issuedOrderInvoicesToday(db: TenantDb, now = new Date()): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(schema.orderInvoices)
    .where(and(eq(schema.orderInvoices.issued, true), gte(schema.orderInvoices.createdAt, pragueDayStart(now))));
  return Number(row?.n ?? 0);
}

export interface OrderIssuingInput {
  enabled: boolean;
  daily_limit: number;
  max_amount: number | null;
}

/**
 * The company's switch for issuing order invoices without a click
 * (order-issuing.ts). Turning it on or raising a limit widens what a
 * connected app may do on its own, so it needs an owner or admin and a
 * fresh step-up; turning it off or lowering a limit never does.
 */
@Injectable()
export class OrderIssuingSettingsService {
  constructor(@Optional() private readonly audit?: AuditService) {}

  async get(db: TenantDb, tenantId: string) {
    const [tenant] = await db
      .select({
        country: schema.tenants.country,
        enabledAt: schema.tenants.orderIssuingEnabledAt,
        enabledBy: schema.tenants.orderIssuingEnabledBy,
        dailyLimit: schema.tenants.orderIssuingDailyLimit,
        maxAmount: schema.tenants.orderIssuingMaxAmount,
      })
      .from(schema.tenants)
      .where(eq(schema.tenants.id, tenantId))
      .limit(1);
    const home = tenantHomeCurrencyOf(tenant);
    let enabledByName: string | null = null;
    if (tenant?.enabledBy) {
      const [user] = await db.select({ name: schema.users.name, email: schema.users.email }).from(schema.users).where(eq(schema.users.id, tenant.enabledBy)).limit(1);
      enabledByName = user?.name || user?.email || null;
    }
    return {
      enabled: !!tenant?.enabledAt,
      enabledAt: tenant?.enabledAt ?? null,
      enabledByName,
      dailyLimit: tenant?.dailyLimit ?? DEFAULT_DAILY_LIMIT,
      maxAmount: effectiveMaxAmount(tenant?.maxAmount, home),
      maxAmountIsDefault: tenant?.maxAmount == null,
      defaultMaxAmount: DEFAULT_MAX_AMOUNT[home],
      homeCurrency: home,
      issuedToday: await issuedOrderInvoicesToday(db),
    };
  }

  async update(db: TenantDb, user: AuthenticatedUser, input: OrderIssuingInput) {
    if (user.apiKey || (user.role !== "owner" && user.role !== "admin")) throw new ForbiddenException("owner_or_admin_required");
    const before = await this.get(db, user.tenantId);
    const home = before.homeCurrency;
    if (input.max_amount !== null && input.max_amount > MAX_AMOUNT_CEILING[home]) throw new BadRequestException("max_amount_too_high");

    const newMax = input.max_amount ?? DEFAULT_MAX_AMOUNT[home];
    const widens =
      (input.enabled && !before.enabled) || (input.enabled && (input.daily_limit > before.dailyLimit || newMax > before.maxAmount));
    const stepUp = widens ? assertStepUp(user) : null;

    const now = new Date();
    await db
      .update(schema.tenants)
      .set({
        orderIssuingEnabledAt: input.enabled ? (before.enabledAt ?? now) : null,
        // Whoever widened it last answers for it: invoices are issued in their name.
        orderIssuingEnabledBy: input.enabled ? (widens || !before.enabled ? user.id : undefined) : null,
        orderIssuingDailyLimit: input.daily_limit,
        orderIssuingMaxAmount: input.max_amount === null ? null : input.max_amount.toFixed(2),
        updatedAt: now,
      })
      .where(eq(schema.tenants.id, user.tenantId));

    const changes = [
      ...(before.enabled !== input.enabled ? [{ field: "orderIssuing", from: before.enabled, to: input.enabled }] : []),
      ...(before.dailyLimit !== input.daily_limit ? [{ field: "orderIssuingDailyLimit", from: before.dailyLimit, to: input.daily_limit }] : []),
      ...(before.maxAmount !== newMax || before.maxAmountIsDefault !== (input.max_amount === null)
        ? [{ field: "orderIssuingMaxAmount", from: before.maxAmountIsDefault ? null : before.maxAmount, to: input.max_amount }]
        : []),
      ...(stepUp ? [stepUpChange(stepUp)] : []),
    ];
    if (changes.length) {
      await this.audit?.record(db, user.tenantId, { entityType: "tenant", entityId: user.tenantId, entityLabel: null, action: "order_issuing_changed", changes });
    }
    return this.get(db, user.tenantId);
  }
}
