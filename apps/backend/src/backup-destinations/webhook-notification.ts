/**
 * What a webhook with the ZIP format receives: not the archive, a signed JSON
 * notice with a short-lived link to it. The body is signed exactly like the
 * JSON format (`X-Faktur-Signature: sha256=<hmac of the raw body>`), so one
 * verifier handles both. The receiver should check the signature, reject a
 * notice whose `createdAt` is old (replay), download the file before
 * `download.expiresAt` and compare its SHA-256 with `file.sha256`.
 */
export interface BackupReadyNotification {
  event: "backup.ready";
  version: 1;
  destinationId: string;
  createdAt: string;
  file: {
    name: string;
    contentType: string;
    size: number;
    sha256: string;
    /** age-encrypted (`.age`), see the destination's encryption setting. */
    encrypted: boolean;
  };
  download: { url: string; expiresAt: string };
}

export function buildReadyNotification(input: {
  destinationId: string;
  createdAt: Date;
  filename: string;
  contentType: string;
  size: number;
  sha256: string;
  encrypted: boolean;
  url: string;
  expiresAt: Date;
}): BackupReadyNotification {
  return {
    event: "backup.ready",
    version: 1,
    destinationId: input.destinationId,
    createdAt: input.createdAt.toISOString(),
    file: {
      name: input.filename,
      contentType: input.contentType,
      size: input.size,
      sha256: input.sha256,
      encrypted: input.encrypted,
    },
    download: { url: input.url, expiresAt: input.expiresAt.toISOString() },
  };
}

/** "Test connection" for a webhook: a signed ping the receiver can tell apart from a backup. */
export function buildTestPing(destinationId: string, at: Date) {
  return { event: "backup.test" as const, version: 1 as const, destinationId, createdAt: at.toISOString() };
}

/** `${BACKEND_URL}/api/v1/backup-downloads/<token>`: public, the token is the only credential. */
export function downloadUrl(backendUrl: string, token: string): string {
  return `${backendUrl.replace(/\/+$/, "")}/api/v1/backup-downloads/${encodeURIComponent(token)}`;
}
