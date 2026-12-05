import type { MarketplaceId } from "./marketplace.types";

/**
 * App credentials the platform owner registers once per marketplace (see
 * apps/backend/.env.example). A marketplace whose variables are unset is hidden
 * in the dashboard and refused by the API with `marketplace_not_configured`.
 */
export function allegroApp(sandbox: boolean): { clientId: string; clientSecret: string } | null {
  const clientId = sandbox ? process.env.ALLEGRO_SANDBOX_CLIENT_ID : process.env.ALLEGRO_CLIENT_ID;
  const clientSecret = sandbox ? process.env.ALLEGRO_SANDBOX_CLIENT_SECRET : process.env.ALLEGRO_CLIENT_SECRET;
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

/** Kaufland lets a multi-tenant tool call the Seller API only as a registered software partner. */
export function kauflandPartner(): { clientKey: string; secretKey: string } | null {
  const clientKey = process.env.KAUFLAND_PARTNER_CLIENT_KEY;
  const secretKey = process.env.KAUFLAND_PARTNER_SECRET_KEY;
  return clientKey && secretKey ? { clientKey, secretKey } : null;
}

/**
 * eMAG has no app registration, but every seller has to whitelist the IP
 * addresses that call its API. Off until the owner has a fixed egress IP to
 * give sellers (EMAG_EGRESS_IP, shown on the connect form).
 */
export function emagEgressIp(): string | null {
  return process.env.EMAG_ENABLED === "true" ? (process.env.EMAG_EGRESS_IP ?? null) : null;
}

export function marketplaceAvailability(): Record<MarketplaceId, boolean> & { allegroSandbox: boolean } {
  return {
    allegro: allegroApp(false) != null,
    allegroSandbox: allegroApp(true) != null,
    kaufland: kauflandPartner() != null,
    emag: process.env.EMAG_ENABLED === "true",
  };
}

/** Whether this server can still talk to the marketplace of a stored connection (sandbox Allegro has its own app). */
export function connectionAvailable(conn: { marketplace: MarketplaceId; sandbox: boolean }): boolean {
  const available = marketplaceAvailability();
  return conn.marketplace === "allegro" && conn.sandbox ? available.allegroSandbox : available[conn.marketplace];
}

function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3100").replace(/\/$/, "");
}

/** Where Allegro sends the seller back; must match the redirect URI registered with the app. */
export function allegroRedirectUrl(): string {
  return process.env.ALLEGRO_REDIRECT_URL ?? `${siteUrl()}/settings/marketplaces/allegro-callback`;
}

/** Public PDF link of an issued invoice (PublicInvoicesController), for eMAG to fetch. */
export function publicPdfUrl(publicToken: string): string {
  return `${siteUrl()}/api/v1/public/invoices/${publicToken}/pdf`;
}

/** Allegro rejects calls without an identifying User-Agent; the others ask for one too. */
export const USER_AGENT = "Billanta/1.0 (+https://billanta.com)";

export const MARKETPLACE_NAMES: Record<MarketplaceId, string> = { allegro: "Allegro", kaufland: "Kaufland", emag: "eMAG" };
