import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it, vi } from "vitest";
import { InvoicesService } from "../invoices/invoices.service";
import { EInvoicingSettingsController } from "./einvoicing.controller";
import { EInvoicingService, vatWithPrefix } from "./einvoicing.service";

const dialect = new PgDialect();
const MIGRATIONS = join(__dirname, "../../drizzle/migrations");

// Peppol for pack countries: a Belgian or Norwegian company registers under
// its national scheme, and the sender check stops a document whose seller
// address is not the company's registration.

type Op = { op: "insert" | "update"; values: Record<string, unknown> };

/** `holder`: the company that has the participant ID registered, as einvoice_tenant_for_participant answers. */
function fakeDb(selects: unknown[][], holder: string | null = null) {
  const ops: Op[] = [];
  // The WHERE of each update, rendered, to check which rows a webhook may touch.
  const updateWheres: { sql: string; params: unknown[] }[] = [];
  const chain = (op: Op["op"] | "select") => {
    let values: Record<string, unknown> = {};
    const c: Record<string, unknown> = {};
    for (const m of ["from", "limit", "orderBy", "for"]) c[m] = () => c;
    c.where = (cond: SQL) => {
      if (op === "update") updateWheres.push(dialect.sqlToQuery(cond));
      return c;
    };
    const record = (v: Record<string, unknown>) => {
      values = v;
      if (op !== "select") ops.push({ op, values: v });
      return c;
    };
    c.values = record;
    c.set = record;
    c.returning = () => c;
    const result = () => (op === "select" ? (selects.shift() ?? []) : [{ id: "row1", status: "queued", sentAt: null, deliveredAt: null, reportedAt: null, ...values }]);
    c.then = (ok: (v: unknown) => unknown, fail?: (e: unknown) => unknown) => Promise.resolve().then(result).then(ok, fail);
    return c;
  };
  return {
    ops,
    updateWheres,
    select: () => chain("select"),
    insert: () => chain("insert"),
    update: () => chain("update"),
    execute: () => Promise.resolve([{ tenant_id: holder }]),
  };
}

// KBO 0202.239.951 (Proximus) and 0403.199.702 pass the Belgian mod 97 check.
const beTenant = {
  id: "t1",
  country: "BE",
  legalName: "Leverancier BV",
  ico: "0202.239.951",
  dic: "BE0202239951",
  addressStreet: "Koningsstraat 1",
  addressPostalCode: "1000",
  addressCity: "Brussel",
};

function provider() {
  return {
    key: "recommand",
    registerParticipant: vi.fn(),
    sendDocument: vi.fn(),
    getStatus: vi.fn(),
    parseWebhook: vi.fn(),
  };
}

const ublXml = (supplier: string, customer = "0208:0403199702") => {
  const ep = (id: string) => `<cbc:EndpointID schemeID="${id.split(":")[0]}">${id.split(":")[1]}</cbc:EndpointID>`;
  return `<Invoice><cac:AccountingSupplierParty><cac:Party>${ep(supplier)}</cac:Party></cac:AccountingSupplierParty><cac:AccountingCustomerParty><cac:Party>${ep(customer)}</cac:Party></cac:AccountingCustomerParty></Invoice>`;
};

function sendSetup(xml: string) {
  const invoices = Object.create(InvoicesService.prototype) as InvoicesService;
  vi.spyOn(invoices, "documentSealed").mockResolvedValue(false);
  vi.spyOn(invoices, "checkInvoiceUbl").mockResolvedValue({ issues: [] });
  vi.spyOn(invoices, "generateInvoiceUbl").mockResolvedValue(xml);
  const p = provider();
  const service = new EInvoicingService(p as never, {} as never, invoices, {} as never);
  const sender = { id: "p1", participantId: "0208:0202239951", providerRef: "c_123", status: "registered" };
  // tenant, participant, then the status read at the end
  const db = fakeDb([[beTenant], [sender], []]);
  return { service, db, provider: p };
}

