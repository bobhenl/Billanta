import { Module } from "@nestjs/common";
import { InvoicesModule } from "../invoices/invoices.module";
import { MarketplaceSyncCron } from "./marketplace-sync.cron";
import { MarketplacesController } from "./marketplaces.controller";
import { MarketplacesService } from "./marketplaces.service";

// InvoicesModule for the real issue() and PDF, so auto-issue numbers and
// renders invoices exactly like the Issue button.
@Module({
  imports: [InvoicesModule],
  controllers: [MarketplacesController],
  providers: [MarketplacesService, MarketplaceSyncCron],
})
export class MarketplacesModule {}
