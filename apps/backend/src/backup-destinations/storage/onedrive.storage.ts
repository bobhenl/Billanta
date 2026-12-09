import type { OAuthClient } from "./google-drive.storage";
import { type BackupStorage, defaultFetch, ensureOk, type HttpFetch, refreshAccessToken, type StoredFile } from "./storage";

const GRAPH = "https://graph.microsoft.com/v1.0";
export const ONEDRIVE_SCOPE = "offline_access Files.ReadWrite.AppFolder";
export const MICROSOFT_TOKEN_URL = "https://login.microsoftonline.com/common/oauth2/v2.0/token";

/** Upload-session chunks must be a multiple of 320 KiB; 10 MiB = 32 × 320 KiB. */
export const ONEDRIVE_CHUNK = 32 * 320 * 1024;

/**
 * The company's OneDrive (personal or work), on `Files.ReadWrite.AppFolder`:
 * Billanta writes only into its own app folder (`Apps/<app name>`), the rest
 * of the drive stays out of reach. Microsoft rotates refresh tokens, so every
 * refresh hands the new one to `onRefreshToken` to be stored.
 */
export class OneDriveStorage implements BackupStorage {
  private accessToken: string | null = null;

  constructor(
    private readonly refreshToken: string,
    private readonly client: OAuthClient,
    private readonly onRefreshToken: (token: string) => Promise<void>,
    private readonly http: HttpFetch = defaultFetch,
    private readonly chunkSize = ONEDRIVE_CHUNK,
  ) {}

  private async token(): Promise<string> {
    if (!this.accessToken) {
      const { accessToken, refreshToken } = await refreshAccessToken(
        this.http,
        MICROSOFT_TOKEN_URL,
        { client_id: this.client.clientId, client_secret: this.client.clientSecret, refresh_token: this.refreshToken, scope: ONEDRIVE_SCOPE },
        "Microsoft",
      );
      this.accessToken = accessToken;
      if (refreshToken && refreshToken !== this.refreshToken) await this.onRefreshToken(refreshToken);
    }
    return this.accessToken;
  }

  private async auth(): Promise<Record<string, string>> {
    return { Authorization: `Bearer ${await this.token()}` };
  }

  async upload(name: string, data: Buffer): Promise<void> {
    const session = await ensureOk(
      await this.http(`${GRAPH}/me/drive/special/approot:/${encodeURIComponent(name)}:/createUploadSession`, {
        method: "POST",
        headers: { ...(await this.auth()), "Content-Type": "application/json" },
        body: JSON.stringify({ item: { "@microsoft.graph.conflictBehavior": "rename" } }),
      }),
      "OneDrive upload",
    );
    const { uploadUrl } = (await session.json()) as { uploadUrl: string };
    // The upload URL is pre-authorised; sending the bearer token to it is not allowed.
    for (let offset = 0; offset < data.length; offset += this.chunkSize) {
      const chunk = data.subarray(offset, offset + this.chunkSize);
      await ensureOk(
        await this.http(uploadUrl, {
          method: "PUT",
          headers: { "Content-Length": String(chunk.length), "Content-Range": `bytes ${offset}-${offset + chunk.length - 1}/${data.length}` },
          body: chunk,
        }),
        "OneDrive upload",
      );
    }
  }

  async list(): Promise<StoredFile[]> {
    const files: StoredFile[] = [];
    let url: string | undefined = `${GRAPH}/me/drive/special/approot/children?$select=id,name,file&$top=999`;
    while (url) {
      const res = await ensureOk(await this.http(url, { headers: await this.auth() }), "OneDrive list");
      const data = (await res.json()) as { value: Array<{ id: string; name: string; file?: unknown }>; "@odata.nextLink"?: string };
      for (const item of data.value) if (item.file) files.push({ id: item.id, name: item.name });
      url = data["@odata.nextLink"];
    }
    return files;
  }

  async remove(file: StoredFile): Promise<void> {
    await ensureOk(
      await this.http(`${GRAPH}/me/drive/items/${encodeURIComponent(file.id)}`, { method: "DELETE", headers: await this.auth() }),
      "OneDrive delete",
    );
  }

  async test(): Promise<void> {
    await ensureOk(await this.http(`${GRAPH}/me/drive/special/approot?$select=id`, { headers: await this.auth() }), "OneDrive");
  }
}
