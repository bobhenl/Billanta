import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { peppolBisDocumentTypeId, PEPPOL_BIS_PROCESS_ID } from "@faktur/cz-compliance";
import type { OutgoingEInvoiceStatus } from "../../drizzle/schema";
import {
  WebhookSignatureError,
  type DeliveryStatusUpdate,
  type EInvoiceProvider,
  type RegisterParticipantInput,
  type RegisterParticipantResult,
  type SendDocumentInput,
  type SendDocumentResult,
  type WebhookEvent,
  type WebhookRequest,
} from "./einvoice-provider";

export interface RecommandConfig {
  apiKey: string;
  apiSecret: string;
  /** https://app.recommand.eu; a playground team uses the same host with its own keys. */
  baseUrl: string;
  /** The secret given when the webhook was created; without it webhooks are refused. */
  webhookSecret?: string;
  /** Injectable for tests: no test talks to the real API. */
  fetch?: typeof fetch;
}

export const RECOMMAND_SIGNATURE_HEADER = "x-signature";

/** `sha256=<hex HMAC-SHA256 of the raw body>`, the form Recommand signs webhooks with. */
export function signRecommandWebhook(rawBody: string, secret: string): string {
  return `sha256=${createHmac("sha256", secret).update(rawBody, "utf8").digest("hex")}`;
}

type DeliveryStatus = "pending" | "delivered" | "failed" | null | undefined;
interface Failure {
  category?: string;
  message?: string;
}
interface RecommandDocument {
  id: string;
  direction?: "incoming" | "outgoing";
  senderId?: string;
  receiverId?: string | null;
  xml?: string | null;
  createdAt?: string;
  deliveryStatus?: DeliveryStatus;
  deliveries?: { status?: DeliveryStatus; failure?: Failure | null }[];
}

/**
 * The buyer refused the document or it breaks a rule: sending it again as it
 * is will not help, so the status is final "rejected". A transport problem or
 * an unknown cause is "failed" and may be retried.
 */
const REJECTING = new Set(["recipient_not_found", "document_not_supported", "validation", "recipient_rejected"]);

// A string, not DeliveryStatus: webhook payloads share `status` with other events.
export function recommandStatus(status: string | null | undefined, failure?: Failure | null): { status: OutgoingEInvoiceStatus; reason?: string } {
  if (status === "delivered") return { status: "delivered" };
  if (status === "failed") {
    const category = failure?.category ?? "other";
    return { status: REJECTING.has(category) ? "rejected" : "failed", reason: category };
  }
  // Handed to the network, no acknowledgement yet.
  return { status: "sent" };
}

class RecommandHttpError extends Error {
  constructor(
    readonly status: number,
    readonly body: Record<string, unknown> | null,
  ) {
    super(`recommand_http_${status}`);
  }
}

/**
 * Recommand (recommand.eu), a Belgian certified Peppol access point with an
 * open API (docs/peppol.md). Each Billanta company is a Recommand "company"
 * in our team; its ID is the participant's `providerRef`. We send our own
 * UBL as raw XML, so the document archived in outgoing_einvoices is exactly
 * what went over the network.
 */
export class RecommandEInvoiceProvider implements EInvoiceProvider {
  readonly key = "recommand";
  private readonly http: typeof fetch;

  constructor(private readonly config: RecommandConfig) {
    this.http = config.fetch ?? fetch;
  }

  private async call<T>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
    const auth = Buffer.from(`${this.config.apiKey}:${this.config.apiSecret}`, "utf8").toString("base64");
    const res = await this.http(`${this.config.baseUrl.replace(/\/+$/, "")}${path}`, {
      method,
      headers: { authorization: `Basic ${auth}`, accept: "application/json", ...(body ? { "content-type": "application/json" } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(30_000),
    });
    const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || json?.success === false) throw new RecommandHttpError(res.status, json);
    return json as T;
  }

  async registerParticipant(input: RegisterParticipantInput): Promise<RegisterParticipantResult> {
    const [scheme, id] = splitParticipant(input.participantId);
    try {
      if (input.providerRef) {
        // A company that exists but is not verified yet only needs a fresh link.
        const { verificationUrl } = await this.call<{ verificationUrl?: string }>("POST", `/api/v1/companies/${encodeURIComponent(input.providerRef)}/verify`);
        return { status: "pending", providerRef: input.providerRef, actionUrl: verificationUrl };
      }
      const created = await this.call<{ company: { id: string; isVerified?: boolean }; verificationUrl?: string }>("POST", "/api/v1/companies", {
        name: input.legalName,
        address: input.address?.street ?? "",
        postalCode: input.address?.postalCode ?? "",
        city: input.address?.city ?? "",
        country: input.countryCode,
        // The participant ID is the company's register number in the scheme
        // we chose; Recommand registers it in the SMP under that scheme.
        enterpriseNumberScheme: scheme,
        enterpriseNumber: id,
        vatNumber: input.vatNumber ?? null,
        isSmpRecipient: true,
      });
      return created.company.isVerified
        ? { status: "registered", providerRef: created.company.id }
        : { status: "pending", providerRef: created.company.id, actionUrl: created.verificationUrl };
    } catch (err) {
      if (err instanceof RecommandHttpError && err.status >= 400 && err.status < 500) return { status: "failed", error: errorCode(err) };
      throw err;
    }
  }

