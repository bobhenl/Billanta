import { Module } from "@nestjs/common";
import { InvoicesModule } from "../invoices/invoices.module";
import { BackupDestinationsController } from "./backup-destinations.controller";
import { BackupDestinationsService } from "./backup-destinations.service";
import { BackupDownloadController } from "./backup-download.controller";
import { BackupExportCron } from "./backup-export.cron";
import { CloudOAuthCallbackController } from "./cloud-oauth-callback.controller";
import { CloudOAuthService } from "./cloud-oauth.service";
import { ExportService } from "./export.service";
import { GoogleDriveCallbackController } from "./google-drive-callback.controller";
import { GoogleDriveOAuthService } from "./google-drive-oauth.service";
import { SftpBackupClient } from "./sftp.client";
import { OwnerOnlyGuard } from "./owner-only.guard";
import { SqliteExportService } from "./sqlite-export.service";

/**
 * Per-tenant backup/export destinations (`src/backup-destinations/`) — see
 * `apps/backend/README.md`'s "Per-tenant backup destinations" section. NOT
 * the platform-wide `apps/backup` pg_dump sidecar.
 *
 * `DbService`/`JwtService` are resolved via the `@Global()`
 * `DbModule`/`JwtModule`. `InvoicesModule` renders the PDFs of a ZIP backup.
 *
 * Only `BackupDestinationsController` is in the tenant middleware's
 * `forRoutes(...)`. The OAuth callbacks and the signed download link are
 * reached without our bearer token, so they are separate classes that take
 * the tenant from a verified `state` or download token instead. The Google
 * callback is listed before the generic `:provider/callback` one so its
 * literal route wins.
 */
@Module({
  imports: [InvoicesModule],
  controllers: [BackupDestinationsController, GoogleDriveCallbackController, CloudOAuthCallbackController, BackupDownloadController],
  providers: [
    BackupDestinationsService,
    ExportService,
    SftpBackupClient,
    GoogleDriveOAuthService,
    CloudOAuthService,
    OwnerOnlyGuard,
    BackupExportCron,
    SqliteExportService,
  ],
  exports: [BackupDestinationsService],
})
export class BackupDestinationsModule {}
