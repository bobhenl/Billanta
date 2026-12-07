import { Module } from "@nestjs/common";
import { HiddenPlatformAdminGuard } from "../partners/platform-admin.guard";
import { PlatformInsightsController, PlatformInsightsService } from "./platform-insights.controller";

@Module({
  controllers: [PlatformInsightsController],
  providers: [PlatformInsightsService, HiddenPlatformAdminGuard],
})
export class PlatformInsightsModule {}
