import type { EInvoiceDocumentType, OutgoingEInvoiceStatus } from "../../drizzle/schema";

/**
 * What Billanta needs from a certified Peppol access point provider. The
 * provider runs the access point, the SMP registration and (in SK) the report
 * to FR SR; we generate the UBL ourselves and keep the archive. Kept this
 * small on purpose so that switching providers means one new class, not a
 * new flow. See docs/peppol.md for the chosen provider.
 */
export interface EInvoiceProvider {
  /** Stable key stored in the `provider` columns, e.g. "fake", "recommand". */
  readonly key: string;

  /**
   * Registers a company as a receiving and sending participant
   * (`0245:<DIČ>` for SK, `0208:<KBO>` for BE…) in the provider's SMP. May
   * finish asynchronously: `pending` now, `registered` later through a
   * webhook, often after the company verified itself at `actionUrl`.
   */
  registerParticipant(input: RegisterParticipantInput): Promise<RegisterParticipantResult>;

  /** Hands one UBL document to the provider for delivery and reporting. */
  sendDocument(input: SendDocumentInput): Promise<SendDocumentResult>;

  /** Polls the delivery status, for providers or moments without a webhook. */
  getStatus(messageId: string): Promise<DeliveryStatusUpdate>;

  /**
   * Verifies and parses a webhook call. Must reject anything whose signature
   * does not check out: the caller trusts the result to pick a tenant. Async
   * for providers whose webhook only names a document that has to be fetched.
   */
  parseWebhook(request: WebhookRequest): WebhookEvent[] | Promise<WebhookEvent[]>;
}

export interface RegisterParticipantInput {
  /** `scheme:id`, e.g. `0208:0202239951`. */
  participantId: string;
  legalName: string;
  countryCode: string;
  /** IČO / enterprise number, which providers use for their own KYC. */
  companyId?: string | null;
  /** VAT number with its country prefix. */
  vatNumber?: string | null;
  address?: { street?: string | null; postalCode?: string | null; city?: string | null };
  /** An earlier registration at this provider being retried. */
  providerRef?: string | null;
}

export interface RegisterParticipantResult {
  status: "pending" | "registered" | "failed";
  providerRef?: string;
  /** Where the company owner finishes the registration (identity check), when the provider needs that. */
  actionUrl?: string;
  error?: string;
}

export interface SendDocumentInput {
  senderParticipantId: string;
  /** The provider's ID of the sending company, from the registration. */
  senderProviderRef?: string | null;
  receiverParticipantId: string;
  documentType: EInvoiceDocumentType;
  xml: string;
  /**
   * Same for every retry of the same document, so a send whose outcome got
   * lost cannot go out twice where the provider supports idempotency keys.
   */
  idempotencyKey: string;
}

export interface SendDocumentResult {
  messageId: string;
  status: OutgoingEInvoiceStatus;
  reason?: string;
}

export interface DeliveryStatusUpdate {
  messageId: string;
  status: OutgoingEInvoiceStatus;
  reason?: string;
  occurredAt: Date;
}

export interface IncomingDocument {
  messageId: string;
  senderParticipantId: string;
  receiverParticipantId: string;
  xml: string;
  receivedAt: Date;
}

export interface WebhookRequest {
  headers: Record<string, string | string[] | undefined>;
  rawBody: string;
}

export type WebhookEvent =
  | { kind: "status"; update: DeliveryStatusUpdate }
  | { kind: "incoming"; document: IncomingDocument }
  /** Names the registration by `participantId`, by the provider's own `providerRef`, or both. */
  | { kind: "participant"; participantId?: string; providerRef?: string; status: "registered" | "failed"; error?: string };

export class WebhookSignatureError extends Error {}