describe("registering a pack-country company", () => {
  it("registers a Belgian company under 0208 with its KBO number, VAT number and address", async () => {
    const p = provider();
    p.registerParticipant.mockResolvedValue({ status: "pending", providerRef: "c_123", actionUrl: "https://verify.example/c_123" });
    const service = new EInvoicingService(p as never, {} as never, {} as never, {} as never);
    const db = fakeDb([[beTenant], []]);
    const row = await service.registerParticipant(db as never, "t1");
    expect(p.registerParticipant).toHaveBeenCalledWith(
      expect.objectContaining({
        participantId: "0208:0202239951",
        countryCode: "BE",
        vatNumber: "BE0202239951",
        address: { street: "Koningsstraat 1", postalCode: "1000", city: "Brussel" },
        providerRef: null,
      }),
    );
    expect(row).toMatchObject({ status: "pending", providerRef: "c_123", actionUrl: "https://verify.example/c_123", registeredAt: null });
  });

  it("asks again for a pending registration with the same number instead of creating a second one", async () => {
    const p = provider();
    p.registerParticipant.mockResolvedValue({ status: "pending", providerRef: "c_123", actionUrl: "https://verify.example/again" });
    const service = new EInvoicingService(p as never, {} as never, {} as never, {} as never);
    const pending = { id: "p1", participantId: "0208:0202239951", status: "pending", providerRef: "c_123" };
    const db = fakeDb([[beTenant], [pending]]);
    await service.registerParticipant(db as never, "t1");
    expect(p.registerParticipant).toHaveBeenCalledWith(expect.objectContaining({ providerRef: "c_123" }));
    expect(db.ops.map((o) => o.op)).toEqual(["update"]);
  });

  it("refuses a number another company already has registered, before asking the provider", async () => {
    const p = provider();
    const service = new EInvoicingService(p as never, {} as never, {} as never, {} as never);
    const db = fakeDb([[beTenant], []], "t-other");
    await expect(service.registerParticipant(db as never, "t1")).rejects.toMatchObject({ status: 409, message: "einvoice_participant_taken" });
    expect(p.registerParticipant).not.toHaveBeenCalled();
    expect(db.ops).toHaveLength(0);
  });

  it("only a verified registration holds the participant ID, so a pending claim blocks nobody", () => {
    // Newest migration that (re)creates the global index wins.
    const files = readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort().reverse();
    const index = files
      .map((f) => readFileSync(join(MIGRATIONS, f), "utf8").match(/CREATE UNIQUE INDEX[^;]*"einvoice_participants_participant_unique"[^;]*/)?.[0])
      .find(Boolean);
    expect(index?.replace(/\s+/g, " ")).toMatch(/WHERE "status" = 'registered'$/);
  });

  it("refuses a country Billanta cannot send for yet", async () => {
    const service = new EInvoicingService(provider() as never, {} as never, {} as never, {} as never);
    // The UAE is on the network through PINT AE, which we do not generate.
    const ae = fakeDb([[{ ...beTenant, country: "AE", ico: null, dic: "100123456700003" }]]);
    await expect(service.registerParticipant(ae as never, "t1")).rejects.toMatchObject({ status: 400, message: "einvoicing_country_unsupported" });
    const de = fakeDb([[{ ...beTenant, country: "DE" }]]);
    await expect(service.registerParticipant(de as never, "t1")).rejects.toMatchObject({ status: 400, message: "einvoicing_country_unsupported" });
  });

  it("asks for the company number when it is missing", async () => {
    const service = new EInvoicingService(provider() as never, {} as never, {} as never, {} as never);
    const db = fakeDb([[{ ...beTenant, ico: null, dic: null }]]);
    await expect(service.registerParticipant(db as never, "t1")).rejects.toMatchObject({ status: 400, message: "einvoicing_company_id_required" });
  });
});

describe("capability", () => {
  it("answers with the company's Peppol address even when the feature is off", async () => {
    const service = new EInvoicingService(null, {} as never, {} as never, {} as never);
    const result = await service.capability(fakeDb([[beTenant]]) as never, "t1");
    expect(result).toEqual({
      enabled: false,
      provider: null,
      participant: null,
      profile: { country: "BE", document: "bis_billing_3", scheme: "0208", participantId: "0208:0202239951", sendable: true },
    });
  });
});

