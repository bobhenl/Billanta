import { createHash } from "node:crypto";
import { postToPublicUrl } from "../integrations/public-url";
import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { and, eq, inArray, lt, ne } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "../../drizzle/schema";
import { InvoicesService } from "../invoices/invoices.service";
import { ageEncrypt } from "./age.util";
import { type ArchivePdf, type ArchiveSkip, buildBackupArchiveEntries, PDF_STATUSES } from "./backup-archive";
import { type BackupFormat, backupFilename, CONTENT_TYPE, effectiveFormat, FILE_STORAGE_TYPES, selectForPruning } from "./backup-format";
import { CloudOAuthService } from "./cloud-oauth.service";
import { DOWNLOAD_LINK_TTL_MS, downloadSigningKey, signDownloadToken } from "./download-token.util";
import { decryptSecret, encryptSecret } from "./encryption.util";
import { SftpBackupClient, type SftpSecret } from "./sftp.client";
import { SqliteExportService } from "./sqlite-export.service";
import { DropboxStorage } from "./storage/dropbox.storage";
import { GitHubReleasesStorage, type GitHubSettings } from "./storage/github.storage";
import { GoogleDriveStorage } from "./storage/google-drive.storage";
import { OneDriveStorage } from "./storage/onedrive.storage";
import { type S3Credentials, type S3Settings, S3Storage } from "./storage/s3.storage";
import { SftpStorage } from "./storage/sftp.storage";
import type { BackupStorage } from "./storage/storage";
import { buildReadyNotification, buildTestPing, downloadUrl } from "./webhook-notification";
import { signWebhookPayload, WEBHOOK_SIGNATURE_HEADER } from "./webhook-signing.util";
import { buildZip } from "./zip.util";

type TenantDb = PostgresJsDatabase<typeof schema>;
type BackupDestinationRow = typeof schema.backupDestinations.$inferSelect;
export type BackupRunRow = typeof schema.backupRuns.$inferSelect;

/**
 * Result of {@link ExportService.runLocalDestinationExport}: always the
 * recorded `backup_runs` row, plus the generated file when the export
 * succeeded (`null` on failure, there is nothing to send back).
 */
export interface LocalExportResult {
  run: BackupRunRow;
  file: { buffer: Buffer; filename: string; contentType: string } | null;
}

export interface ExportBundle {
  exportedAt: string;
  tenant: {
    id: string;
    companyName: string;
    legalName: string;
    ico: string | null;
    dic: string | null;
  };
  invoices: Array<
    typeof schema.invoices.$inferSelect & {
      lineItems: (typeof schema.invoiceLineItems.$inferSelect)[];
    }
  >;
  contacts: (typeof schema.contacts.$inferSelect)[];
  expenses: (typeof schema.expenses.$inferSelect)[];
  /** Optional only for bundles built before it existed (fixtures). */
  recurringTemplates?: (typeof schema.recurringInvoiceTemplates.$inferSelect)[];
  /**
   * Confidential mode: what a restore needs to open the envelopes in the
   * bundle (`enc:v1:` texts, contacts, amounts). Only the key check and the
   * recovery-code wrap: the code is high-entropy, while a member's password
   * wrap would let whoever holds the backup guess the password offline.
   */
  vault?: {
    settings: typeof schema.tenantVaults.$inferSelect;
    wraps: (typeof schema.vaultKeyWraps.$inferSelect)[];
  } | null;
  /**
   * Invoice and expense attachments, for the SQLite and ZIP files only (the
   * JSON bundles stay small). Rows as stored: an encrypted attachment keeps
   * its ciphertext in `data` and its sealed name, type and file key in
   * `enc_meta`; nothing is decrypted for the backup.
   */
  attachments?: {
    invoices: (typeof schema.invoiceAttachments.$inferSelect)[];
    expenses: (typeof schema.expenseAttachments.$inferSelect)[];
  };
}

/** One finished backup file, already encrypted when the destination asks for it. */
export interface BackupFile {
  name: string;
  data: Buffer;
  contentType: string;
  encrypted: boolean;
}

/** A webhook ZIP waits in the database for its download; bigger than this it should go to a storage. */
export const MAX_LINKED_BACKUP_BYTES = 256 * 1024 * 1024;

/** The key wraps a backup may carry: the recovery-code wrap only (see `ExportBundle.vault`). */
export function backupWraps<T extends { kind: string }>(wraps: T[]): T[] {
  return wraps.filter((w) => w.kind === "recovery");
}

