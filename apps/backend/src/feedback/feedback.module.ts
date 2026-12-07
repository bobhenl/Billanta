import { Module } from "@nestjs/common";
import { HiddenPlatformAdminGuard } from "../partners/platform-admin.guard";
import { AdminFeedbackController, MeFeedbackController, PublicFeedbackController } from "./feedback.controller";
import { FeedbackService } from "./feedback.service";

@Module({
  controllers: [PublicFeedbackController, MeFeedbackController, AdminFeedbackController],
  providers: [FeedbackService, HiddenPlatformAdminGuard],
})
export class FeedbackModule {}
