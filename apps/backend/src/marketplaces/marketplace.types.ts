import type { MarketplaceId } from "../../drizzle/schema";

export type { MarketplaceId };
export const MARKETPLACES: readonly MarketplaceId[] = ["allegro", "kaufland", "emag"];

/**
 * One order as every adapter hands it over, already in major currency units.
 * The mapping (marketplace-mapping.ts) decides VAT and review reasons from
 * this alone, so it is the only shape the rules need to know.
 */
export interface MarketplaceOrder {
  externalOrderId: string;
  orderedAt: Date | null;
  /** When the buyer paid; null for cash on delivery or an unknown payment. */
  paidAt: Date | null;
  currency: string;
  buyer: {
    name: string;
    /** A company name was given (with or without an ID). */
    companyName: string | null;
    email: string | null;
    phone: string | null;
    street: string | null;
    city: string | null;
    postalCode: string | null;
    /** ISO 3166-1 alpha-2, upper case; null when the marketplace sent none. */
    country: string | null;
    ico: string | null;
    /** VAT ID with its country prefix, as the buyer typed it. */
    dic: string | null;
  };
  lines: OrderLine[];
  shipping: OrderLine | null;
  /** Whether `unitPrice` includes VAT (Allegro, Kaufland) or not (eMAG). */
  prices: "gross" | "net";
  /** What the marketplace says the buyer paid in total, for a cross-check. */
  expectedTotal: number | null;
  /** Review codes the adapter itself found (see REVIEW_REASONS). */
  reviewReasons: ReviewReason[];
}

export interface OrderLine {
  description: string;
  quantity: number;
  unitPrice: number;
  /** The rate the marketplace states for the line, null when it states none. */
  vatRate: number | null;
  code?: string | null;
}

/** An order the adapter saw but that must never become an invoice from us. */
export interface SkippedOrder {
  externalOrderId: string;
  reason: "cancelled" | "marketplace_invoices" | "not_billable";
}

export type FetchedOrder = { kind: "order"; order: MarketplaceOrder } | { kind: "skip"; skipped: SkippedOrder };

/**
 * Stable codes stored on marketplace_orders.review_reasons and shown
 * translated in the dashboard. A draft with any of them is never auto-issued.
 */
export const REVIEW_REASONS = [
  "not_paid",
  "buyer_country_missing",
  "buyer_name_missing",
  "company_without_vat_id",
  "eu_b2b_cross_border",
  "eu_b2c_cross_border",
  "oss_rate",
  "oss_rate_unknown",
  "export_outside_eu",
  "vat_rate_missing",
  "vat_rate_unexpected",
  "shipping_mixed_rates",
  "total_mismatch",
  "rounding_difference",
  "no_lines",
  "discount_applied",
] as const;
export type ReviewReason = (typeof REVIEW_REASONS)[number];

/** What an adapter gets for one call: the decrypted credentials and a way to store refreshed ones. */
export interface AdapterContext {
  credentials: Record<string, string>;
  sandbox: boolean;
  region: string | null;
  fetch: typeof fetch;
  now: () => Date;
  /** Persist rotated tokens before anything else can fail (Allegro rotates its refresh token). */
  saveCredentials: (next: Record<string, string>) => Promise<void>;
  /** Orders already recorded for this company; their details are not fetched again. */
  isKnown: (externalOrderId: string) => Promise<boolean>;
}

export interface FetchResult {
  orders: FetchedOrder[];
  /** The cursor to store; unchanged when nothing new was seen. */
  cursor: string | null;
  /** More orders are waiting; the next sync carries on from `cursor`. */
  more: boolean;
}

export interface UploadInput {
  externalOrderId: string;
  invoiceNumber: string;
  pdf: Buffer;
  filename: string;
  /** Public PDF link of the invoice, for marketplaces that fetch the file themselves (eMAG). */
  publicPdfUrl: string;
}

export interface MarketplaceAdapter {
  readonly id: MarketplaceId;
  /** Orders paid since `cursor`. A null cursor only sets the starting point: no order before the connection is imported. */
  fetchOrders(ctx: AdapterContext, cursor: string | null): Promise<FetchResult>;
  uploadInvoice(ctx: AdapterContext, input: UploadInput): Promise<{ documentId: string | null }>;
}

/**
 * A marketplace refused or failed. `code` is stable and goes to
 * marketplace_connections.last_error / upload_error; `auth` means the
 * credentials no longer work and the connection needs the owner.
 */
export class MarketplaceApiError extends Error {
  constructor(
    readonly code: string,
    readonly status: number | null = null,
    readonly auth = false,
  ) {
    super(code);
  }
}
