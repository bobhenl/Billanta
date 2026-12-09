import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { DOWNLOAD_LINK_TTL_MS, downloadSigningKey, signDownloadToken, verifyDownloadToken } from "./download-token.util";

const key = downloadSigningKey("a".repeat(64));
const now = new Date("2026-12-09T12:00:00Z");
const claims = {
  artifactId: "11111111-2222-4333-8444-555555555555",
  tenantId: "66666666-7777-4888-9999-aaaaaaaaaaaa",
  expiresAt: Math.floor(now.getTime() / 1000) + 3600,
};

describe("download tokens", () => {
  it("round-trips the artifact, the tenant and the expiry", () => {
    expect(verifyDownloadToken(signDownloadToken(claims, key), key, now)).toEqual({ ok: true, ...claims });
  });

  it("rejects a token signed with another key", () => {
    const other = downloadSigningKey("b".repeat(64));
    expect(verifyDownloadToken(signDownloadToken(claims, other), key, now)).toEqual({ ok: false, error: "bad_signature" });
  });

  it("rejects a token whose payload was swapped for another tenant", () => {
    const [, sig] = signDownloadToken(claims, key).split(".");
    const forged = Buffer.from(JSON.stringify({ a: claims.artifactId, t: "00000000-0000-4000-8000-000000000000", e: claims.expiresAt })).toString("base64url");
    expect(verifyDownloadToken(`${forged}.${sig}`, key, now)).toEqual({ ok: false, error: "bad_signature" });
  });

  it("rejects a token with a later expiry written in", () => {
    const [, sig] = signDownloadToken(claims, key).split(".");
    const longer = Buffer.from(JSON.stringify({ a: claims.artifactId, t: claims.tenantId, e: claims.expiresAt + 86400 })).toString("base64url");
    expect(verifyDownloadToken(`${longer}.${sig}`, key, now)).toEqual({ ok: false, error: "bad_signature" });
  });

  it("expires exactly at the expiry second", () => {
    const token = signDownloadToken(claims, key);
    expect(verifyDownloadToken(token, key, new Date(claims.expiresAt * 1000 - 1)).ok).toBe(true);
    expect(verifyDownloadToken(token, key, new Date(claims.expiresAt * 1000))).toEqual({ ok: false, error: "expired" });
  });

  it("rejects garbage without throwing", () => {
    expect(verifyDownloadToken("", key, now)).toEqual({ ok: false, error: "malformed" });
    expect(verifyDownloadToken("abc", key, now)).toEqual({ ok: false, error: "malformed" });
    expect(verifyDownloadToken("a.b.c", key, now)).toEqual({ ok: false, error: "malformed" });
  });

  it("rejects well-signed claims that are not ids", () => {
    const token = signDownloadToken({ ...claims, tenantId: "not-a-uuid" }, key);
    expect(verifyDownloadToken(token, key, now)).toEqual({ ok: false, error: "malformed" });
  });

  it("derives the signing key from the encryption key, and refuses to sign without one", () => {
    expect(downloadSigningKey("a".repeat(64)).equals(Buffer.from("a".repeat(64)))).toBe(false);
    // Pinned: changing the derivation would void every link already sent.
    expect(downloadSigningKey("a".repeat(64)).equals(createHmac("sha256", "a".repeat(64)).update("billanta-backup-download-v1").digest())).toBe(true);
    expect(() => downloadSigningKey(undefined)).toThrow(/BACKUP_CONFIG_ENCRYPTION_KEY/);
  });

  it("lives for a day", () => {
    expect(DOWNLOAD_LINK_TTL_MS).toBe(24 * 60 * 60 * 1000);
  });
});
