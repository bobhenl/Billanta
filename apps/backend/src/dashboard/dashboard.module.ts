import { Module } from "@nestjs/common";
import { DashboardController } from "./dashboard.controller";
import { TaxDeadlineMarksController } from "./tax-deadline-marks.controller";
import { DashboardService } from "./dashboard.service";

@Module({
  controllers: [DashboardController, TaxDeadlineMarksController],
  providers: [DashboardService],
  // The VAT filing reminder reads its activity scan (src/exports/vat-filing-reminders.cron.ts).
  exports: [DashboardService],
})
export class DashboardModule {}