/** Deletes our own backup files beyond the newest `keep`; returns how many went. */
export async function pruneOldBackups(storage: BackupStorage, keep: number | null | undefined): Promise<number> {
  if (!keep || keep < 1) return 0;
  const stale = selectForPruning(await storage.list(), keep);
  for (const file of stale) await storage.remove(file);
  return stale.length;
}

/**
 * Builds and delivers the per-tenant APPLICATION-LEVEL data export
 * (`backup_destinations`/`backup_runs`), NOT the platform-wide `apps/backup`
 * pg_dump sidecar. See `apps/backend/README.md`, "Per-tenant backup
 * destinations".
 *
 * Every query runs through the caller-supplied `TenantDb`: `req.tenantDb`, or
 * the cron's per-tenant `sql.begin()` with `app.current_tenant_id` set. This
 * class never opens its own connection, so RLS limits every read and write
 * to that one tenant.
 */
@Injectable()
export class ExportService {
  private readonly logger = new Logger(ExportService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly sqliteExportService: SqliteExportService,
    private readonly sftpClient: SftpBackupClient,
    private readonly cloudOAuth: CloudOAuthService,
    private readonly invoicesService: InvoicesService,
  ) {}

  /**
   * Exactly one tenant's own data through the RLS-scoped `db`: invoices with
   * line items, contacts, expenses, recurring templates, the vault's key
   * check and recovery wrap, a few identifying `tenants` columns, and the
   * attachment rows when asked.
   */
  async buildExportBundle(db: TenantDb, tenantId: string, options: { attachments?: boolean } = {}): Promise<ExportBundle> {
    const [tenant] = await db
      .select({
        id: schema.tenants.id,
        companyName: schema.tenants.companyName,
        legalName: schema.tenants.legalName,
        ico: schema.tenants.ico,
        dic: schema.tenants.dic,
      })
      .from(schema.tenants)
      .where(eq(schema.tenants.id, tenantId))
      .limit(1);

    const invoices = await db.select().from(schema.invoices);
    const invoiceIds = invoices.map((invoice) => invoice.id);
    const lineItems = invoiceIds.length
      ? await db
          .select()
          .from(schema.invoiceLineItems)
          .where(inArray(schema.invoiceLineItems.invoiceId, invoiceIds))
      : [];

    const lineItemsByInvoiceId = new Map<string, (typeof schema.invoiceLineItems.$inferSelect)[]>();
    for (const item of lineItems) {
      const bucket = lineItemsByInvoiceId.get(item.invoiceId) ?? [];
      bucket.push(item);
      lineItemsByInvoiceId.set(item.invoiceId, bucket);
    }

    const contacts = await db.select().from(schema.contacts);
    const expenses = await db.select().from(schema.expenses);
    const recurringTemplates = await db.select().from(schema.recurringInvoiceTemplates);
    const [vaultSettings] = await db.select().from(schema.tenantVaults).limit(1);
    const vaultWraps = vaultSettings ? backupWraps(await db.select().from(schema.vaultKeyWraps)) : [];
    const attachments = options.attachments
      ? { invoices: await db.select().from(schema.invoiceAttachments), expenses: await db.select().from(schema.expenseAttachments) }
      : undefined;

    return {
      exportedAt: new Date().toISOString(),
      tenant: tenant ?? { id: tenantId, companyName: "", legalName: "", ico: null, dic: null },
      invoices: invoices.map((invoice) => ({
        ...invoice,
        lineItems: lineItemsByInvoiceId.get(invoice.id) ?? [],
      })),
      contacts,
      expenses,
      recurringTemplates,
      vault: vaultSettings ? { settings: vaultSettings, wraps: vaultWraps } : null,
      ...(attachments ? { attachments } : {}),
    };
  }

  /**
   * PDFs of every issued, paid or cancelled invoice, rendered the same way
   * as the dashboard download. One that fails to render is listed in the
   * manifest instead of failing the whole backup.
   */
  async collectInvoicePdfs(db: TenantDb, tenantId: string, bundle: ExportBundle): Promise<{ pdfs: ArchivePdf[]; skipped: ArchiveSkip[] }> {
    const pdfs: ArchivePdf[] = [];
    const skipped: ArchiveSkip[] = [];
    for (const invoice of bundle.invoices) {
      if (!PDF_STATUSES.has(invoice.status)) continue;
      try {
        const { filename, content } = await this.invoicesService.generateInvoicePdfFile(db, tenantId, invoice.id);
        pdfs.push({ invoiceId: invoice.id, filename, content });
      } catch (err) {
        skipped.push({ invoiceId: invoice.id, invoiceNumber: invoice.invoiceNumber ?? null, reason: (err as Error).message });
      }
    }
    return { pdfs, skipped };
  }