  async sendDocument(input: SendDocumentInput): Promise<SendDocumentResult> {
    if (!input.senderProviderRef) throw new Error("recommand_sender_not_registered");
    try {
      const sent = await this.call<{ id: string; deliveryStatus?: DeliveryStatus; deliveries?: { failure?: Failure | null }[] }>(
        "POST",
        `/api/v1/${encodeURIComponent(input.senderProviderRef)}/send`,
        {
          recipient: input.receiverParticipantId,
          documentType: "xml",
          document: input.xml,
          doctypeId: peppolBisDocumentTypeId(input.documentType),
          processId: PEPPOL_BIS_PROCESS_ID,
        },
        { "idempotency-key": input.idempotencyKey },
      );
      return { messageId: sent.id, ...recommandStatus(sent.deliveryStatus, sent.deliveries?.find((d) => d.failure)?.failure) };
    } catch (err) {
      // A refused document never got a Recommand ID; record the refusal
      // under a local one so the attempt still has a final status.
      if (err instanceof RecommandHttpError && (err.status === 400 || (err.status === 422 && !err.body?.outcomeUnknown && err.body?.code !== "idempotency_conflict"))) {
        const failure = (err.body?.deliveryFailure as Failure | undefined) ?? { category: "validation" };
        const { status, reason } = recommandStatus("failed", failure);
        return { messageId: `refused:${randomUUID()}`, status, reason: reason === "validation" ? errorCode(err) : reason };
      }
      // 409 in progress, 422 with an unknown outcome, 5xx, network: the
      // caller keeps the attempt open; a retry reuses the idempotency key.
      throw err;
    }
  }

  async getStatus(messageId: string): Promise<DeliveryStatusUpdate> {
    const { document } = await this.call<{ document: RecommandDocument }>("GET", `/api/v1/documents/${encodeURIComponent(messageId)}`);
    return { messageId, ...recommandStatus(document.deliveryStatus, document.deliveries?.find((d) => d.failure)?.failure), occurredAt: new Date() };
  }

  async parseWebhook(request: WebhookRequest): Promise<WebhookEvent[]> {
    // No secret, no webhooks: an unsigned endpoint would let anyone drop
    // documents into a company's inbox.
    if (!this.config.webhookSecret) throw new WebhookSignatureError("webhook_not_configured");
    const header = request.headers[RECOMMAND_SIGNATURE_HEADER];
    const given = Buffer.from(String(Array.isArray(header) ? header[0] : (header ?? "")), "utf8");
    const expected = Buffer.from(signRecommandWebhook(request.rawBody, this.config.webhookSecret), "utf8");
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) throw new WebhookSignatureError("invalid_signature");
    // The signature covers the body only: Recommand sends no timestamp and no
    // event ID, so there is no freshness window to check and a captured call
    // can be replayed. Every event is therefore safe to apply twice: delivery
    // statuses only move forward (applyStatusUpdate), received documents are
    // unique by document ID, and a verification result never downgrades a
    // registration (EInvoicingService.webhookParticipant).

    let event: RecommandEvent;
    try {
      event = JSON.parse(request.rawBody) as RecommandEvent;
    } catch {
      throw new WebhookSignatureError("invalid_payload");
    }
    const occurredAt = new Date();
    switch (event.eventType) {
      case "document.sent":
      case "document.delivery_status_changed": {
        if (!event.documentId) return [];
        const status = event.eventType === "document.sent" ? event.deliveryStatus : event.status;
        return [{ kind: "status", update: { messageId: event.documentId, ...recommandStatus(status, event.failure), occurredAt } }];
      }
      case "document.received": {
        if (!event.documentId) return [];
        // The event only names the document; the XML comes from the API.
        const { document } = await this.call<{ document: RecommandDocument }>("GET", `/api/v1/documents/${encodeURIComponent(event.documentId)}`);
        if (document.direction === "outgoing" || !document.xml || !document.senderId || !document.receiverId) return [];
        return [
          {
            kind: "incoming",
            document: {
              messageId: document.id,
              senderParticipantId: document.senderId,
              receiverParticipantId: document.receiverId,
              xml: document.xml,
              receivedAt: document.createdAt ? new Date(document.createdAt) : occurredAt,
            },
          },
        ];
      }
      case "company.verification":
        if (!event.companyId || event.status === "error" || !event.status) return [];
        return [
          {
            kind: "participant",
            providerRef: event.companyId,
            status: event.status === "verified" ? "registered" : "failed",
            error: event.status === "rejected" ? "verification_rejected" : undefined,
          },
        ];
      default:
        return [];
    }
  }
}

interface RecommandEvent {
  eventType?: string;
  documentId?: string;
  companyId?: string;
  status?: string;
  deliveryStatus?: DeliveryStatus;
  failure?: Failure | null;
}

function splitParticipant(value: string): [string, string] {
  const i = value.indexOf(":");
  return [value.slice(0, i), value.slice(i + 1)];
}

/** A short stable code for the UI from Recommand's error body, never its free text with customer data. */
function errorCode(err: RecommandHttpError): string {
  const code = err.body?.code;
  return typeof code === "string" && /^[a-z_]{1,64}$/.test(code) ? `recommand_${code}` : `recommand_http_${err.status}`;
}
