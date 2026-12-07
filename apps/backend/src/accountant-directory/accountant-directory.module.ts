import { Module } from "@nestjs/common";
import { EmailModule } from "../email/email.module";
import { HiddenPlatformAdminGuard } from "../partners/platform-admin.guard";
import { AccountantDirectoryService } from "./accountant-directory.service";
import { AccountantListingController } from "./accountant-listing.controller";
import { AdminAccountantsController, PublicAccountantsController } from "./public-accountants.controller";

@Module({
  // EmailModule: the applicant hears about the staff decision (review-mail.ts).
  imports: [EmailModule],
  controllers: [AccountantListingController, PublicAccountantsController, AdminAccountantsController],
  providers: [AccountantDirectoryService, HiddenPlatformAdminGuard],
})
export class AccountantDirectoryModule {}
