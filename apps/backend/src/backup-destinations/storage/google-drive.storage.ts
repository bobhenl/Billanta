import { randomBytes } from "node:crypto";
import { type BackupStorage, defaultFetch, ensureOk, type HttpFetch, refreshAccessToken, type StoredFile } from "./storage";

export interface OAuthClient {
  clientId: string;
  clientSecret: string;
}

/**
 * The company's Google Drive, on the `drive.file` scope: Billanta sees only
 * the files it created, so listing for retention never shows (or deletes)
 * anything else. Written from Google's documented OAuth2 and Drive v3
 * contracts (token refresh, multipart upload, files.list, files.delete).
 */
export class GoogleDriveStorage implements BackupStorage {
  private accessToken: string | null = null;

  constructor(
    private readonly refreshToken: string,
    private readonly client: OAuthClient,
    private readonly folderId: string | null,
    private readonly http: HttpFetch = defaultFetch,
  ) {}

  private async token(): Promise<string> {
    if (!this.accessToken) {
      const { accessToken } = await refreshAccessToken(
        this.http,
        "https://oauth2.googleapis.com/token",
        { client_id: this.client.clientId, client_secret: this.client.clientSecret, refresh_token: this.refreshToken },
        "Google",
      );
      this.accessToken = accessToken;
    }
    return this.accessToken;
  }

  async upload(name: string, data: Buffer, contentType: string): Promise<void> {
    const metadata: Record<string, unknown> = { name, mimeType: contentType };
    if (this.folderId) metadata.parents = [this.folderId];
    const boundary = `faktur-${randomBytes(16).toString("hex")}`;
    const body = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n` +
          `--${boundary}\r\nContent-Type: ${contentType}\r\n\r\n`,
      ),
      data,
      Buffer.from(`\r\n--${boundary}--`),
    ]);
    await ensureOk(
      await this.http("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart", {
        method: "POST",
        headers: { Authorization: `Bearer ${await this.token()}`, "Content-Type": `multipart/related; boundary=${boundary}` },
        body,
      }),
      "Google Drive upload",
    );
  }

  async list(): Promise<StoredFile[]> {
    const q = [`name contains 'billanta-zaloha-'`, "trashed = false", ...(this.folderId ? [`'${this.folderId.replace(/'/g, "\\'")}' in parents`] : [])].join(" and ");
    const files: StoredFile[] = [];
    let pageToken: string | undefined;
    do {
      const params = new URLSearchParams({ q, fields: "nextPageToken,files(id,name)", pageSize: "1000", ...(pageToken ? { pageToken } : {}) });
      const res = await ensureOk(
        await this.http(`https://www.googleapis.com/drive/v3/files?${params}`, { headers: { Authorization: `Bearer ${await this.token()}` } }),
        "Google Drive list",
      );
      const data = (await res.json()) as { nextPageToken?: string; files?: Array<{ id: string; name: string }> };
      for (const f of data.files ?? []) files.push({ id: f.id, name: f.name });
      pageToken = data.nextPageToken;
    } while (pageToken);
    return files;
  }

  async remove(file: StoredFile): Promise<void> {
    await ensureOk(
      await this.http(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${await this.token()}` },
      }),
      "Google Drive delete",
    );
  }

  async test(): Promise<void> {
    const params = new URLSearchParams({ pageSize: "1", fields: "files(id)" });
    await ensureOk(
      await this.http(`https://www.googleapis.com/drive/v3/files?${params}`, { headers: { Authorization: `Bearer ${await this.token()}` } }),
      "Google Drive",
    );
  }
}
