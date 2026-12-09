import { Controller, ForbiddenException, Get, GoneException, NotFoundException, Param, Res } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { eq } from "drizzle-orm";
import type { Response } from "express";
import * as schema from "../../drizzle/schema";
import { DbService } from "../db/db.service";
import { drizzleTx } from "../db/drizzle-tx";
import { downloadSigningKey, verifyDownloadToken } from "./download-token.util";

type Artifact = Pick<typeof schema.backupArtifacts.$inferSelect, "filename" | "contentType" | "content" | "sha256" | "expiresAt">;

/**
 * The signed link a webhook receives for a ZIP backup. Public: the receiver
 * is the company's own server, with no Billanta session. The token is the
 * only credential, and NOT in the tenant middleware's `forRoutes(...)`; the
 * tenant inside the verified token is what this request sets as
 * `app.current_tenant_id`, so RLS still limits the read to that tenant.
 */
@ApiTags("backup-destinations")
@Controller("v1/backup-downloads")
export class BackupDownloadController {
  constructor(
    private readonly config: ConfigService,
    private readonly dbService: DbService,
  ) {}

  @Get(":token")
  @ApiOperation({ summary: "Download a ZIP backup announced to a webhook (signed, expiring link)" })
  async download(@Param("token") token: string, @Res() res: Response): Promise<void> {
    const check = verifyDownloadToken(token, downloadSigningKey(this.config.get<string>("BACKUP_CONFIG_ENCRYPTION_KEY")));
    if (!check.ok) {
      if (check.error === "expired") throw new GoneException("backup_link_expired");
      throw new ForbiddenException("backup_link_invalid");
    }

    const artifact = await this.dbService.sql.begin(async (tx) => {
      await tx`SELECT set_config('app.current_tenant_id', ${check.tenantId}, true)`;
      const db = drizzleTx(tx, schema);
      const [row] = await db
        .select({
          filename: schema.backupArtifacts.filename,
          contentType: schema.backupArtifacts.contentType,
          content: schema.backupArtifacts.content,
          sha256: schema.backupArtifacts.sha256,
          expiresAt: schema.backupArtifacts.expiresAt,
        })
        .from(schema.backupArtifacts)
        .where(eq(schema.backupArtifacts.id, check.artifactId))
        .limit(1);
      return row as Artifact | undefined;
    });
    // Replaced by a newer backup, or already cleaned up.
    if (!artifact) throw new NotFoundException("backup_link_not_found");
    if (artifact.expiresAt.getTime() <= Date.now()) throw new GoneException("backup_link_expired");

    res.set({
      "Content-Type": artifact.contentType,
      "Content-Disposition": `attachment; filename="${artifact.filename}"`,
      "Content-Length": String(artifact.content.length),
      "X-Backup-SHA256": artifact.sha256,
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    });
    res.send(artifact.content);
  }
}
