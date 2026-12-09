import { createHash } from "node:crypto";
import { JwtService } from "@nestjs/jwt";
import type { ConfigService } from "@nestjs/config";
import { describe, expect, it } from "vitest";
import { backupFilename } from "./backup-format";
import { verifyCloudState } from "./cloud-oauth-callback.controller";
import { CloudOAuthService } from "./cloud-oauth.service";
import { createBackupDestinationSchema } from "./dto/create-backup-destination.dto";
import { pruneOldBackups } from "./export.service";
import type { BackupStorage, StoredFile } from "./storage/storage";
import { buildReadyNotification, downloadUrl } from "./webhook-notification";
import { signWebhookPayload, verifyWebhookSignature } from "./webhook-signing.util";

const issue = (r: { success: boolean; error?: { issues: Array<{ message: string }> } }) => (r.success ? null : r.error!.issues[0]!.message);
const s3 = { endpoint: "https://s3.eu-central-1.amazonaws.com", region: "eu-central-1", bucket: "my-backups", accessKeyId: "AK", secretAccessKey: "SK" };
const github = { owner: "acme", repo: "backups", token: "github_pat_" + "x".repeat(30) };
const passphrase = { mode: "passphrase" as const, passphrase: "a long passphrase" };

describe("create destination rules", () => {
  it("forces encryption on GitHub", () => {
    expect(issue(createBackupDestinationSchema.safeParse({ type: "github", github }))).toBe("github_requires_encryption");
    expect(issue(createBackupDestinationSchema.safeParse({ type: "github", github, encryption: { mode: "none" } }))).toBe("github_requires_encryption");
    expect(createBackupDestinationSchema.safeParse({ type: "github", github, encryption: passphrase }).success).toBe(true);
  });

  it("never sends SQLite to a webhook, and encrypts only the ZIP there", () => {
    const hook = { type: "webhook", webhookUrl: "https://example.com/h" };
    expect(issue(createBackupDestinationSchema.safeParse({ ...hook, format: "sqlite" }))).toBe("webhook_format_unsupported");
    expect(issue(createBackupDestinationSchema.safeParse({ ...hook, format: "json", encryption: passphrase }))).toBe("encryption_needs_file_format");
    expect(createBackupDestinationSchema.safeParse({ ...hook, format: "zip", encryption: passphrase }).success).toBe(true);
  });

  it("normalises the S3 folder and requires https", () => {
    const parsed = createBackupDestinationSchema.parse({ type: "s3", s3: { ...s3, prefix: "/billanta/daily/" } });
    expect(parsed.s3!.prefix).toBe("billanta/daily/");
    expect(createBackupDestinationSchema.parse({ type: "s3", s3 }).s3!.prefix).toBe("");
    expect(createBackupDestinationSchema.safeParse({ type: "s3", s3: { ...s3, endpoint: "http://minio.local" } }).success).toBe(false);
    expect(createBackupDestinationSchema.safeParse({ type: "s3" }).success).toBe(false);
  });

  it("limits retention to 1..365", () => {
    expect(createBackupDestinationSchema.safeParse({ type: "s3", s3, retentionCount: 0 }).success).toBe(false);
    expect(createBackupDestinationSchema.safeParse({ type: "s3", s3, retentionCount: 366 }).success).toBe(false);
    expect(createBackupDestinationSchema.safeParse({ type: "s3", s3, retentionCount: 30 }).success).toBe(true);
  });
});

function oauthService(env: Record<string, string>) {
  return new CloudOAuthService({ get: (k: string) => env[k] } as unknown as ConfigService);
}

describe("CloudOAuthService", () => {
  const env = { DROPBOX_CLIENT_ID: "dbx", DROPBOX_CLIENT_SECRET: "s", BACKEND_URL: "https://api.example.com/" };

  it("marks a provider without both env vars as unavailable", () => {
    expect(oauthService(env).availability()).toEqual({ google_drive: false, dropbox: true, onedrive: false });
    expect(oauthService({ ONEDRIVE_CLIENT_ID: "x" }).availability().onedrive).toBe(false);
    expect(() => oauthService(env).buildAuthorizeUrl("onedrive", "st")).toThrow("onedrive_unavailable");
  });

  it("asks Dropbox for an offline token and Microsoft for the app folder only", () => {
    const dbx = new URL(oauthService(env).buildAuthorizeUrl("dropbox", "st"));
    expect(dbx.searchParams.get("token_access_type")).toBe("offline");
    expect(dbx.searchParams.get("redirect_uri")).toBe("https://api.example.com/api/v1/backup-destinations/dropbox/callback");
    expect(dbx.searchParams.get("state")).toBe("st");
    const ms = new URL(oauthService({ ONEDRIVE_CLIENT_ID: "o", ONEDRIVE_CLIENT_SECRET: "s" }).buildAuthorizeUrl("onedrive", "st"));
    expect(ms.searchParams.get("scope")).toBe("offline_access Files.ReadWrite.AppFolder");
  });

  it("keeps only the refresh token from the code exchange, and fails without one", async () => {
    const service = oauthService(env);
    let sent = "";
    service.http = async (_url, init) => ((sent = String(init?.body)), new Response(JSON.stringify({ access_token: "a", refresh_token: "r" })));
    expect(await service.exchangeCode("dropbox", "c0de")).toBe("r");
    expect(sent).toContain("redirect_uri=https%3A%2F%2Fapi.example.com%2Fapi%2Fv1%2Fbackup-destinations%2Fdropbox%2Fcallback");
    service.http = async () => new Response(JSON.stringify({ access_token: "a" }));
    await expect(service.exchangeCode("dropbox", "c0de")).rejects.toThrow("no refresh_token");
  });
});

