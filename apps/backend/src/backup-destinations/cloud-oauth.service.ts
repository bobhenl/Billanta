import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { OAuthBackupType } from "./backup-format";
import type { OAuthClient } from "./storage/google-drive.storage";
import { MICROSOFT_TOKEN_URL, ONEDRIVE_SCOPE } from "./storage/onedrive.storage";
import { defaultFetch, ensureOk, type HttpFetch } from "./storage/storage";

export type CloudOAuthType = Exclude<OAuthBackupType, "google_drive">;

/** `purpose` of the signed `state`, one per provider, so a state minted for one flow is useless in another. */
export const CLOUD_OAUTH_STATE_PURPOSE: Record<CloudOAuthType, string> = {
  dropbox: "backup-destinations-dropbox-oauth",
  onedrive: "backup-destinations-onedrive-oauth",
};

/** Env names per provider. Missing ones make the destination "unavailable", never an error page. */
const ENV: Record<OAuthBackupType, [string, string]> = {
  google_drive: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
  dropbox: ["DROPBOX_CLIENT_ID", "DROPBOX_CLIENT_SECRET"],
  onedrive: ["ONEDRIVE_CLIENT_ID", "ONEDRIVE_CLIENT_SECRET"],
};

const CALLBACK_SEGMENT: Record<OAuthBackupType, string> = { google_drive: "google-drive", dropbox: "dropbox", onedrive: "onedrive" };

/**
 * Dropbox and OneDrive consent flows for backups, the same shape as
 * `GoogleDriveOAuthService`: a signed `state` carries the tenant, the
 * provider redirects to our callback, and only the refresh token is kept
 * (encrypted). Both ask for the app-folder scope only: Billanta writes into
 * `Apps/<app name>` and cannot read the rest of the account.
 */
@Injectable()
export class CloudOAuthService {
  /** Replaced by a mock in specs; Nest would try to inject a constructor parameter. */
  http: HttpFetch = defaultFetch;

  constructor(private readonly config: ConfigService) {}

  clientFor(type: OAuthBackupType): OAuthClient | null {
    const [idVar, secretVar] = ENV[type];
    const clientId = this.config.get<string>(idVar);
    const clientSecret = this.config.get<string>(secretVar);
    return clientId && clientSecret ? { clientId, clientSecret } : null;
  }

  /** Which OAuth destinations this deployment can offer. */
  availability(): Record<OAuthBackupType, boolean> {
    return {
      google_drive: this.clientFor("google_drive") !== null,
      dropbox: this.clientFor("dropbox") !== null,
      onedrive: this.clientFor("onedrive") !== null,
    };
  }

  /** Must match the redirect URI registered with the provider exactly. */
  callbackUrl(type: OAuthBackupType): string {
    const backendUrl = (this.config.get<string>("BACKEND_URL") ?? "http://localhost:3000").replace(/\/+$/, "");
    return `${backendUrl}/api/v1/backup-destinations/${CALLBACK_SEGMENT[type]}/callback`;
  }

  private requireClient(type: CloudOAuthType): OAuthClient {
    const client = this.clientFor(type);
    if (!client) throw new Error(`${type}_unavailable`);
    return client;
  }

  buildAuthorizeUrl(type: CloudOAuthType, state: string): string {
    const { clientId } = this.requireClient(type);
    if (type === "dropbox") {
      const params = new URLSearchParams({
        client_id: clientId,
        redirect_uri: this.callbackUrl(type),
        response_type: "code",
        // Without it Dropbox issues only a short-lived token, useless for a nightly job.
        token_access_type: "offline",
        state,
      });
      return `https://www.dropbox.com/oauth2/authorize?${params}`;
    }
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: this.callbackUrl(type),
      response_type: "code",
      response_mode: "query",
      scope: ONEDRIVE_SCOPE,
      state,
    });
    return `https://login.microsoftonline.com/common/oauth2/v2.0/authorize?${params}`;
  }

  /** Trades the callback's `code` for a refresh token; throws when the provider gives none. */
  async exchangeCode(type: CloudOAuthType, code: string): Promise<string> {
    const client = this.requireClient(type);
    const url = type === "dropbox" ? "https://api.dropboxapi.com/oauth2/token" : MICROSOFT_TOKEN_URL;
    const body = new URLSearchParams({
      code,
      grant_type: "authorization_code",
      client_id: client.clientId,
      client_secret: client.clientSecret,
      redirect_uri: this.callbackUrl(type),
      ...(type === "onedrive" ? { scope: ONEDRIVE_SCOPE } : {}),
    });
    const res = await ensureOk(
      await this.http(url, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: body.toString() }),
      `${type} authorization-code exchange`,
    );
    const data = (await res.json()) as { refresh_token?: string };
    if (!data.refresh_token) throw new Error(`${type} returned no refresh_token`);
    return data.refresh_token;
  }
}
