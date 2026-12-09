import type { OAuthClient } from "./google-drive.storage";
import { type BackupStorage, defaultFetch, ensureOk, type HttpFetch, refreshAccessToken, type StoredFile } from "./storage";

/** One `files/upload` call takes up to 150 MB; bigger files go through an upload session. */
export const DROPBOX_SINGLE_UPLOAD_LIMIT = 150 * 1024 * 1024;
const SESSION_CHUNK = 64 * 1024 * 1024;

/**
 * The company's Dropbox, as an "App folder" app: every path is inside
 * `Apps/<app name>/`, Billanta cannot see the rest of the Dropbox. The app
 * needs the scopes `files.content.write`, `files.content.read` and
 * `files.metadata.read` (set in the Dropbox App Console, not per request).
 */
export class DropboxStorage implements BackupStorage {
  private accessToken: string | null = null;

  constructor(
    private readonly refreshToken: string,
    private readonly client: OAuthClient,
    private readonly http: HttpFetch = defaultFetch,
    private readonly chunkSize = SESSION_CHUNK,
    private readonly singleUploadLimit = DROPBOX_SINGLE_UPLOAD_LIMIT,
  ) {}

  private async token(): Promise<string> {
    if (!this.accessToken) {
      const { accessToken } = await refreshAccessToken(
        this.http,
        "https://api.dropboxapi.com/oauth2/token",
        { client_id: this.client.clientId, client_secret: this.client.clientSecret, refresh_token: this.refreshToken },
        "Dropbox",
      );
      this.accessToken = accessToken;
    }
    return this.accessToken;
  }

  private async rpc(endpoint: string, args: unknown, what: string): Promise<Response> {
    return ensureOk(
      await this.http(`https://api.dropboxapi.com/2/${endpoint}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${await this.token()}`, "Content-Type": "application/json" },
        body: JSON.stringify(args),
      }),
      what,
    );
  }

  private async content(endpoint: string, args: unknown, data: Buffer, what: string): Promise<Response> {
    return ensureOk(
      await this.http(`https://content.dropboxapi.com/2/${endpoint}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${await this.token()}`,
          "Content-Type": "application/octet-stream",
          // Non-ASCII must be escaped in this header (Dropbox's "HTTP header safe JSON").
          "Dropbox-API-Arg": JSON.stringify(args).replace(/[\u007f-￿]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`),
        },
        body: data,
      }),
      what,
    );
  }

  async upload(name: string, data: Buffer): Promise<void> {
    const commit = { path: `/${name}`, mode: "add", autorename: true, mute: true };
    if (data.length <= this.singleUploadLimit) {
      await this.content("files/upload", commit, data, "Dropbox upload");
      return;
    }
    const start = await this.content("files/upload_session/start", { close: false }, data.subarray(0, this.chunkSize), "Dropbox upload");
    const { session_id } = (await start.json()) as { session_id: string };
    let offset = Math.min(this.chunkSize, data.length);
    while (data.length - offset > this.chunkSize) {
      await this.content("files/upload_session/append_v2", { cursor: { session_id, offset }, close: false }, data.subarray(offset, offset + this.chunkSize), "Dropbox upload");
      offset += this.chunkSize;
    }
    await this.content("files/upload_session/finish", { cursor: { session_id, offset }, commit }, data.subarray(offset), "Dropbox upload");
  }

  async list(): Promise<StoredFile[]> {
    const files: StoredFile[] = [];
    let res = await this.rpc("files/list_folder", { path: "", recursive: false }, "Dropbox list");
    for (;;) {
      const data = (await res.json()) as { entries: Array<{ ".tag": string; name: string; path_lower: string }>; cursor: string; has_more: boolean };
      for (const e of data.entries) if (e[".tag"] === "file") files.push({ name: e.name, id: e.path_lower });
      if (!data.has_more) return files;
      res = await this.rpc("files/list_folder/continue", { cursor: data.cursor }, "Dropbox list");
    }
  }

  async remove(file: StoredFile): Promise<void> {
    await this.rpc("files/delete_v2", { path: file.id }, "Dropbox delete");
  }

  async test(): Promise<void> {
    await this.rpc("files/list_folder", { path: "", recursive: false, limit: 1 }, "Dropbox");
  }
}