describe("sending from a pack country", () => {
  it("refuses to send for a country without sendable Peppol, even with a registration left over", async () => {
    const { service, provider: p } = sendSetup(ublXml("0235:1001234567"));
    const db = fakeDb([[{ ...beTenant, country: "AE", ico: null, dic: "100123456700003" }], [{ id: "p1", participantId: "0235:1001234567", providerRef: "c_1", status: "registered" }], []]);
    await expect(service.sendInvoice(db as never, "t1", "i1")).rejects.toMatchObject({ status: 400, message: "einvoicing_country_unsupported" });
    expect(p.sendDocument).not.toHaveBeenCalled();
  });

  it("refuses a document whose seller address is not the company's registration", async () => {
    const { service, db, provider: p } = sendSetup(ublXml("9925:BE0202239951"));
    await expect(service.sendInvoice(db as never, "t1", "i1")).rejects.toMatchObject({ status: 400, message: "einvoice_sender_mismatch" });
    expect(p.sendDocument).not.toHaveBeenCalled();
    expect(db.ops).toHaveLength(0);
  });

  it("sends through the company's provider registration with a key that is the same on every retry", async () => {
    const { service, db, provider: p } = sendSetup(ublXml("0208:0202239951"));
    p.sendDocument.mockResolvedValue({ messageId: "doc_1", status: "sent" });
    await service.sendInvoice(db as never, "t1", "i1");
    const first = p.sendDocument.mock.calls[0][0];
    expect(first).toMatchObject({ senderParticipantId: "0208:0202239951", senderProviderRef: "c_123", receiverParticipantId: "0208:0403199702" });

    const again = sendSetup(ublXml("0208:0202239951"));
    again.provider.sendDocument.mockResolvedValue({ messageId: "doc_1", status: "sent" });
    await again.service.sendInvoice(again.db as never, "t1", "i1");
    expect(again.provider.sendDocument.mock.calls[0][0].idempotencyKey).toBe(first.idempotencyKey);
  });

  it("marks the attempt failed when the provider cannot be reached, so the user can retry", async () => {
    const { service, db, provider: p } = sendSetup(ublXml("0208:0202239951"));
    p.sendDocument.mockRejectedValue(new Error("timeout"));
    await service.sendInvoice(db as never, "t1", "i1");
    expect(db.ops).toContainEqual({ op: "insert", values: expect.objectContaining({ status: "failed", reason: "provider_unavailable" }) });
    expect(db.ops).toContainEqual({ op: "update", values: expect.objectContaining({ status: "failed", statusReason: "provider_unavailable" }) });
  });
});

