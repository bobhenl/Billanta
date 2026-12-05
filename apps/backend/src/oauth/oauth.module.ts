import { Module } from "@nestjs/common";
import { OrderIssuingSettingsService } from "../order-invoices/order-issuing-settings.service";
import { PlatformAdminGuard } from "../partners/platform-admin.guard";
import { AdminOAuthClientsController } from "./admin-oauth-clients.controller";
import { OAuthAuthorizeController, OAuthController } from "./oauth.controller";
import { OAuthService } from "./oauth.service";
import { PlatformConnectionsController } from "./platform-connections.controller";

/**
 * Billanta for platforms: OAuth apps (staff), consent, the token endpoint
 * and Settings → Connected apps. The tokens themselves are checked on the
 * API key path (ApiKeysService.validateKey).
 */
@Module({
  controllers: [OAuthController, OAuthAuthorizeController, PlatformConnectionsController, AdminOAuthClientsController],
  providers: [OAuthService, OrderIssuingSettingsService, PlatformAdminGuard],
})
export class OAuthModule {}
