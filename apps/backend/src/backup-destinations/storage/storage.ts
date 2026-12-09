/**
 * One place a backup file goes. Every file destination (Google Drive,
 * Dropbox, OneDrive, S3-compatible, GitHub, SFTP) implements the same four
 * calls, so the export, the retention pruning and "test connection" are
 * written once in `ExportService`.
 */
export interface StoredFile {
  name: string;
  /** Whatever the storage needs to delete it (file id, key, path, release id). */
  id: string;
}

export interface BackupStorage {
  upload(name: string, data: Buffer, contentType: string): Promise<void>;
  /** Files in the backup folder; callers filter to our own names before deleting. */
  list(): Promise<StoredFile[]>;
  remove(file: StoredFile): Promise<void>;
  /** Proves the credentials and the target work without leaving anything behind. */
  test(): Promise<void>;
}

/** `fetch`, injectable so the clients are tested on mocks, never on the network. */
export type HttpFetch = (url: string, init?: RequestInit) => Promise<Response>;

export const defaultFetch: HttpFetch = (url, init) => fetch(url, { ...init, signal: init?.signal ?? AbortSignal.timeout(120_000) });

/** Throws a readable error (status + the start of the body) for a non-2xx response. */
export async function ensureOk(res: Response, what: string): Promise<Response> {
  if (res.ok) return res;
  const body = (await res.text().catch(() => "")).slice(0, 300);
  throw new Error(`${what} failed: HTTP ${res.status}${body ? ` – ${body}` : ""}`);
}

/** Exchanges a refresh token for an access token at an OAuth token endpoint (Google, Dropbox, Microsoft). */
export async function refreshAccessToken(
  http: HttpFetch,
  tokenUrl: string,
  params: Record<string, string>,
  what: string,
): Promise<{ accessToken: string; refreshToken?: string }> {
  const res = await ensureOk(
    await http(tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "refresh_token", ...params }).toString(),
    }),
    `${what} token refresh`,
  );
  const data = (await res.json()) as { access_token?: string; refresh_token?: string };
  if (!data.access_token) throw new Error(`${what} token refresh returned no access_token`);
  return { accessToken: data.access_token, refreshToken: data.refresh_token };
}
