import { NotFoundException } from "@nestjs/common";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EmailService } from "../email/email.service";
import type { InvoicePdfService } from "../invoices/invoice-pdf.service";
import { InvoicesService } from "../invoices/invoices.service";
import { handleMessage, MCP_LATEST_VERSION } from "./mcp-protocol";
import { ASSISTANT_ABILITIES, type AssistantPrefs } from "./assistant-abilities";
import { DASHBOARD_ONLY_COMPANY_FIELDS, MCP_TOOLS, type McpContext } from "./mcp-tools";
import { McpController } from "./mcp.controller";

const CONTACT_ID = "11111111-1111-4111-8111-111111111111";
const INVOICE_ID = "22222222-2222-4222-8222-222222222222";

/** A Drizzle select chain that resolves to `rows` however it is ended. */
function selectChain(rows: unknown[]) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const chain: any = {};
  for (const m of ["from", "where", "orderBy", "innerJoin", "leftJoin"]) chain[m] = vi.fn(() => chain);
  chain.limit = vi.fn(async () => rows);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  chain.then = (resolve: any, reject?: any) => Promise.resolve(rows).then(resolve, reject);
  return chain;
}

/** Every ability on, no contact limit: what a company that switched everything on sees. */
const ALL_ON: AssistantPrefs = { abilities: [...ASSISTANT_ABILITIES], contactIds: null };

function setup(scopes: string[] = [], selectRows: unknown[] = [{ status: "active" }], prefs?: AssistantPrefs) {
  const services = {
    tenants: {
      findById: vi.fn(async () => [{ companyName: "Firma s.r.o.", invoiceFormPrefs: null, eetCertificateEncrypted: "secret", webhooks: [{ url: "x" }] }]),
      update: vi.fn(async () => ({})),
      getNumberFormats: vi.fn(async () => []),
      updateNumberFormats: vi.fn(),
      listBankAccounts: vi.fn(async () => []),
    },
    invoices: {
      create: vi.fn(async () => ({ id: INVOICE_ID })),
      update: vi.fn(async () => ({})),
      detail: vi.fn(async () => ({ id: INVOICE_ID, status: "pending_review", publicToken: "tok", partnerShares: [{ a: 1 }] })),
      list: vi.fn(async () => []),
      sendReminder: vi.fn(async () => ({ sent: true })),
      markPaid: vi.fn(async () => ({ id: INVOICE_ID, status: "paid" })),
      markUnpaid: vi.fn(async () => ({ id: INVOICE_ID, status: "issued" })),
      remove: vi.fn(async () => ({ deleted: true })),
    },
    contacts: { list: vi.fn(async () => []), findOne: vi.fn(), create: vi.fn(async () => ({})), update: vi.fn(), lookupById: vi.fn(), remove: vi.fn() },
    expenses: { list: vi.fn(), findOne: vi.fn(), create: vi.fn(async () => ({ id: "exp-1" })) },
    bank: { list: vi.fn(async () => []), importStatement: vi.fn(async () => ({})), rematchUnmatched: vi.fn(), manualMatch: vi.fn(), ignore: vi.fn() },
    templates: { list: vi.fn(async () => []) },
    dashboard: { summary: vi.fn(async () => ({})) },
    integrations: { saveWebhooks: vi.fn(async () => ({ webhooks: [] })) },
    audit: { record: vi.fn(async () => undefined) },
  };
  const execute = vi.fn(async () => []);
  const select = vi.fn(() => selectChain(selectRows));
  const ctx = {
    db: { execute, select },
    user: { id: "key-1", email: "", tenantId: "tenant-1", role: "service", apiKey: true, apiKeyScopes: scopes },
    services,
    prefs,
  } as unknown as McpContext;
  return { ctx, services, execute };
}

