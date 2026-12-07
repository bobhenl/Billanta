import { Module } from "@nestjs/common";
import { InvoicesModule } from "../invoices/invoices.module";
import { NotificationsModule } from "../notifications/notifications.module";
import { RecurringInvoiceGenerationService } from "./recurring-invoice-generation.service";
import { RecurringInvoicesController } from "./recurring-invoices.controller";
import { RecurringInvoicesService } from "./recurring-invoices.service";

@Module({
  // InvoicesModule: an "issue and e-mail" run uses the normal issue and send path.
  imports: [InvoicesModule, NotificationsModule],
  controllers: [RecurringInvoicesController],
  // RecurringInvoiceGenerationService's `@Cron` handler is only ever
  // triggered by Nest's scheduler (registered globally via
  // `ScheduleModule.forRoot()` in AppModule) — it needs no controller of
  // its own and is never injected elsewhere, but is still provided here so
  // Nest instantiates it (and therefore registers the cron job) at all.
  providers: [RecurringInvoicesService, RecurringInvoiceGenerationService],
})
export class RecurringInvoicesModule {}