  /** The bundle as a file in `format`, age-encrypted when the destination has a key or passphrase. */
  async buildBackupFile(
    db: TenantDb,
    tenantId: string,
    bundle: ExportBundle,
    format: BackupFormat,
    destination: BackupDestinationRow,
    at: Date,
  ): Promise<BackupFile> {
    let plain: Buffer;
    if (format === "json") plain = Buffer.from(JSON.stringify(bundle, null, 2));
    else if (format === "sqlite") plain = await this.sqliteExportService.buildSqliteFile(bundle);
    else {
      const { pdfs, skipped } = await this.collectInvoicePdfs(db, tenantId, bundle);
      plain = buildZip(buildBackupArchiveEntries(bundle, pdfs, skipped, at));
    }
    const out = await ageEncrypt(plain, this.encryptionOf(destination));
    return {
      name: backupFilename(at, format, out.encrypted),
      data: Buffer.from(out.data),
      contentType: out.encrypted ? "application/octet-stream" : CONTENT_TYPE[format],
      encrypted: out.encrypted,
    };
  }

  /**
   * The storage behind a file destination, from its stored settings and
   * decrypted credentials. Rotated OAuth tokens and a newly pinned SFTP host
   * key are written back through `db`.
   */
  storageFor(db: TenantDb, destination: BackupDestinationRow): BackupStorage {
    const secret = this.secretOf(destination);
    if (!secret) throw new Error("backup_destination_not_configured");
    const settings = (destination.settings ?? {}) as Record<string, unknown>;
    const oauth = (type: "google_drive" | "dropbox" | "onedrive") => {
      const client = this.cloudOAuth.clientFor(type);
      if (!client) throw new Error(`${type}_unavailable`);
      return client;
    };

    switch (destination.type) {
      case "google_drive":
        return new GoogleDriveStorage(secret, oauth("google_drive"), destination.googleDriveFolderId);
      case "dropbox":
        return new DropboxStorage(secret, oauth("dropbox"));
      case "onedrive":
        return new OneDriveStorage(secret, oauth("onedrive"), async (token) => {
          await db
            .update(schema.backupDestinations)
            .set({ configEncrypted: encryptSecret(token, this.encryptionKey()) })
            .where(eq(schema.backupDestinations.id, destination.id));
        });
      case "s3":
        return new S3Storage(settings as unknown as S3Settings, JSON.parse(secret) as S3Credentials);
      case "github":
        return new GitHubReleasesStorage(settings as unknown as GitHubSettings, (JSON.parse(secret) as { token: string }).token);
      case "sftp": {
        if (!destination.sftpHost || !destination.sftpUsername) throw new Error("SFTP destination is missing its host or user");
        const credentials = JSON.parse(secret) as SftpSecret;
        return new SftpStorage(
          this.sftpClient,
          {
            host: destination.sftpHost,
            port: destination.sftpPort ?? 22,
            username: destination.sftpUsername,
            path: destination.sftpPath ?? "",
            ...credentials,
            fingerprint: destination.sftpHostFingerprint,
          },
          async (fingerprint) => {
            await db
              .update(schema.backupDestinations)
              .set({ sftpHostFingerprint: fingerprint })
              .where(eq(schema.backupDestinations.id, destination.id));
          },
        );
      }
      default:
        throw new Error(`no storage for type '${destination.type}'`);
    }
  }