const rpc = (method: string, params?: unknown, id: number | null = 1) => ({ jsonrpc: "2.0", ...(id !== null && { id }), method, params });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const call = async (ctx: McpContext, name: string, args: unknown): Promise<any> => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const res: any = await handleMessage(ctx, rpc("tools/call", { name, arguments: args }));
  return { ...res.result, body: res.result ? JSON.parse(res.result.content[0].text) : undefined, error: res.error };
};

const draft = { contact_id: CONTACT_ID, line_items: [{ description: "Konzultace", quantity: 2, unit_price: 1500, vat_rate: 21 }] };

describe("MCP handshake", () => {
  it("answers initialize with the client's version when supported, else the latest", async () => {
    const { ctx } = setup();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const older: any = await handleMessage(ctx, rpc("initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "t", version: "1" } }));
    expect(older.result.protocolVersion).toBe("2025-03-26");
    expect(older.result.capabilities).toEqual({ tools: { listChanged: false } });
    expect(older.result.serverInfo.name).toBe("billanta");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const unknown: any = await handleMessage(ctx, rpc("initialize", { protocolVersion: "2099-01-01" }));
    expect(unknown.result.protocolVersion).toBe(MCP_LATEST_VERSION);
    expect(MCP_LATEST_VERSION).toBe("2025-06-18");
  });

  it("answers ping, rejects unknown methods and malformed messages", async () => {
    const { ctx } = setup();
    expect(await handleMessage(ctx, rpc("ping"))).toEqual({ jsonrpc: "2.0", id: 1, result: {} });
    expect(await handleMessage(ctx, rpc("resources/list"))).toMatchObject({ error: { code: -32601 } });
    expect(await handleMessage(ctx, { id: 1, method: "ping" })).toMatchObject({ id: 1, error: { code: -32600 } });
  });

  it("answers notifications/initialized with 202 and no body", async () => {
    const { ctx } = setup();
    expect(await handleMessage(ctx, rpc("notifications/initialized", undefined, null))).toBeNull();
    const controller = new McpController(...(Object.values(ctx.services) as never as ConstructorParameters<typeof McpController>));
    const res = { status: vi.fn(() => res), end: vi.fn(), json: vi.fn(), set: vi.fn(() => res), setHeader: vi.fn() };
    const req = { user: ctx.user, tenantDb: ctx.db };
    await controller.post(req as never, res as never, rpc("notifications/initialized", undefined, null), "2025-06-18");
    expect(res.status).toHaveBeenCalledWith(202);
    expect(res.json).not.toHaveBeenCalled();
  });

  it("refuses a dashboard session and an unsupported protocol header", async () => {
    const { ctx } = setup();
    const controller = new McpController(...(Object.values(ctx.services) as never as ConstructorParameters<typeof McpController>));
    const res = () => {
      const r = { status: vi.fn(() => r), end: vi.fn(), json: vi.fn(), set: vi.fn(() => r), setHeader: vi.fn() };
      return r;
    };
    const jwt = res();
    await controller.post({ user: { ...ctx.user, apiKey: undefined }, tenantDb: ctx.db } as never, jwt as never, rpc("ping"));
    expect(jwt.status).toHaveBeenCalledWith(401);
    const old = res();
    await controller.post({ user: ctx.user, tenantDb: ctx.db } as never, old as never, rpc("ping"), "2024-11-05");
    expect(old.status).toHaveBeenCalledWith(400);
  });
});

describe("MCP tools/list", () => {
  const names = async (scopes: string[], prefs?: AssistantPrefs) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const res: any = await handleMessage(setup(scopes, undefined, prefs).ctx, rpc("tools/list"));
    return (res.result.tools as { name: string; inputSchema: { type: string } }[]).map((t) => t.name);
  };
  const safeDefault = MCP_TOOLS.filter((t) => !t.ability);

  it("shows a read-only key only the read tools", async () => {
    const read = await names(["read"]);
    expect(read).toContain("list_invoices");
    expect(read).not.toContain("create_invoice_draft");
    expect(read).not.toContain("update_company_settings");
    expect(read).toEqual(safeDefault.filter((t) => !t.write).map((t) => t.name));
  });

  it("shows a read+write key the safe default, with an object input schema", async () => {
    expect(await names(["read", "write"])).toEqual(safeDefault.map((t) => t.name));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const res: any = await handleMessage(setup(["write"], undefined, ALL_ON).ctx, rpc("tools/list"));
    expect(res.result.tools.map((t: { name: string }) => t.name)).toEqual(MCP_TOOLS.map((t) => t.name));
    for (const tool of res.result.tools) expect(tool.inputSchema.type).toBe("object");
    const draftTool = res.result.tools.find((t: { name: string }) => t.name === "create_invoice_draft");
    expect(draftTool.inputSchema.required).toContain("line_items");
    expect(JSON.stringify(draftTool.inputSchema)).not.toContain('"nullable"');
    const deleteTool = res.result.tools.find((t: { name: string }) => t.name === "delete_invoice_draft");
    expect(deleteTool.annotations.destructiveHint).toBe(true);
  });

  it("by default has no tool that sends, pays, deletes or touches settings", () => {
    for (const tool of safeDefault.filter((t) => t.write)) expect(tool.name).not.toMatch(/issue|send|remind|mark|paid|pay|cancel|delete|remove|void|email|api_key|team|billing|webhook|import|settings|number_formats/);
    expect(safeDefault.filter((t) => t.write).map((t) => t.name).sort()).toEqual(
      ["create_contact", "create_expense", "create_invoice_draft", "update_contact", "update_invoice_draft"].sort(),
    );
  });

  it("lists each switched-on ability's tools only while that ability is on", async () => {
    for (const ability of ASSISTANT_ABILITIES) {
      const own = MCP_TOOLS.filter((t) => t.ability === ability).map((t) => t.name);
      expect(own.length).toBeGreaterThan(0);
      const on = await names(["read", "write"], { abilities: [ability], contactIds: null });
      for (const name of own) expect(on).toContain(name);
      const off = await names(["read", "write"], { abilities: ASSISTANT_ABILITIES.filter((a) => a !== ability), contactIds: null });
      for (const name of own) expect(off).not.toContain(name);
    }
  });

  it("never offers issuing, sending, bank details, API keys, team or billing, even with everything on", () => {
    // The never-allowed list (assistant-abilities.ts): no ability unlocks these.
    for (const tool of MCP_TOOLS) {
      expect(tool.name).not.toMatch(/issue|send_invoice|mark_sent|mark_invoice_sent|cancel|void|api_key|team|member|billing|subscription|email|payment_method/);
      if (tool.write) expect(tool.name).not.toMatch(/bank_account/);
      expect(tool.rest.path).not.toMatch(/issue|from-order|\/send|mark-sent|cancel|api-keys|members|team|billing/);
      if (tool.write) expect(tool.rest.path).not.toMatch(/bank-accounts|payment-methods/);
    }
    expect(MCP_TOOLS.find((t) => t.name === "send_payment_reminder")!.rest.path).toBe("v1/invoices/id/remind");
  });
});

describe("MCP tools/call", () => {
  it("refuses a write tool for a read-only key even when called without listing", async () => {
    const { ctx, services, execute } = setup(["read"]);
    const res = await call(ctx, "create_invoice_draft", draft);
    expect(res.isError).toBe(true);
    expect(res.body).toMatchObject({ error: "api_key_read_only", status: 403 });
    expect(services.invoices.create).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
  });

  it("lets a read-only key read", async () => {
    const { ctx } = setup(["read"]);
    const res = await call(ctx, "get_company_settings", {});
    expect(res.isError).toBeUndefined();
    expect(res.body.companyName).toBe("Firma s.r.o.");
    // A whitelist, not the whole tenant row.
    expect(res.body).not.toHaveProperty("eetCertificateEncrypted");
    expect(res.body).not.toHaveProperty("webhooks");
  });

  it.each([
    [{ bank_account_iban: "CZ6508000000192000145399" }],
    [{ bank_account_number: "19-2000145399", company_name: "Nová" }],
    [{ bank_account_swift: "GIBACZPX" }],
    [{ email: "jiny@example.com" }],
    [{ payment_methods: [] }],
  ])("refuses to change bank or e-mail settings: %j", async (args) => {
    const { ctx, services } = setup(["write"], undefined, ALL_ON);
    const res = await call(ctx, "update_company_settings", args);
    expect(res.isError).toBe(true);
    expect(res.body.error).toBe("dashboard_only");
    expect(res.body.message).toMatch(/dashboard/);
    expect(services.tenants.update).not.toHaveBeenCalled();
  });

  it("has no bank or e-mail field in the company settings schema either", () => {
    const input = MCP_TOOLS.find((t) => t.name === "update_company_settings")!.input;
    for (const field of ["bank_account_number", "bank_account_iban", "bank_account_swift", "bank_account_bank_code", "email", "payment_methods"]) {
      expect(input.safeParse({ [field]: null }).success).toBe(false);
    }
  });

  it("saves the allowed company fields through TenantsService.update with the key as actor", async () => {
    const { ctx, services } = setup(["write"], undefined, ALL_ON);
    const res = await call(ctx, "update_company_settings", { company_name: "Nová firma", phone: "+420 777 000 000" });
    expect(res.isError).toBeUndefined();
    expect(services.tenants.update).toHaveBeenCalledWith(ctx.db, "tenant-1", ctx.user, { company_name: "Nová firma", phone: "+420 777 000 000" });
  });

  it("merges reminder settings onto the stored invoice prefs", async () => {
    const { ctx, services } = setup(["write"], undefined, ALL_ON);
    services.tenants.findById.mockResolvedValue([{ invoiceFormPrefs: { pdfAccent: "#16a34a", remindersEnabled: true, reminderMax: 3 } }] as never);
    await call(ctx, "update_invoice_settings", { reminder_max: 5 });
    const patch = (services.tenants.update.mock.calls[0] as unknown[])[3] as { invoice_form_prefs: Record<string, unknown> };
    expect(patch.invoice_form_prefs).toEqual({ pdfAccent: "#16a34a", remindersEnabled: true, reminderMax: 5 });
  });

  it("creates invoice drafts for review, never as a plain draft", async () => {
    const { ctx, services } = setup(["write"]);
    const res = await call(ctx, "create_invoice_draft", draft);
    expect(res.isError).toBeUndefined();
    expect(services.invoices.create).toHaveBeenCalledWith(ctx.db, "tenant-1", expect.objectContaining({ contact_id: CONTACT_ID }), "api", null, {
      review: "mcp",
    });
    expect(res.body).not.toHaveProperty("publicToken");
    expect(res.body.partnerShares).toBeNull();
  });

  it("refuses a status or 'already paid' on a draft", async () => {
    const { ctx, services } = setup(["write"]);
    for (const extra of [{ status: "issued" }, { amount_paid: 3000 }, { enc_amounts: "enc:v1:x" }]) {
      const res = await call(ctx, "create_invoice_draft", { ...draft, ...extra });
      expect(res.body.error).toBe("validation_failed");
    }
    expect(services.invoices.create).not.toHaveBeenCalled();
  });

  it("creates no draft for a tenant without an active subscription", async () => {
    const { ctx, services } = setup(["write"], [{ status: "canceled" }]);
    const res = await call(ctx, "create_invoice_draft", draft);
    expect(res.body).toMatchObject({ status: 403 });
    expect(services.invoices.create).not.toHaveBeenCalled();
  });

  it("edits only documents that are not issued", async () => {
    const issued = setup(["write"], [{ status: "issued" }]);
    const res = await call(issued.ctx, "update_invoice_draft", { id: INVOICE_ID, note_below: "Díky" });
    expect(res.body).toMatchObject({ error: "invoice_not_draft", status: 403 });
    expect(issued.services.invoices.update).not.toHaveBeenCalled();
    expect((await call(issued.ctx, "update_invoice_draft", { id: INVOICE_ID, edit_reason: "typo" })).body.error).toBe("validation_failed");

    const pending = setup(["write"], [{ status: "pending_review", lockedAt: null }]);
    expect((await call(pending.ctx, "update_invoice_draft", { id: INVOICE_ID, note_below: "Díky" })).isError).toBeUndefined();
    expect(pending.services.invoices.update).toHaveBeenCalled();
  });

  it("saves expenses as needing review and unpaid", async () => {
    const { ctx, services } = setup(["write"]);
    const expense = { description: "Hosting", amount: 500, vatRate: 21, expenseDate: "2026-11-01" };
    expect((await call(ctx, "create_expense", { ...expense, paidAt: "2026-11-02" })).body.error).toBe("validation_failed");
    await call(ctx, "create_expense", expense);
    expect(services.expenses.create).toHaveBeenCalledWith(ctx.db, "tenant-1", expect.objectContaining({ description: "Hosting" }), { needsReview: true });
  });

  it("runs each call in a savepoint and rolls it back on an error, keeping the backend's code", async () => {
    const { ctx, services, execute } = setup(["write"]);
    services.contacts.findOne.mockRejectedValue(new NotFoundException("contact_not_found"));
    const res = await call(ctx, "get_contact", { id: CONTACT_ID });
    expect(res.body).toEqual({ error: "contact_not_found", status: 404 });
    const statements = execute.mock.calls.map((c) => JSON.stringify(c));
    expect(statements[0]).toContain("SAVEPOINT mcp_call_");
    expect(statements[1]).toContain("ROLLBACK TO SAVEPOINT mcp_call_");
  });

  it("answers an unknown tool with a JSON-RPC error", async () => {
    const res = await call(setup().ctx, "issue_invoice", { id: INVOICE_ID });
    expect(res.error).toMatchObject({ code: -32602 });
  });
});

describe("MCP extended abilities", () => {
  const OTHER_CONTACT = "33333333-3333-4333-8333-333333333333";
  const on = (...abilities: AssistantPrefs["abilities"]): AssistantPrefs => ({ abilities, contactIds: null });

  it.each([
    ["send_payment_reminder", { id: INVOICE_ID }, "sendReminder"],
    ["mark_invoice_paid", { id: INVOICE_ID }, "markPaid"],
    ["mark_invoice_unpaid", { id: INVOICE_ID }, "markUnpaid"],
    ["delete_invoice_draft", { id: INVOICE_ID }, "remove"],
  ] as const)("refuses %s while its ability is off, even when called without listing", async (name, args, method) => {
    const { ctx, services, execute } = setup(["read", "write"], [{ status: "draft", number: null, source: "manual" }]);
    const res = await call(ctx, name, args);
    expect(res.body).toMatchObject({ error: "assistant_ability_off", status: 403 });
    expect(services.invoices[method]).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
    expect(services.audit.record).not.toHaveBeenCalled();
  });

  it("refuses company settings, contacts, bank and webhooks while off", async () => {
    const { ctx, services } = setup(["read", "write"]);
    for (const [name, args] of [
      ["update_company_settings", { company_name: "X" }],
      ["update_number_formats", { formats: [] }],
      ["import_contacts", { contacts: [{ legal_name: "A" }] }],
      ["delete_contact", { id: CONTACT_ID }],
      ["import_bank_statement", { filename: "v.csv", content_base64: "YQ==" }],
      ["save_webhook", { url: "https://hooks.slack.com/services/x" }],
    ] as const) {
      expect((await call(ctx, name, args)).body.error).toBe("assistant_ability_off");
    }
    expect(services.tenants.update).not.toHaveBeenCalled();
    expect(services.contacts.create).not.toHaveBeenCalled();
    expect(services.bank.importStatement).not.toHaveBeenCalled();
    expect(services.integrations.saveWebhooks).not.toHaveBeenCalled();
  });

  it("runs a switched-on ability and logs it as the assistant's doing", async () => {
    const { ctx, services } = setup(["read", "write"], [{ status: "issued", contactId: CONTACT_ID }], on("payments"));
    const res = await call(ctx, "mark_invoice_paid", { id: INVOICE_ID, paid_at: "2026-12-01" });
    expect(res.isError).toBeUndefined();
    expect(services.invoices.markPaid).toHaveBeenCalledWith(ctx.db, INVOICE_ID, new Date("2026-12-01T12:00:00Z"), undefined, {}, { eet: true });
    expect(services.audit.record).toHaveBeenCalledWith(ctx.db, "tenant-1", {
      entityType: "invoice",
      entityId: INVOICE_ID,
      entityLabel: "mark_invoice_paid",
      action: "assistant_mark_invoice_paid",
    });
  });

  it("does not log a failed call, nor a read", async () => {
    const failed = setup(["read", "write"], [{ status: "issued" }], on("payments"));
    failed.services.invoices.markPaid.mockRejectedValue(new NotFoundException("invoice_not_found"));
    expect((await call(failed.ctx, "mark_invoice_paid", { id: INVOICE_ID })).isError).toBe(true);
    expect(failed.services.audit.record).not.toHaveBeenCalled();
    const read = setup(["read", "write"], [{ webhooks: [] }], on("webhooks"));
    expect((await call(read.ctx, "list_webhooks", {})).isError).toBeUndefined();
    expect(read.services.audit.record).not.toHaveBeenCalled();
  });

  it.each([
    ["an issued document", { status: "issued", number: "2026001", source: "manual" }, "invoice_not_draft"],
    ["a numbered draft", { status: "draft", number: "2026002", source: "manual" }, "invoice_not_draft"],
    ["a paid document", { status: "paid", number: "2026003", source: "manual" }, "invoice_not_draft"],
    ["an imported document", { status: "draft", number: null, source: "import" }, "imported_document"],
  ])("never deletes %s, even with every ability on", async (_name, row, error) => {
    const { ctx, services } = setup(["read", "write"], [row], ALL_ON);
    const res = await call(ctx, "delete_invoice_draft", { id: INVOICE_ID });
    expect(res.body).toMatchObject({ error, status: 403 });
    expect(services.invoices.remove).not.toHaveBeenCalled();
    expect(services.audit.record).not.toHaveBeenCalled();
  });

  it("deletes a draft that was never issued", async () => {
    const { ctx, services } = setup(["read", "write"], [{ status: "pending_review", number: null, source: "mcp", lockedAt: null }], on("delete_drafts"));
    expect((await call(ctx, "delete_invoice_draft", { id: INVOICE_ID })).isError).toBeUndefined();
    expect(services.invoices.remove).toHaveBeenCalledWith(ctx.db, INVOICE_ID);
  });

  it.each(DASHBOARD_ONLY_COMPANY_FIELDS.map((f) => [f]))("keeps %s dashboard-only with every ability on", async (field) => {
    const { ctx, services } = setup(["read", "write"], undefined, ALL_ON);
    const res = await call(ctx, "update_company_settings", { [field]: null });
    expect(res.isError).toBe(true);
    expect(["dashboard_only", "validation_failed"]).toContain(res.body.error);
    expect(services.tenants.update).not.toHaveBeenCalled();
  });

  it("shows webhooks by host only, never the URL or its secret", async () => {
    const hook = { id: "h1", name: "Slack", url: "https://hooks.slack.com/services/T0/B0/secret", kind: "slack", events: ["invoice_paid"], enabled: true, secret: "whsec" };
    const { ctx } = setup(["read"], [{ webhooks: [hook] }], on("webhooks"));
    const res = await call(ctx, "list_webhooks", {});
    expect(res.body).toEqual([{ id: "h1", name: "Slack", host: "hooks.slack.com", kind: "slack", events: ["invoice_paid"], enabled: true }]);
    expect(JSON.stringify(res.body)).not.toContain("secret");
  });

  describe("limited to selected contacts", () => {
    const limited = (rows: unknown[] = [{ status: "issued", contactId: OTHER_CONTACT }]) =>
      setup(["read", "write"], rows, { abilities: [...ASSISTANT_ABILITIES], contactIds: [CONTACT_ID] });

    it("refuses a tool that could reach other contacts", async () => {
      const { ctx, services } = limited();
      for (const [name, args] of [
        ["create_contact", { legal_name: "Nová" }],
        ["list_expenses", {}],
        ["import_contacts", { contacts: [{ legal_name: "A" }] }],
        ["rematch_bank_transactions", {}],
      ] as const) {
        expect((await call(ctx, name, args)).body.error).toBe("assistant_contacts_restricted");
      }
      expect(services.contacts.create).not.toHaveBeenCalled();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const res: any = await handleMessage(ctx, rpc("tools/list"));
      const listed = res.result.tools.map((t: { name: string }) => t.name);
      expect(listed).not.toContain("create_contact");
      expect(listed).toContain("list_contacts");
    });

    it("refuses another customer's document and contact", async () => {
      const { ctx, services } = limited();
      expect((await call(ctx, "mark_invoice_paid", { id: INVOICE_ID })).body.error).toBe("assistant_contact_not_allowed");
      expect((await call(ctx, "get_contact", { id: OTHER_CONTACT })).body.error).toBe("assistant_contact_not_allowed");
      expect((await call(ctx, "create_invoice_draft", { ...draft, contact_id: OTHER_CONTACT })).body.error).toBe("assistant_contact_not_allowed");
      expect(services.invoices.markPaid).not.toHaveBeenCalled();
      expect(services.invoices.create).not.toHaveBeenCalled();
    });

    it("works with an allowed customer's document", async () => {
      const { ctx, services } = limited([{ status: "issued", contactId: CONTACT_ID }]);
      expect((await call(ctx, "mark_invoice_paid", { id: INVOICE_ID })).isError).toBeUndefined();
      expect(services.invoices.markPaid).toHaveBeenCalled();
    });
  });
});

describe("InvoicesService.create for MCP drafts", () => {
  let service: InvoicesService;
  beforeEach(() => {
    service = new InvoicesService({ sendInvoiceEmail: vi.fn() } as unknown as EmailService, { generate: vi.fn() } as unknown as InvoicePdfService);
  });

  const created = async (opts?: { review?: "mcp" }) => {
    const values = vi.fn(() => ({ returning: vi.fn(async () => [{ id: INVOICE_ID, tenantId: "tenant-1", invoiceNumber: null, documentType: "invoice" }]) }));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = { insert: vi.fn(() => ({ values })), select: vi.fn(), update: vi.fn() } as any;
    const dto = { document_type: "invoice", contact_id: null, currency: "CZK", language: "cs", line_items: [{ description: "Kurz", quantity: 1, unit_price: 100, vat_rate: null }] };
    await service.create(db, "tenant-1", dto as never, "api", null, opts);
    return (values.mock.calls[0] as unknown[])[0] as Record<string, unknown>;
  };

  it("lands in pending_review, marked like an AI draft", async () => {
    expect(await created({ review: "mcp" })).toMatchObject({ status: "pending_review", source: "api", rawAiPayload: { prefilledByAi: true, channel: "mcp" } });
  });

  it("stays a plain draft for the REST API", async () => {
    expect(await created()).toMatchObject({ status: "draft", rawAiPayload: null });
  });
});
