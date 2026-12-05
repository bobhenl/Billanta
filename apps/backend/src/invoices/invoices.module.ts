import { Module } from "@nestjs/common";
import { AiModule } from "../ai/ai.module";
import { ApiKeysModule } from "../api-keys/api-keys.module";
import { AuthModule } from "../auth/auth.module";
import { CombinedAuthGuard } from "../auth/combined-auth.guard";
import { SubscriptionActiveGuard } from "../billing/require-active-subscription.guard";
import { WelcomeTrialModule } from "../billing/welcome-trial.module";
import { EmailModule } from "../email/email.module";
import { EetModule } from "../eet/eet.module";
import { InvoiceAttachmentsService } from "./invoice-attachments.service";
import { InvoiceImportService } from "./invoice-import.service";
import { InvoicePdfService } from "./invoice-pdf.service";
import { InvoiceRemindersCron } from "./invoice-reminders.cron";
import { InvoiceRemindersRepository } from "./invoice-reminders.repository";
import { InvoicesController } from "./invoices.controller";
import { InvoicesService } from "./invoices.service";
import { VaultEmailQueueController } from "./vault-email-queue.controller";
import { BuyerDetailsService } from "./buyer-details.service";
import { OrderInvoicesService } from "../order-invoices/order-invoices.service";

@Module({
  // EmailModule: InvoicesService.sendInvoice and InvoiceRemindersCron both
  // need EmailService (invoice-emailing / overdue-payment-reminder feature).
  // AuthModule/ApiKeysModule: `CombinedAuthGuard` (public API, wired onto
  // `GET /v1/invoices` and `POST /v1/invoices/drafts` — see
  // invoices.controller.ts) needs both `JwtAuthGuard` (AuthModule) and
  // `ApiKeyAuthGuard` (ApiKeysModule) resolvable through THIS module's own
  // injector, the same reason SubscriptionActiveGuard is re-provided below
  // rather than assumed available globally.
  // AiModule: voice notes from the dashboard become drafts through AiService.suggestInvoice.
  // WelcomeTrialModule: an import that fills in the company's IČO can start the trial.
  // EetModule: a cash payment entered with "Mark as paid" is recorded in EET 2.0.
  imports: [EmailModule, AuthModule, ApiKeysModule, AiModule, WelcomeTrialModule, EetModule],
  // VaultEmailQueueController: e-mails of encrypted documents waiting for a browser's PDF.
  controllers: [InvoicesController, VaultEmailQueueController],
  // SubscriptionActiveGuard (blueprint §5 plan gating) is re-provided
  // directly here — rather than importing the whole BillingModule — since
  // it has no dependencies beyond the request object itself and
  // `@RequireActiveSubscription()` (used on InvoicesController.createDraft)
  // needs it resolvable via this module's own injector.
  //
  // InvoiceRemindersRepository/InvoiceRemindersCron: the daily overdue-
  // reminder digest (see invoice-reminders.cron.ts) — registered as
  // ordinary providers, not a controller; `@nestjs/schedule`'s discovery
  // service picks up the `@Cron`-decorated method regardless of which
  // module the provider lives in, as long as `ScheduleModule.forRoot()` is
  // imported somewhere in the app (see AppModule).
  providers: [
    InvoicesService,
    InvoicePdfService,
    InvoiceAttachmentsService,
    InvoiceImportService,
    SubscriptionActiveGuard,
    InvoiceRemindersRepository,
    InvoiceRemindersCron,
    CombinedAuthGuard,
    BuyerDetailsService,
    // POST /v1/invoices/from-order (Billanta for platforms).
    OrderInvoicesService,
  ],
  // InvoicesService is consumed outside this module by
  // BankReconciliationModule (BankReconciliationService.markPaidFromReconciliation
  // — see bank-reconciliation.module.ts's doc comment for why it imports
  // this whole module rather than re-providing InvoicesService directly).
  exports: [InvoicesService, BuyerDetailsService],
})
export class InvoicesModule {}