describe("verifyCloudState", () => {
  const jwt = new JwtService({ secret: "test-secret" });
  const tenantId = "66666666-7777-4888-9999-aaaaaaaaaaaa";

  it("returns the tenant of a state minted for this provider", () => {
    expect(verifyCloudState(jwt, jwt.sign({ tenantId, purpose: "backup-destinations-dropbox-oauth" }), "dropbox")).toBe(tenantId);
  });

  it("rejects a state minted for another provider or flow", () => {
    expect(() => verifyCloudState(jwt, jwt.sign({ tenantId, purpose: "backup-destinations-dropbox-oauth" }), "onedrive")).toThrow("not issued for this flow");
    expect(() => verifyCloudState(jwt, jwt.sign({ sub: tenantId, tenantId }), "dropbox")).toThrow("not issued for this flow");
  });

  it("rejects a forged or expired state", () => {
    const forged = new JwtService({ secret: "other" }).sign({ tenantId, purpose: "backup-destinations-dropbox-oauth" });
    expect(() => verifyCloudState(jwt, forged, "dropbox")).toThrow("Invalid or expired");
    const old = jwt.sign({ tenantId, purpose: "backup-destinations-dropbox-oauth", exp: Math.floor(Date.now() / 1000) - 10 });
    expect(() => verifyCloudState(jwt, old, "dropbox")).toThrow("Invalid or expired");
  });
});

describe("backup.ready notification", () => {
  const zip = Buffer.from("PK fake zip");
  const body = JSON.stringify(
    buildReadyNotification({
      destinationId: "d1",
      createdAt: new Date("2026-12-09T02:00:00Z"),
      filename: "billanta-zaloha-x.zip",
      contentType: "application/zip",
      size: zip.length,
      sha256: createHash("sha256").update(zip).digest("hex"),
      encrypted: false,
      url: downloadUrl("https://api.example.com/", "tok.sig"),
      expiresAt: new Date("2026-12-10T02:00:00Z"),
    }),
  );

  it("verifies with the destination secret the way the README tells receivers to", () => {
    const header = signWebhookPayload(body, "whsec");
    expect(verifyWebhookSignature(body, "whsec", header)).toBe(true);
    expect(verifyWebhookSignature(body.replace("d1", "d2"), "whsec", header)).toBe(false);
    expect(verifyWebhookSignature(body, "other", header)).toBe(false);
  });

  it("carries the link, its expiry and the file's hash", () => {
    const parsed = JSON.parse(body);
    expect(parsed).toMatchObject({ event: "backup.ready", version: 1, download: { url: "https://api.example.com/api/v1/backup-downloads/tok.sig", expiresAt: "2026-12-10T02:00:00.000Z" } });
    expect(parsed.file.sha256).toBe(createHash("sha256").update(zip).digest("hex"));
    expect(parsed.file.size).toBe(zip.length);
  });
});

describe("pruneOldBackups", () => {
  const name = (iso: string) => backupFilename(new Date(iso), "zip", true);

  function memoryStorage(names: string[]) {
    const removed: string[] = [];
    const storage: BackupStorage = {
      upload: async () => undefined,
      list: async () => names.map((n) => ({ name: n, id: `id-${n}` })),
      remove: async (f: StoredFile) => void removed.push(f.id),
      test: async () => undefined,
    };
    return { storage, removed };
  }

  it("removes the oldest own files beyond the limit by their storage id", async () => {
    const { storage, removed } = memoryStorage([name("2026-01-01T00:00:00Z"), "notes.txt", name("2026-03-01T00:00:00Z"), name("2026-02-01T00:00:00Z")]);
    expect(await pruneOldBackups(storage, 2)).toBe(1);
    expect(removed).toEqual([`id-${name("2026-01-01T00:00:00Z")}`]);
  });

  it("does not even list without a limit", async () => {
    const storage = { list: async () => { throw new Error("listed"); } } as unknown as BackupStorage;
    expect(await pruneOldBackups(storage, null)).toBe(0);
  });
});
