import { describe, expect, it, vi } from "vitest";
import { WebhookSignatureError } from "./einvoice-provider";
import { RecommandEInvoiceProvider, recommandStatus, signRecommandWebhook } from "./recommand-einvoice-provider";

// No call leaves the process: every test hands the adapter its own fetch.

function provider(responses: { status?: number; body: unknown }[], webhookSecret?: string) {
  const fetch = vi.fn(async () => {
    const next = responses.shift() ?? { status: 500, body: null };
    return new Response(JSON.stringify(next.body), { status: next.status ?? 200 });
  });
  const p = new RecommandEInvoiceProvider({ apiKey: "key", apiSecret: "secret", baseUrl: "https://ap.test/", webhookSecret, fetch: fetch as never });
  const request = (i = 0) => {
    const [url, init] = fetch.mock.calls[i] as unknown as [string, RequestInit];
    return { url, init, headers: init.headers as Record<string, string>, body: init.body ? JSON.parse(String(init.body)) : undefined };
  };
  return { p, fetch, request };
}

const sendInput = {
  senderParticipantId: "0208:0202239951",
  senderProviderRef: "c_1",
  receiverParticipantId: "0208:0403199702",
  documentType: "invoice" as const,
  xml: "<Invoice/>",
  idempotencyKey: "abc",
};

