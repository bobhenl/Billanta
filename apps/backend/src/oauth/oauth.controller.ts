import { Body, Controller, Get, Headers, HttpCode, HttpException, HttpStatus, Ip, Param, Post, Query, Req, Res, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import type { TenantScopedRequest } from "../tenancy/tenant-context.middleware";
import { AuthorizeDto } from "./dto/oauth.dto";
import { OAuthService, type TokenRequest } from "./oauth.service";
import { clientCredentials, parseRegistration } from "./oauth.util";
import { SlidingWindowLimiter, visitorIp } from "../guest-invoices/guest-limits";

/**
 * Registration is open to anyone (that is what lets Claude or Cursor connect
 * without a developer account), so it is rate limited per address and in
 * total. A registered app can do nothing until an owner or admin approves it.
 * The per-address limit is generous: Claude.ai registers from its own
 * servers, so many people adding the connector share one address.
 */
const REGISTER_WINDOW_MS = 60 * 60 * 1000;
export const registerLimits = {
  perVisitor: new SlidingWindowLimiter(REGISTER_WINDOW_MS, 120),
  total: new SlidingWindowLimiter(REGISTER_WINDOW_MS, 1000),
};

/** Tokens and their answers must never sit in a cache (RFC 6749 §5.1). */
function noStore(res: Response) {
  res.set({ "Cache-Control": "no-store", Pragma: "no-cache" });
}

/**
 * The OAuth endpoints a platform's server calls: no session, the client
 * authenticates itself (Basic or body), form-encoded or JSON bodies.
 */
@ApiTags("oauth")
@Controller("v1/oauth")
export class OAuthController {
  constructor(private readonly oauth: OAuthService) {}

  @Post("token")
  @HttpCode(200)
  @ApiOperation({
    summary: "Exchange an authorization code (PKCE) or a refresh token for an access token",
    description:
      "grant_type=authorization_code with code, redirect_uri and code_verifier, or grant_type=refresh_token. " +
      "Every refresh returns a new refresh token; the old one stops working, and presenting it again disconnects the app.",
  })
  async token(@Headers("authorization") authorization: string | undefined, @Body() body: Record<string, unknown>, @Res({ passthrough: true }) res: Response) {
    noStore(res);
    const { clientId, clientSecret } = clientCredentials(authorization, body ?? {});
    const client = await this.oauth.authenticateClient(clientId, clientSecret);
    return this.oauth.token(client, (body ?? {}) as TokenRequest);
  }

  @Post("revoke")
  @HttpCode(200)
  @ApiOperation({ summary: "Revoke an access or refresh token (RFC 7009)" })
  async revoke(@Headers("authorization") authorization: string | undefined, @Body() body: Record<string, unknown>, @Res({ passthrough: true }) res: Response) {
    noStore(res);
    const { clientId, clientSecret } = clientCredentials(authorization, body ?? {});
    const client = await this.oauth.authenticateClient(clientId, clientSecret);
    await this.oauth.revokeToken(client, typeof body?.token === "string" ? body.token : undefined);
    return {};
  }

  @Post("register")
  @HttpCode(201)
  @ApiOperation({
    summary: "Dynamic client registration for AI assistants (RFC 7591)",
    description: "Used by MCP clients such as Claude. The app gets read/write at most, its tokens work on /api/v1/mcp only, and an owner or admin has to approve it.",
  })
  async register(@Ip() ip: string, @Req() req: TenantScopedRequest, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    noStore(res);
    const parsed = parseRegistration(body);
    if ("error" in parsed) throw new HttpException(parsed, HttpStatus.BAD_REQUEST);
    if (!registerLimits.perVisitor.hit(visitorIp(ip, req)) || !registerLimits.total.hit("all")) {
      throw new HttpException({ error: "rate_limited", error_description: "Too many registrations, try again later" }, HttpStatus.TOO_MANY_REQUESTS);
    }
    return this.oauth.registerDynamicClient(parsed);
  }

  /** For the consent screen, before a company is chosen. */
  @Get("clients/:clientId")
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: "The app a consent screen asks about, checked against its redirect URI and scopes" })
  describe(@Param("clientId") clientId: string, @Query("redirect_uri") redirectUri = "", @Query("scope") scope?: string) {
    return this.oauth.describeClient(clientId, redirectUri, scope);
  }
}

/** The consent screen's Allow / Deny, as the company chosen there (X-Tenant-Id). */
@ApiTags("oauth")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller("v1/oauth/authorize")
export class OAuthAuthorizeController {
  constructor(private readonly oauth: OAuthService) {}

  @Post()
  @HttpCode(200)
  @ApiOperation({ summary: "Connect an app to the company (owner or admin) and get the redirect back to it with a code" })
  authorize(@Req() req: TenantScopedRequest, @Body() dto: AuthorizeDto) {
    return this.oauth.authorize(req.tenantDb!, req.user!, dto);
  }
}