  /**
   * One export attempt for one destination: build, deliver, prune old files,
   * and record the outcome as a `backup_runs` row plus the destination's
   * `last_run_*` columns. ALWAYS recorded: a failure becomes a `failed` run
   * with the error, never a silently dropped attempt.
   */
  async runDestinationExport(db: TenantDb, tenantId: string, destination: BackupDestinationRow): Promise<BackupRunRow> {
    const startedAt = new Date();
    let status: "success" | "failed" = "success";
    let errorMessage: string | null = null;
    let recordCount = 0;

    try {
      const format = effectiveFormat(destination.type, destination.format);
      const bundle = await this.buildExportBundle(db, tenantId, { attachments: format !== "json" });
      recordCount = bundle.invoices.length + bundle.contacts.length + bundle.expenses.length;

      if (destination.type === "webhook") {
        const secret = this.secretOf(destination);
        if (!destination.webhookUrl) throw new Error("Webhook destination has no webhookUrl configured");
        if (!secret) throw new Error("Webhook destination has no signing secret configured");
        if (format === "zip") {
          const file = await this.buildBackupFile(db, tenantId, bundle, format, destination, startedAt);
          await this.announceZip(db, tenantId, destination, file, secret, startedAt);
        } else {
          await this.postSigned(destination.webhookUrl, JSON.stringify(bundle), secret);
        }
      } else if (FILE_STORAGE_TYPES.includes(destination.type)) {
        const file = await this.buildBackupFile(db, tenantId, bundle, format, destination, startedAt);
        // A backup in someone's GitHub must never be readable from the repo alone.
        if (destination.type === "github" && !file.encrypted) throw new Error("github_requires_encryption");
        const storage = this.storageFor(db, destination);
        await storage.upload(file.name, file.data, file.contentType);
        try {
          await pruneOldBackups(storage, destination.retentionCount);
        } catch (err) {
          // The new backup is safely there; failing to delete old ones must not hide that.
          errorMessage = `retention: ${(err as Error).message}`;
        }
      } else {
        // `local` never gets here: `runNow` sends it to `runLocalDestinationExport`
        // and the cron never picks a `manual` schedule.
        throw new Error(`runDestinationExport does not handle type '${destination.type}' destinations – use runLocalDestinationExport instead`);
      }
    } catch (err) {
      status = "failed";
      errorMessage = (err as Error).message;
      this.logger.error(`backup export failed for destination ${destination.id} (tenant ${tenantId}): ${errorMessage}`);
    }

    return this.recordRunOutcome(db, tenantId, destination, { startedAt, status, errorMessage, recordCount });
  }