describe("RecommandEInvoiceProvider", () => {
  it("registers a company under the participant's scheme and returns the verification link", async () => {
    const { p, request } = provider([{ body: { success: true, company: { id: "c_1", isVerified: false }, verificationUrl: "https://ap.test/verify/x" } }]);
    const result = await p.registerParticipant({
      participantId: "0208:0202239951",
      legalName: "Leverancier BV",
      countryCode: "BE",
      vatNumber: "BE0202239951",
      address: { street: "Wetstraat 16", postalCode: "1000", city: "Brussel" },
    });
    expect(result).toEqual({ status: "pending", providerRef: "c_1", actionUrl: "https://ap.test/verify/x" });
    const { url, init, headers, body } = request();
    expect(url).toBe("https://ap.test/api/v1/companies");
    expect(init.method).toBe("POST");
    expect(headers.authorization).toBe(`Basic ${Buffer.from("key:secret").toString("base64")}`);
    expect(body).toMatchObject({ name: "Leverancier BV", country: "BE", enterpriseNumberScheme: "0208", enterpriseNumber: "0202239951", vatNumber: "BE0202239951", isSmpRecipient: true });
  });

  it("counts a verified company as registered, and asks for a new link for an existing one", async () => {
    const verified = provider([{ body: { success: true, company: { id: "c_2", isVerified: true }, verificationUrl: "u" } }]);
    expect(await verified.p.registerParticipant({ participantId: "0192:923609016", legalName: "AS", countryCode: "NO" })).toEqual({ status: "registered", providerRef: "c_2" });
    const again = provider([{ body: { success: true, verificationUrl: "https://ap.test/v2" } }]);
    expect(await again.p.registerParticipant({ participantId: "0192:923609016", legalName: "AS", countryCode: "NO", providerRef: "c_2" })).toEqual({
      status: "pending",
      providerRef: "c_2",
      actionUrl: "https://ap.test/v2",
    });
    expect(again.request().url).toBe("https://ap.test/api/v1/companies/c_2/verify");
  });

  it("turns a refused registration into a failed one with a code, not the provider's text", async () => {
    const { p } = provider([{ status: 400, body: { success: false, errors: { vatNumber: ["Jan Peeters, invalid"] } } }]);
    expect(await p.registerParticipant({ participantId: "0208:0202239951", legalName: "x", countryCode: "BE" })).toEqual({ status: "failed", error: "recommand_http_400" });
  });

  it("sends the raw XML from the company with the idempotency key and BIS identifiers", async () => {
    const { p, request } = provider([{ body: { success: true, id: "doc_1", deliveryStatus: "pending", deliveries: [] } }]);
    expect(await p.sendDocument({ ...sendInput, documentType: "credit_note" })).toEqual({ messageId: "doc_1", status: "sent" });
    const { url, headers, body } = request();
    expect(url).toBe("https://ap.test/api/v1/c_1/send");
    expect(headers["idempotency-key"]).toBe("abc");
    expect(body).toMatchObject({ recipient: "0208:0403199702", documentType: "xml", document: "<Invoice/>", processId: "urn:fdc:peppol.eu:2017:poacc:billing:01:1.0" });
    expect(body.doctypeId).toMatch(/CreditNote-2::CreditNote##/);
  });

  it("reports a delivered send as delivered", async () => {
    const { p } = provider([{ body: { success: true, id: "doc_2", deliveryStatus: "delivered" } }]);
    expect(await p.sendDocument(sendInput)).toEqual({ messageId: "doc_2", status: "delivered" });
  });

  it("records an unknown recipient as rejected and a transport failure as failed", async () => {
    const notFound = provider([{ status: 422, body: { success: false, outcomeUnknown: false, deliveryFailure: { category: "recipient_not_found", channel: "peppol" } } }]);
    expect(await notFound.p.sendDocument(sendInput)).toMatchObject({ status: "rejected", reason: "recipient_not_found", messageId: expect.stringMatching(/^refused:/) });
    const transport = provider([{ status: 422, body: { success: false, outcomeUnknown: false, deliveryFailure: { category: "transport", channel: "peppol" } } }]);
    expect(await transport.p.sendDocument(sendInput)).toMatchObject({ status: "failed", reason: "transport" });
  });

  it("throws when the outcome is unknown, so the attempt is not marked final", async () => {
    const unknown = provider([{ status: 422, body: { success: false, outcomeUnknown: true } }]);
    await expect(unknown.p.sendDocument(sendInput)).rejects.toThrow("recommand_http_422");
    const busy = provider([{ status: 409, body: { success: false, code: "idempotency_in_progress" } }]);
    await expect(busy.p.sendDocument(sendInput)).rejects.toThrow("recommand_http_409");
    await expect(provider([]).p.sendDocument({ ...sendInput, senderProviderRef: null })).rejects.toThrow("recommand_sender_not_registered");
  });

  it("polls a document's delivery status", async () => {
    const { p, request } = provider([{ body: { success: true, document: { id: "doc_3", deliveryStatus: "failed", deliveries: [{ status: "failed", failure: { category: "recipient_rejected" } }] } } }]);
    expect(await p.getStatus("doc_3")).toMatchObject({ messageId: "doc_3", status: "rejected", reason: "recipient_rejected" });
    expect(request().url).toBe("https://ap.test/api/v1/documents/doc_3");
  });
});

describe("Recommand webhooks", () => {
  const SECRET = "whsec";
  const signed = (event: object) => {
    const rawBody = JSON.stringify(event);
    return { rawBody, headers: { "x-signature": signRecommandWebhook(rawBody, SECRET) } };
  };

  it("refuses unsigned, wrongly signed and unconfigured calls", async () => {
    const body = JSON.stringify({ eventType: "document.received", documentId: "doc_1" });
    await expect(provider([], SECRET).p.parseWebhook({ rawBody: body, headers: {} })).rejects.toBeInstanceOf(WebhookSignatureError);
    await expect(provider([], SECRET).p.parseWebhook({ rawBody: body, headers: { "x-signature": signRecommandWebhook(body, "other") } })).rejects.toThrow("invalid_signature");
    await expect(provider([]).p.parseWebhook(signed({}))).rejects.toThrow("webhook_not_configured");
  });

  it("maps delivery status changes", async () => {
    const { p } = provider([], SECRET);
    const events = await p.parseWebhook(signed({ eventType: "document.delivery_status_changed", documentId: "doc_1", status: "failed", failure: { category: "transport" } }));
    expect(events).toMatchObject([{ kind: "status", update: { messageId: "doc_1", status: "failed", reason: "transport" } }]);
    expect(await p.parseWebhook(signed({ eventType: "document.sent", documentId: "doc_1", deliveryStatus: "delivered" }))).toMatchObject([
      { kind: "status", update: { status: "delivered" } },
    ]);
  });

  it("fetches a received document's XML", async () => {
    const { p, request } = provider(
      [{ body: { success: true, document: { id: "doc_9", direction: "incoming", senderId: "0208:0403199702", receiverId: "0208:0202239951", xml: "<Invoice/>", createdAt: "2026-12-01T10:00:00Z" } } }],
      SECRET,
    );
    expect(await p.parseWebhook(signed({ eventType: "document.received", documentId: "doc_9", companyId: "c_1" }))).toEqual([
      {
        kind: "incoming",
        document: { messageId: "doc_9", senderParticipantId: "0208:0403199702", receiverParticipantId: "0208:0202239951", xml: "<Invoice/>", receivedAt: new Date("2026-12-01T10:00:00Z") },
      },
    ]);
    expect(request().url).toBe("https://ap.test/api/v1/documents/doc_9");
  });

  it("maps company verification to the participant by the provider's company ID", async () => {
    const { p } = provider([], SECRET);
    expect(await p.parseWebhook(signed({ eventType: "company.verification", companyId: "c_1", status: "verified" }))).toEqual([
      { kind: "participant", providerRef: "c_1", status: "registered", error: undefined },
    ]);
    expect(await p.parseWebhook(signed({ eventType: "company.verification", companyId: "c_1", status: "rejected" }))).toMatchObject([{ status: "failed", error: "verification_rejected" }]);
    expect(await p.parseWebhook(signed({ eventType: "company.verification", companyId: "c_1", status: "error" }))).toEqual([]);
    expect(await p.parseWebhook(signed({ eventType: "label.assigned" }))).toEqual([]);
  });
});

describe("recommandStatus", () => {
  it("keeps a retryable failure apart from a final rejection", () => {
    expect(recommandStatus("pending")).toEqual({ status: "sent" });
    expect(recommandStatus(null)).toEqual({ status: "sent" });
    expect(recommandStatus("failed", { category: "validation" })).toEqual({ status: "rejected", reason: "validation" });
    expect(recommandStatus("failed", { category: "duplicate" })).toEqual({ status: "failed", reason: "duplicate" });
    expect(recommandStatus("failed")).toEqual({ status: "failed", reason: "other" });
  });
});
