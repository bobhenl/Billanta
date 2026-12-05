import { Module } from "@nestjs/common";
import { PlatformAdminGuard } from "../partners/platform-admin.guard";
import { AdminChangelogController, MeChangelogController, PublicChangelogController } from "./changelog.controller";
import { ChangelogService } from "./changelog.service";

@Module({
  controllers: [PublicChangelogController, MeChangelogController, AdminChangelogController],
  providers: [ChangelogService, PlatformAdminGuard],
  exports: [ChangelogService],
})
export class ChangelogModule {}
