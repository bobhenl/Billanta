import { Injectable, Logger } from "@nestjs/common";
import { Cron, CronExpression } from "@nestjs/schedule";
import { sql } from "drizzle-orm";
import * as schema from "../../drizzle/schema";
import { loadPlanSummary } from "../billing/plan.guard";
import { planAllows } from "../billing/plan-access";
import { DbService } from "../db/db.service";
import { drizzleTx } from "../db/drizzle-tx";
import { MarketplacesService } from "./marketplaces.service";

/**
 * Every 30 minutes, new paid orders of every connected marketplace. Same
 * cross-tenant pattern as BankSyncCron: `list_marketplace_tenant_ids()` for
 * the ids, then one RLS-scoped transaction per company.
 */
@Injectable()
export class MarketplaceSyncCron {
  private readonly logger = new Logger(MarketplaceSyncCron.name);

  constructor(
    private readonly dbService: DbService,
    private readonly marketplaces: MarketplacesService,
  ) {}

  @Cron(CronExpression.EVERY_30_MINUTES)
  async run(): Promise<void> {
    const rows = await this.dbService.db.execute<{ tenant_id: string }>(sql`SELECT * FROM list_marketplace_tenant_ids() AS t(tenant_id)`);
    let synced = 0;
    for (const { tenant_id: tenantId } of rows) {
      try {
        await this.dbService.sql.begin(async (tx) => {
          await tx`SELECT set_config('app.current_tenant_id', ${tenantId}, true)`;
          const db = drizzleTx(tx, schema);
          // Back on the free plan the connections stay, they just stop pulling.
          const plan = await loadPlanSummary(db, tenantId);
          if (plan && !planAllows(plan, "marketplace_sync")) return;
          synced += await this.marketplaces.syncAllForTenant(db, tenantId);
        });
      } catch (err) {
        this.logger.error(`marketplace sync sweep failed for tenant ${tenantId}: ${(err as Error).message}`);
      }
    }
    if (synced > 0) this.logger.log(`marketplace sync sweep: ${synced} connection(s) synced`);
  }
}
