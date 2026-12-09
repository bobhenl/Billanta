import { AiController } from "../ai/ai.controller";
import { InvoiceTemplatesController } from "../invoice-templates/invoice-templates.controller";
import { InvoicesController } from "../invoices/invoices.controller";
import { TimeTrackingController } from "../time-tracking/time-tracking.controller";

/**
 * The REST controllers that resolve an `sk_live_` key or a `bat_` OAuth
 * token (`ApiKeyOrJwtTenantContextMiddleware` in AppModule). Within them,
 * only the handlers behind `CombinedAuthGuard` take a key. The public API
 * reference (src/openapi/public-openapi.ts) is built from this same list, so
 * a controller added here shows up in the docs and one left out never does.
 */
export const API_KEY_CONTROLLERS = [InvoicesController, AiController, InvoiceTemplatesController, TimeTrackingController];
