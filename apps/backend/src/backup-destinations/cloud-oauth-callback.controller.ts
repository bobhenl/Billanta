import { BadRequestException, Controller, Get, Logger, NotFoundException, Param, Query, Res, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import type { Response } from "express";
import { BackupDestinationsService } from "./backup-destinations.service";
import { CLOUD_OAUTH_STATE_PURPOSE, CloudOAuthService, type CloudOAuthType } from "./cloud-oauth.service";

/**
 * Dropbox and OneDrive redirect back here after consent. Like
 * `GoogleDriveCallbackController`, a separate class that is NOT in the
 * tenant middleware's `forRoutes(...)`: the browser follows the provider's
 * redirect without our bearer token, so the tenant comes only from the
 * signed, purpose-tagged `state`.
 */
@Controller("v1/backup-destinations")
export class CloudOAuthCallbackController {
  private readonly logger = new Logger(CloudOAuthCallbackController.name);

  constructor(
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
    private readonly cloudOAuth: CloudOAuthService,
    private readonly backupDestinationsService: BackupDestinationsService,
  ) {}

  @Get(":provider/callback")
  async callback(
    @Param("provider") provider: string,
    @Query("code") code: string | undefined,
    @Query("state") state: string | undefined,
    @Query("error") error: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    if (provider !== "dropbox" && provider !== "onedrive") throw new NotFoundException();
    if (error) {
      this.logger.warn(`${provider} OAuth consent declined/errored: ${error}`);
      res.redirect(this.settingsUrl("error", error === "access_denied" ? "access_denied" : `${provider}_failed`));
      return;
    }
    if (!code || !state) throw new BadRequestException("Missing code or state in OAuth callback");

    const tenantId = verifyCloudState(this.jwtService, state, provider);
    let refreshToken: string;
    try {
      refreshToken = await this.cloudOAuth.exchangeCode(provider, code);
    } catch (err) {
      this.logger.warn(`${provider} code exchange failed: ${(err as Error).message}`);
      res.redirect(this.settingsUrl("error", `${provider}_failed`));
      return;
    }
    await this.backupDestinationsService.createOrReplaceOAuthDestination(tenantId, provider, refreshToken);
    res.redirect(this.settingsUrl("connected", provider));
  }

  private settingsUrl(param: "connected" | "error", value: string): string {
    const siteUrl = this.config.get<string>("NEXT_PUBLIC_SITE_URL") ?? "http://localhost:3001";
    return `${siteUrl}/settings/backup?${param}=${encodeURIComponent(value)}`;
  }
}

/** The tenant from a `state` this app signed for exactly this provider's flow. */
export function verifyCloudState(jwt: JwtService, state: string, provider: CloudOAuthType): string {
  let payload: unknown;
  try {
    payload = jwt.verify(state, { algorithms: ["HS256"] });
  } catch {
    throw new UnauthorizedException("Invalid or expired OAuth state");
  }
  const record = (payload ?? {}) as Record<string, unknown>;
  if (typeof record.tenantId !== "string" || record.purpose !== CLOUD_OAUTH_STATE_PURPOSE[provider]) {
    throw new UnauthorizedException("OAuth state was not issued for this flow");
  }
  return record.tenantId;
}
