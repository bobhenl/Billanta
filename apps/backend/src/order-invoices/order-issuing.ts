import { mayIssueOrders } from "../api-keys/api-key.util";
import type { AuthenticatedUser } from "../tenancy/tenant-context.middleware";

/**
 * Issuing invoices for paid orders straight from a platform (Tebex, an
 * e-shop builder) without a person clicking "Issue". It is the one place
 * where an API caller may issue, so every condition below has to hold, and
 * anything that doesn't fit falls back to a draft for review with the
 * reason, never to an error: the order still gets its invoice, a person
 * just issues it.
 *
 * AI never issues. The AI service JWT has no `apiKey` flag and may not call
 * the route at all (`aiServiceMayCall`), and the MCP tools only make
 * `pending_review` drafts (src/mcp/mcp-tools.ts).
 */

/** Per Prague day, across all apps and keys of the company. */
export const DEFAULT_DAILY_LIMIT = 50;
export const MAX_DAILY_LIMIT = 1000;

/**
 * One order's total in the home currency when the company set no cap of
 * its own: small-ticket sales (game ranks, digital goods) fit, a mistyped
 * price with an extra zero doesn't.
 */
const DEFAULT_MAX: Record<"CZK" | "EUR", number> = { CZK: 10_000, EUR: 400 };
const CEILING: Record<"CZK" | "EUR", number> = { CZK: 1_000_000, EUR: 40_000 };

/**
 * Country-pack companies (PLN, HUF, GBP, …) get the EUR figures as a plain number. In
 * currencies worth less than the euro that is a stricter cap, which only turns more orders
 * into drafts; in GBP/CHF/USD it is a little looser. Give each pack its own figures when it opens.
 */
const limitKey = (home: string): "CZK" | "EUR" => (home === "CZK" ? "CZK" : "EUR");
export const defaultMaxAmount = (home: string): number => DEFAULT_MAX[limitKey(home)];
export const maxAmountCeiling = (home: string): number => CEILING[limitKey(home)];

export const DRAFT_REASONS = [
  "issue_not_requested",
  "scope_missing",
  "order_issuing_off",
  "issuer_missing",
  "daily_limit_reached",
  "amount_over_limit",
  "rate_unavailable",
  "issue_failed",
] as const;
export type DraftReason = (typeof DRAFT_REASONS)[number];

export interface OrderIssueInput {
  /** The caller asked for an issued invoice (`issue: true`). */
  issueRequested: boolean;
  scopes: readonly string[];
  /** `tenants.order_issuing_enabled_at`: the company's own switch. */
  enabledAt: Date | null;
  /** The owner or admin who switched it on is still one (they become "issued by"). */
  issuerActive: boolean;
  issuedToday: number;
  dailyLimit: number;
  /** The order total in the home currency; null when the rate is unknown. */
  totalHome: number | null;
  maxAmount: number;
}

/** Issue, or stay a draft and say why. The order of checks is the order a company would fix them in. */
export function orderIssueDecision(input: OrderIssueInput): { issue: true } | { issue: false; reason: DraftReason } {
  if (!input.issueRequested) return { issue: false, reason: "issue_not_requested" };
  if (!mayIssueOrders(input.scopes)) return { issue: false, reason: "scope_missing" };
  if (!input.enabledAt) return { issue: false, reason: "order_issuing_off" };
  if (!input.issuerActive) return { issue: false, reason: "issuer_missing" };
  if (input.issuedToday >= input.dailyLimit) return { issue: false, reason: "daily_limit_reached" };
  if (input.totalHome === null) return { issue: false, reason: "rate_unavailable" };
  if (input.totalHome > input.maxAmount + 0.005) return { issue: false, reason: "amount_over_limit" };
  return { issue: true };
}

export function effectiveMaxAmount(stored: string | number | null | undefined, home: string): number {
  return stored == null ? defaultMaxAmount(home) : Number(stored);
}

/**
 * Whose orders these are, for idempotency: one app (all its companies'
 * tokens) or one API key. Two platforms may both have an order "1001".
 */
export function orderCredential(user: Pick<AuthenticatedUser, "id" | "oauthClientId">): string {
  return user.oauthClientId ? `oauth:${user.oauthClientId}` : `key:${user.id}`;
}
