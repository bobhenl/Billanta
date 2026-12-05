import { Module } from "@nestjs/common";
import { ChangelogModule } from "../changelog/changelog.module";
import { PlatformAdminGuard } from "../partners/platform-admin.guard";
import { AdminNewsletterController, MeNewsletterController, PublicNewsletterController } from "./newsletter.controller";
import { NewsletterCron } from "./newsletter.cron";
import { NewsletterService } from "./newsletter.service";

@Module({
  // The draft of an issue lists changelog entries published since the last one.
  imports: [ChangelogModule],
  controllers: [PublicNewsletterController, MeNewsletterController, AdminNewsletterController],
  providers: [NewsletterService, NewsletterCron, PlatformAdminGuard],
})
export class NewsletterModule {}
