/**
 * What a destination receives and how its files are named. Pure, so the
 * rules for every destination type sit in one place and are unit-tested.
 */

export type BackupDestinationType = "google_drive" | "webhook" | "local" | "sftp" | "dropbox" | "onedrive" | "s3" | "github";

/**
 * - `json`: the export bundle as one JSON document (no attachment files).
 * - `sqlite`: a SQLite database with real tables, attachments included.
 * - `zip`: data.json + CSV tables + the PDF of every issued document +
 *   attachment files, see `backup-archive.ts`.
 */
export type BackupFormat = "json" | "sqlite" | "zip";

export const BACKUP_FORMATS: readonly BackupFormat[] = ["json", "sqlite", "zip"];

/** Types that store a file somewhere we can list and prune. */
export const FILE_STORAGE_TYPES: readonly BackupDestinationType[] = ["google_drive", "sftp", "dropbox", "onedrive", "s3", "github"];

/** Types connected through an OAuth consent screen rather than a JSON body. */
export const OAUTH_TYPES = ["google_drive", "dropbox", "onedrive"] as const;
export type OAuthBackupType = (typeof OAUTH_TYPES)[number];

/** A webhook gets JSON in the body, or a notification with a link to the ZIP; never a database file. */
export function allowedFormats(type: BackupDestinationType): readonly BackupFormat[] {
  return type === "webhook" ? ["json", "zip"] : BACKUP_FORMATS;
}

/**
 * The format a row without an explicit choice uses. Existing rows keep what
 * they always got (Drive and webhooks JSON, SFTP and the download SQLite);
 * the new destinations default to the full ZIP.
 */
export function effectiveFormat(type: BackupDestinationType, stored: string | null | undefined): BackupFormat {
  if (stored && (allowedFormats(type) as readonly string[]).includes(stored)) return stored as BackupFormat;
  if (type === "google_drive" || type === "webhook") return "json";
  if (type === "sftp" || type === "local") return "sqlite";
  return "zip";
}

/** Everything we upload starts with this, and pruning only ever touches names that do. */
export const BACKUP_FILE_PREFIX = "billanta-zaloha-";

const EXTENSION: Record<BackupFormat, string> = { json: "json", sqlite: "db", zip: "zip" };

export const CONTENT_TYPE: Record<BackupFormat, string> = {
  json: "application/json",
  sqlite: "application/vnd.sqlite3",
  zip: "application/zip",
};

/** `2026-12-09T10:00:00.000Z` -> `2026-12-09T10-00-00-000Z`: safe in every file system and sorts by time. */
export function backupStamp(at: Date): string {
  return at.toISOString().replace(/[:.]/g, "-");
}

export function backupFilename(at: Date, format: BackupFormat, encrypted: boolean): string {
  return `${BACKUP_FILE_PREFIX}${backupStamp(at)}.${EXTENSION[format]}${encrypted ? ".age" : ""}`;
}

/** Our own backup file names, in any format, encrypted or not. */
const OWN_FILE = /^billanta-zaloha-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z\.(json|db|zip)(\.age)?$/;

export const isOwnBackupFile = (name: string) => OWN_FILE.test(name);

/**
 * Which of `items` to delete so that only the newest `keep` backups remain.
 * Only our own file names count (a user's other files in the same folder are
 * never touched), and the time stamp in the name decides the order, so it
 * works the same for every storage, whatever metadata it returns.
 */
export function selectForPruning<T extends { name: string }>(items: T[], keep: number | null | undefined): T[] {
  if (!keep || keep < 1) return [];
  const own = items.filter((i) => isOwnBackupFile(i.name)).sort((a, b) => (a.name < b.name ? 1 : a.name > b.name ? -1 : 0));
  return own.slice(keep);
}

/** Retention limits offered in the dashboard; null keeps everything. */
export const MAX_RETENTION = 365;