describe("company verification webhook", () => {
  function webhookSetup(tenantId: string | null) {
    const p = provider();
    const sql = vi.fn().mockResolvedValue([{ tenant_id: tenantId }]);
    const service = new EInvoicingService(p as never, { sql } as never, {} as never, {} as never);
    const db = fakeDb([]);
    vi.spyOn(service as never as { inTenant: (id: string, fn: (db: unknown) => unknown) => unknown }, "inTenant").mockImplementation((_id, fn) =>
      Promise.resolve(fn(db)),
    );
    return { service, provider: p, db, sql };
  }

  it("marks the registration registered once the owner verified the company", async () => {
    const { service, provider: p, db } = webhookSetup("t1");
    p.parseWebhook.mockResolvedValue([{ kind: "participant", providerRef: "c_123", status: "registered" }]);
    const res = await service.handleWebhook("recommand", { headers: {}, rawBody: "{}" });
    expect(res).toEqual({ ok: true, received: 1, handled: 1 });
    expect(db.ops).toEqual([{ op: "update", values: expect.objectContaining({ status: "registered", actionUrl: null, registeredAt: expect.any(Date) }) }]);
  });

  // Recommand's signature has no timestamp or event ID, so any signed call may come again later.
  it("lets a replayed refusal touch only a pending registration, never a registered one", async () => {
    const { service, provider: p, db } = webhookSetup("t1");
    p.parseWebhook.mockResolvedValue([{ kind: "participant", providerRef: "c_123", status: "failed", error: "verification_rejected" }]);
    await service.handleWebhook("recommand", { headers: {}, rawBody: "{}" });
    expect(db.updateWheres).toHaveLength(1);
    const { params } = db.updateWheres[0];
    expect(params).toContain("pending");
    expect(params).not.toContain("registered");
  });

  it("lets a verification complete a pending or refused registration", async () => {
    const { service, provider: p, db } = webhookSetup("t1");
    p.parseWebhook.mockResolvedValue([{ kind: "participant", providerRef: "c_123", status: "registered" }]);
    await service.handleWebhook("recommand", { headers: {}, rawBody: "{}" });
    expect(db.updateWheres[0].params).toEqual(expect.arrayContaining(["pending", "failed"]));
    expect(db.updateWheres[0].params).not.toContain("registered");
  });

  it("fails a verification when another company's registration of the same ID was verified first", async () => {
    const { service, provider: p, db } = webhookSetup("t1");
    const inTenant = vi.spyOn(service as never as { inTenant: (id: string, fn: (db: unknown) => unknown) => unknown }, "inTenant");
    inTenant.mockRejectedValueOnce(Object.assign(new Error("duplicate key"), { code: "23505" }));
    p.parseWebhook.mockResolvedValue([{ kind: "participant", providerRef: "c_123", status: "registered" }]);
    const res = await service.handleWebhook("recommand", { headers: {}, rawBody: "{}" });
    expect(res.handled).toBe(1);
    expect(db.ops).toEqual([{ op: "update", values: expect.objectContaining({ status: "failed", lastError: "einvoice_participant_taken", registeredAt: null }) }]);
  });

  it("writes nothing for a redelivered status the invoice already has", async () => {
    const p = provider();
    const sql = vi.fn().mockResolvedValue([{ tenant_id: "t1" }]);
    const service = new EInvoicingService(p as never, { sql } as never, {} as never, {} as never);
    const delivered = new Date("2026-12-01T10:00:00Z");
    const row = { id: "o1", status: "delivered", sentAt: delivered, deliveredAt: delivered, reportedAt: null };
    const db = fakeDb([[row]]);
    vi.spyOn(service as never as { inTenant: (id: string, fn: (db: unknown) => unknown) => unknown }, "inTenant").mockImplementation((_id, fn) =>
      Promise.resolve(fn(db)),
    );
    p.parseWebhook.mockResolvedValue([{ kind: "status", update: { messageId: "doc_1", status: "delivered", occurredAt: new Date() } }]);
    await service.handleWebhook("recommand", { headers: {}, rawBody: "{}" });
    expect(db.ops).toHaveLength(0);
  });

  it("ignores an event for a registration nobody has", async () => {
    const { service, provider: p, db } = webhookSetup(null);
    p.parseWebhook.mockResolvedValue([{ kind: "participant", providerRef: "c_999", status: "registered" }]);
    const res = await service.handleWebhook("recommand", { headers: {}, rawBody: "{}" });
    expect(res.handled).toBe(0);
    expect(db.ops).toHaveLength(0);
  });
});

describe("GET /v1/tenants/me/einvoicing", () => {
  const capability = {
    enabled: true,
    provider: "recommand",
    profile: null,
    participant: { id: "p1", status: "pending", actionUrl: "https://verify.example/c_123" },
  };
  const get = (user: object) =>
    new EInvoicingSettingsController({ capability: vi.fn().mockResolvedValue(capability) } as never).get({ user: { tenantId: "t1", ...user }, tenantDb: {} } as never);

  it("gives the verification link to members who may manage integrations", async () => {
    expect((await get({ role: "owner" })).participant?.actionUrl).toBe("https://verify.example/c_123");
    expect((await get({ role: "accountant", permissions: { settings: "write", actions: { "settings.integrations": true } } })).participant?.actionUrl).toBe(
      "https://verify.example/c_123",
    );
  });

  it("hides it from everyone else", async () => {
    expect((await get({ role: "viewer" })).participant).toMatchObject({ status: "pending", actionUrl: null });
    expect((await get({ role: "accountant" })).participant).toMatchObject({ status: "pending", actionUrl: null });
  });
});

describe("vatWithPrefix", () => {
  it("adds the country prefix and the Norwegian MVA suffix", () => {
    expect(vatWithPrefix("0202.239.951", "BE")).toBe("BE0202239951");
    expect(vatWithPrefix("be 0202239951", "BE")).toBe("BE0202239951");
    expect(vatWithPrefix("923609016", "NO")).toBe("NO923609016MVA");
    expect(vatWithPrefix("NO923609016MVA", "NO")).toBe("NO923609016MVA");
  });
});
