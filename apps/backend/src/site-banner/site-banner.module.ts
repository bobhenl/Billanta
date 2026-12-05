import { Module } from "@nestjs/common";
import { PlatformAdminGuard } from "../partners/platform-admin.guard";
import { AdminSiteBannerController, PublicSiteBannerController, SiteBannerService } from "./site-banner.controller";

@Module({
  controllers: [PublicSiteBannerController, AdminSiteBannerController],
  providers: [SiteBannerService, PlatformAdminGuard],
})
export class SiteBannerModule {}
