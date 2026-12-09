import { createZodDto } from "nestjs-zod";
import { z } from "zod";

const hostRe = /^(?=.{1,253}$)[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?$|^\[?[0-9A-Fa-f:.]+\]?$/;

export const sftpTargetSchema = z.object({
  host: z.string().trim().regex(hostRe, "invalid host"),
  port: z.number().int().min(1).max(65535).default(22),
  username: z.string().trim().min(1).max(100),
  // Remote directory, relative to the login directory unless it starts with "/".
  path: z.string().trim().max(500).regex(/^[^\0\r\n]*$/, "invalid path").default("billanta-zalohy"),
  password: z.string().min(1).max(500).optional(),
});

/** none | an age public key | a passphrase (min. 12 characters). */
export const backupEncryptionSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("none") }),
  z.object({ mode: z.literal("key"), recipient: z.string().trim().regex(/^age1[02-9ac-hj-np-z]{58}$/, "invalid age public key") }),
  z.object({ mode: z.literal("passphrase"), passphrase: z.string().min(12).max(500) }),
]);

/** S3-compatible bucket: AWS S3, Backblaze B2, Cloudflare R2, Wasabi, MinIO, … */
export const s3TargetSchema = z.object({
  endpoint: z.string().trim().url().regex(/^https:\/\//, "endpoint must be https").max(300),
  region: z.string().trim().min(1).max(50).regex(/^[a-z0-9-]+$/, "invalid region").default("us-east-1"),
  bucket: z.string().trim().min(3).max(63).regex(/^[a-z0-9][a-z0-9.-]*[a-z0-9]$/, "invalid bucket name"),
  // A folder inside the bucket; stored with a trailing "/" (or empty).
  prefix: z
    .string()
    .trim()
    .max(200)
    .regex(/^[^\0\r\n\\]*$/, "invalid prefix")
    .transform((p) => p.replace(/^\/+|\/+$/g, ""))
    .transform((p) => (p ? `${p}/` : ""))
    .default(""),
  pathStyle: z.boolean().default(true),
  accessKeyId: z.string().trim().min(1).max(200),
  secretAccessKey: z.string().min(1).max(500),
});

/** A private GitHub repo and a fine-grained token with Contents read/write on it. */
export const githubTargetSchema = z.object({
  owner: z.string().trim().regex(/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/, "invalid owner"),
  repo: z.string().trim().regex(/^[A-Za-z0-9._-]{1,100}$/, "invalid repo").refine((r) => r !== "." && r !== "..", "invalid repo"),
  token: z.string().trim().min(20).max(300),
});

export const backupFormatSchema = z.enum(["json", "sqlite", "zip"]);
/** Keep the newest N files; null keeps everything. */
export const retentionSchema = z.number().int().min(1).max(365).nullable();

/**
 * `POST /api/v1/backup-destinations` body.
 *
 * OAuth types (google_drive, dropbox, onedrive) are accepted by the schema so
 * a caller gets a clear error, but `BackupDestinationsService.create` sends
 * them to their `…/authorize` flow: there is no refresh token to accept in a
 * JSON body.
 *
 * `local` is a download in the browser, so it can only run manually.
 * Webhooks get JSON or a ZIP announced by a signed link, never SQLite.
 * GitHub requires encryption: a repo is one wrong click from public.
 */
export const createBackupDestinationSchema = z
  .object({
    type: z.enum(["google_drive", "webhook", "local", "sftp", "dropbox", "onedrive", "s3", "github"]),
    schedule: z.enum(["daily", "weekly", "manual"]).default("weekly"),
    // Required for webhook destinations (checked below).
    webhookUrl: z.string().url().optional(),
    // type = sftp: the company's own server. Without a password the server
    // generates an SSH key and returns its public half to authorize.
    sftp: sftpTargetSchema.optional(),
    s3: s3TargetSchema.optional(),
    github: githubTargetSchema.optional(),
    format: backupFormatSchema.optional(),
    retentionCount: retentionSchema.optional(),
    encryption: backupEncryptionSchema.optional(),
  })
  .refine((data) => data.type !== "sftp" || Boolean(data.sftp), {
    message: "sftp settings are required when type is 'sftp'",
    path: ["sftp"],
  })
  .refine((data) => data.type !== "s3" || Boolean(data.s3), {
    message: "s3 settings are required when type is 's3'",
    path: ["s3"],
  })
  .refine((data) => data.type !== "github" || Boolean(data.github), {
    message: "github settings are required when type is 'github'",
    path: ["github"],
  })
  .refine((data) => data.type !== "github" || (data.encryption !== undefined && data.encryption.mode !== "none"), {
    message: "github_requires_encryption",
    path: ["encryption"],
  })
  .refine((data) => data.type !== "webhook" || Boolean(data.webhookUrl), {
    message: "webhookUrl is required when type is 'webhook'",
    path: ["webhookUrl"],
  })
  .refine((data) => data.type !== "webhook" || data.format !== "sqlite", {
    message: "webhook_format_unsupported",
    path: ["format"],
  })
  .refine((data) => data.type !== "webhook" || data.format === "zip" || !data.encryption || data.encryption.mode === "none", {
    message: "encryption_needs_file_format",
    path: ["encryption"],
  })
  .refine((data) => data.type !== "local" || data.schedule === "manual", {
    message:
      "type 'local' destinations can only use schedule 'manual' – there is no way to push a " +
      "file to a browser download on a timer, someone must be present to click download",
    path: ["schedule"],
  });

export class CreateBackupDestinationDto extends createZodDto(createBackupDestinationSchema) {}
