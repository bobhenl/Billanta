import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Short-lived download links for a ZIP backup announced to a webhook. The
 * receiver gets a URL, not the bytes, so a large archive never sits in a
 * request body. The token carries the artifact, the tenant and the expiry,
 * signed with a key derived from `BACKUP_CONFIG_ENCRYPTION_KEY`; nothing is
 * stored to look it up, and the tenant in it is what the download sets as
 * `app.current_tenant_id`, so RLS still decides what can be read.
 */

/** How long a link works. Long enough for a queued receiver to retry, short enough not to linger. */
export const DOWNLOAD_LINK_TTL_MS = 24 * 60 * 60 * 1000;

export interface DownloadClaims {
  artifactId: string;
  tenantId: string;
  /** Unix seconds. */
  expiresAt: number;
}

export type DownloadTokenCheck = ({ ok: true } & DownloadClaims) | { ok: false; error: "malformed" | "bad_signature" | "expired" };

/** A separate key per purpose: the download links never sign with the raw encryption key. */
export function downloadSigningKey(encryptionKey: string | undefined): Buffer {
  if (!encryptionKey) throw new Error("BACKUP_CONFIG_ENCRYPTION_KEY is not set");
  return createHmac("sha256", encryptionKey).update("billanta-backup-download-v1").digest();
}

const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64url");
const mac = (payload: string, key: Buffer) => createHmac("sha256", key).update(payload).digest("base64url");

export function signDownloadToken(claims: DownloadClaims, key: Buffer): string {
  const payload = b64(JSON.stringify({ a: claims.artifactId, t: claims.tenantId, e: claims.expiresAt }));
  return `${payload}.${mac(payload, key)}`;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function verifyDownloadToken(token: string, key: Buffer, now: Date = new Date()): DownloadTokenCheck {
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return { ok: false, error: "malformed" };
  const [payload, signature] = parts;
  const expected = Buffer.from(mac(payload, key));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return { ok: false, error: "bad_signature" };

  let claims: { a?: unknown; t?: unknown; e?: unknown };
  try {
    claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return { ok: false, error: "malformed" };
  }
  if (typeof claims.a !== "string" || typeof claims.t !== "string" || typeof claims.e !== "number") return { ok: false, error: "malformed" };
  if (!UUID.test(claims.a) || !UUID.test(claims.t)) return { ok: false, error: "malformed" };
  if (claims.e * 1000 <= now.getTime()) return { ok: false, error: "expired" };
  return { ok: true, artifactId: claims.a, tenantId: claims.t, expiresAt: claims.e };
}