  /**
   * "Test connection": proves the credentials and the target work without
   * building a backup. A webhook gets a signed `backup.test` ping; a storage
   * lists or checks its folder (GitHub also checks the repo is private).
   */
  async testDestination(db: TenantDb, destination: BackupDestinationRow): Promise<{ ok: true } | { ok: false; error: string }> {
    try {
      if (destination.type === "local") return { ok: true };
      if (destination.type === "webhook") {
        const secret = this.secretOf(destination);
        if (!destination.webhookUrl || !secret) throw new Error("backup_destination_not_configured");
        await this.postSigned(destination.webhookUrl, JSON.stringify(buildTestPing(destination.id, new Date())), secret);
        return { ok: true };
      }
      await this.storageFor(db, destination).test();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: (err as Error).message };
    }
  }

  /**
   * Webhook + ZIP: the archive is stored for `DOWNLOAD_LINK_TTL_MS` and the
   * webhook gets a signed JSON notice with a signed link, size and SHA-256.
   * Only the newest archive per destination is kept.
   */
  private async announceZip(
    db: TenantDb,
    tenantId: string,
    destination: BackupDestinationRow,
    file: BackupFile,
    secret: string,
    at: Date,
  ): Promise<void> {
    if (file.data.length > MAX_LINKED_BACKUP_BYTES) throw new Error("backup_too_large_for_webhook");
    const sha256 = createHash("sha256").update(file.data).digest("hex");
    const expiresAt = new Date(at.getTime() + DOWNLOAD_LINK_TTL_MS);
    const [artifact] = await db
      .insert(schema.backupArtifacts)
      .values({
        tenantId,
        destinationId: destination.id,
        filename: file.name,
        contentType: file.contentType,
        content: file.data,
        sizeBytes: file.data.length,
        sha256,
        expiresAt,
      })
      .returning({ id: schema.backupArtifacts.id });
    await db
      .delete(schema.backupArtifacts)
      .where(and(eq(schema.backupArtifacts.destinationId, destination.id), ne(schema.backupArtifacts.id, artifact!.id)));

    const token = signDownloadToken(
      { artifactId: artifact!.id, tenantId, expiresAt: Math.floor(expiresAt.getTime() / 1000) },
      downloadSigningKey(this.encryptionKey()),
    );
    const notice = buildReadyNotification({
      destinationId: destination.id,
      createdAt: at,
      filename: file.name,
      contentType: file.contentType,
      size: file.data.length,
      sha256,
      encrypted: file.encrypted,
      url: downloadUrl(this.config.get<string>("BACKEND_URL") ?? "http://localhost:3000", token),
      expiresAt,
    });
    await this.postSigned(destination.webhookUrl!, JSON.stringify(notice), secret);
  }

  /** Drops archives whose download link has expired (hourly, from the cron). */
  async deleteExpiredArtifacts(db: TenantDb, now: Date = new Date()): Promise<void> {
    await db.delete(schema.backupArtifacts).where(lt(schema.backupArtifacts.expiresAt, now));
  }

  /**
   * The file for a `local` destination, handed straight back to the HTTP
   * caller; same "always record the attempt" rule as `runDestinationExport`.
   */
  async runLocalDestinationExport(db: TenantDb, tenantId: string, destination: BackupDestinationRow): Promise<LocalExportResult> {
    const startedAt = new Date();
    let status: "success" | "failed" = "success";
    let errorMessage: string | null = null;
    let recordCount = 0;
    let file: LocalExportResult["file"] = null;

    try {
      const format = effectiveFormat(destination.type, destination.format);
      const bundle = await this.buildExportBundle(db, tenantId, { attachments: format !== "json" });
      recordCount = bundle.invoices.length + bundle.contacts.length + bundle.expenses.length;
      const built = await this.buildBackupFile(db, tenantId, bundle, format, destination, startedAt);
      file = { buffer: built.data, filename: built.name, contentType: built.contentType };
    } catch (err) {
      status = "failed";
      errorMessage = (err as Error).message;
      this.logger.error(`local backup export failed for destination ${destination.id} (tenant ${tenantId}): ${errorMessage}`);
    }

    const run = await this.recordRunOutcome(db, tenantId, destination, { startedAt, status, errorMessage, recordCount });
    return { run, file };
  }

  /** Writes the `backup_runs` row and the destination's `last_run_*`, the same for every type. */
  private async recordRunOutcome(
    db: TenantDb,
    tenantId: string,
    destination: BackupDestinationRow,
    outcome: { startedAt: Date; status: "success" | "failed"; errorMessage: string | null; recordCount: number },
  ): Promise<BackupRunRow> {
    const finishedAt = new Date();

    const [run] = await db
      .insert(schema.backupRuns)
      .values({
        tenantId,
        destinationId: destination.id,
        startedAt: outcome.startedAt,
        finishedAt,
        status: outcome.status,
        errorMessage: outcome.errorMessage,
        recordCount: outcome.recordCount,
      })
      .returning();

    await db
      .update(schema.backupDestinations)
      .set({
        lastRunAt: finishedAt,
        lastRunStatus: outcome.status === "success" ? "success" : (outcome.errorMessage ?? "failed"),
        updatedAt: new Date(),
      })
      .where(eq(schema.backupDestinations.id, destination.id));

    return run!;
  }

  /**
   * POSTs a JSON body signed with `X-Faktur-Signature` (`webhook-signing.util.ts`),
   * to public hosts only, pinned to the checked address, no redirects.
   */
  private async postSigned(url: string, rawBody: string, secret: string): Promise<void> {
    let status: number;
    try {
      status = await postToPublicUrl(
        url,
        rawBody,
        { "Content-Type": "application/json", [WEBHOOK_SIGNATURE_HEADER]: signWebhookPayload(rawBody, secret) },
        30_000,
      );
    } catch (err) {
      throw new Error(`Webhook destination refused: ${(err as Error).message}`);
    }
    if (status < 200 || status >= 300) throw new Error(`Webhook destination responded with HTTP ${status}`);
  }

  /** The destination's age public key or (decrypted) passphrase, if any. */
  private encryptionOf(destination: BackupDestinationRow) {
    return {
      recipient: destination.encryptionRecipient,
      passphrase: destination.encryptionPassphraseEncrypted
        ? decryptSecret(destination.encryptionPassphraseEncrypted, this.encryptionKey())
        : null,
    };
  }

  private secretOf(destination: BackupDestinationRow): string | null {
    return destination.configEncrypted ? decryptSecret(destination.configEncrypted, this.encryptionKey()) : null;
  }

  private encryptionKey(): string | undefined {
    return this.config.get<string>("BACKUP_CONFIG_ENCRYPTION_KEY");
  }
}
