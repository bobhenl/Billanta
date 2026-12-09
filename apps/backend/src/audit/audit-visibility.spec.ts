import { readFileSync } from "node:fs";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { describe, expect, it } from "vitest";
import * as schema from "../../drizzle/schema";
import { InvoicesService } from "../invoices/invoices.service";
import { NotificationsService, recipientsOf } from "../notifications/notifications.service";
import { eventsHiddenFor } from "../notifications/notification-prefs";
import { SEALED_PLACEHOLDER } from "../vault/sealed";
import { nameForNotice } from "../vault/sealed-contacts";
import { entryForViewer, holdsEnvelope } from "./audit-visibility";
import { AuditService } from "./audit.service";

// Never connects: postgres-js opens a connection only when a query runs, and these only render SQL.
const db = drizzle(postgres("postgres://nobody@127.0.0.1:1/none", { max: 1 }), { schema });
const TENANT = "11111111-1111-4111-8111-111111111111";

// Two members of the same company: an accountant with the role defaults, and
// a viewer kept away from invoices, the bank and the company settings.
const accountant = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", role: "accountant", permissions: null };
const restricted = {
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  role: "viewer",
  permissions: { invoices: "none", bank: "none", settings: "none", expenses: "none" },
};

const rendered = (viewer: typeof accountant | typeof restricted) => new AuditService().listQuery(db, TENANT, {}, viewer).toSQL();

describe("change history per member", () => {
  it("leaves out the entry types of areas the member has no access to, in the query", () => {
    const { sql, params } = rendered(restricted);
    expect(sql).toContain('"audit_log"."entity_type" not in');
    for (const type of ["invoice", "expense", "bank_account", "tenant", "api_key", "oauth_app"]) expect(params).toContain(type);
    // Contacts are still theirs, and so is the team.
    expect(params).not.toContain("contact");
    expect(params).not.toContain("member");
  });

  it("keeps every type for a member who sees every area", () => {
    const { sql, params } = rendered(accountant);
    expect(sql).not.toContain("not in");
    expect(params).not.toContain("invoice");
  });

  it("hides imports by what they made: invoices and payouts without invoices, the contacts CSV stays", () => {
    const { sql, params } = rendered(restricted);
    expect(sql).toMatch(/not \("audit_log"\."entity_type" = \$\d+ and not "audit_log"\."action" = \$\d+\)/);
    expect(sql).toMatch(/not \("audit_log"\."entity_type" = \$\d+ and "audit_log"\."action" like \$\d+\)/);
    expect(params).toContain("payout_%");
    const contactsOnly = new AuditService().listQuery(db, TENANT, {}, { role: "viewer", permissions: { contacts: "none" } }).toSQL();
    expect(contactsOnly.sql).toMatch(/not \("audit_log"\."entity_type" = \$\d+ and "audit_log"\."action" = \$\d+\)/);
    expect(contactsOnly.params).toContain("contacts_csv");
    expect(contactsOnly.params).toContain("contact");
  });

  it("hides payout accounts from a member who has settings but no bank", () => {
    const { params } = new AuditService().listQuery(db, TENANT, {}, { role: "accountant", permissions: { bank: "none" } }).toSQL();
    expect(params).toContain("bank_account");
    expect(params).not.toContain("tenant");
  });

  it("the list endpoint blanks bank fields of the rows it returns", async () => {
    const service = new AuditService();
    const row = { entityType: "tenant", changes: [{ field: "bankAccountIban", from: "CZ65", to: "CZ66" }] };
    (service as unknown as { listQuery: () => Promise<unknown[]> }).listQuery = async () => [row];
    const { items } = await service.list(db, TENANT, {}, { role: "accountant", permissions: { bank: "none" } });
    expect(items[0].changes).toEqual([{ field: "bankAccountIban", from: null, to: null }]);
  });

  it("the owner and admins read everything", () => {
    for (const role of ["owner", "admin"]) {
      expect(new AuditService().listQuery(db, TENANT, {}, { role, permissions: { invoices: "none" } }).toSQL().sql).not.toContain("not in");
    }
  });

  it("blanks the company's bank account in settings entries without bank access", () => {
    const entry = {
      entityType: "tenant",
      changes: [
        { field: "bankAccountNumber", from: "123/0100", to: "456/0800" },
        { field: "companyName", from: "A", to: "B" },
      ],
    };
    const blanked = entryForViewer(entry, { role: "viewer", permissions: { bank: "none" } });
    expect(blanked.changes).toEqual([
      { field: "bankAccountNumber", from: null, to: null },
      { field: "companyName", from: "A", to: "B" },
    ]);
    expect(entryForViewer(entry, accountant)).toBe(entry);
  });

  it("keeps the record-level rule in RLS: entries of a hidden client, invoice or expense are not selected", () => {
    const policies = readFileSync(join(__dirname, "../../drizzle/rls-policies.sql"), "utf8");
    const policy = policies.slice(policies.indexOf("CREATE POLICY member_visibility ON audit_log"));
    expect(policy).toContain("entity_type NOT IN ('invoice', 'contact', 'expense') OR NOT app_row_hidden(entity_type, entity_id)");
  });
});

describe("notifications per member", () => {
  it("doesn't deliver or list events of areas the member can't read", () => {
    expect(eventsHiddenFor(restricted.role, restricted.permissions)).toEqual(
      expect.arrayContaining(["invoice_paid", "invoice_sent", "draft_ready", "bank_import", "bank_consent"]),
    );
    expect(eventsHiddenFor(restricted.role, restricted.permissions)).not.toContain("member_joined");
    expect(eventsHiddenFor(accountant.role, accountant.permissions)).toEqual([]);
    const service = new NotificationsService({} as never, {} as never, {} as never);
    const { sql, params } = service.listQuery(db, restricted).toSQL();
    expect(sql).toContain('"notifications"."kind" not in');
    expect(params).toContain("bank_import");
    expect(service.listQuery(db, accountant).toSQL().sql).not.toContain("not in");
  });

  it("delivers an invoice or bank event only to the member who reads that area", () => {
    const members = [
      { userId: accountant.id, role: accountant.role, permissions: accountant.permissions },
      { userId: restricted.id, role: restricted.role, permissions: restricted.permissions },
    ];
    const ids = (kind: Parameters<typeof recipientsOf>[1], notSeeing = new Set<string>()) => recipientsOf(members, kind, notSeeing).map((m) => m.userId);
    expect(ids("invoice_paid")).toEqual([accountant.id]);
    expect(ids("bank_import")).toEqual([accountant.id]);
    expect(ids("member_joined")).toEqual([accountant.id, restricted.id]);
    expect(ids("member_joined", new Set([restricted.id]))).toEqual([accountant.id]);
  });
});

// Důvěrný režim -------------------------------------------------------------

const ENVELOPE = `enc:v1:AAAAAAAAAAAAAAAA:${"Q".repeat(24)}`;

function recordingDb() {
  const inserted: Record<string, unknown>[] = [];
  const executed: unknown[] = [];
  const fake = {
    insert: () => ({ values: async (v: Record<string, unknown>) => void inserted.push(v) }),
    execute: async (q: unknown) => void executed.push(q),
  };
  return { db: fake as never, inserted, executed };
}

describe("confidential values never reach the history", () => {
  it("logs a plain → encrypted change only as changed, and blanks the record's earlier entries", async () => {
    const { db: fake, inserted, executed } = recordingDb();
    await new AuditService().record(fake, TENANT, {
      entityType: "contact",
      entityId: accountant.id,
      entityLabel: "Jan Novák",
      action: "updated",
      changes: [
        { field: "legalName", from: "Jan Novák", to: ENVELOPE },
        { field: "ico", from: "1", to: "2" },
      ],
    });
    expect(inserted[0].changes).toEqual([
      { field: "legalName", from: null, to: null },
      { field: "ico", from: "1", to: "2" },
    ]);
    expect(JSON.stringify(inserted[0])).not.toContain("Jan Novák\",\"to");
    expect(executed).toHaveLength(1);
  });

  it("blanks earlier entries on a 'sealed' entry, and never stores an envelope as the label", async () => {
    const { db: fake, inserted, executed } = recordingDb();
    await new AuditService().record(fake, TENANT, { entityType: "invoice", entityId: accountant.id, entityLabel: "2026001", action: "sealed" });
    expect(executed).toHaveLength(1);
    await new AuditService().record(fake, TENANT, { entityType: "expense", entityId: accountant.id, entityLabel: ENVELOPE, action: "made_private" });
    expect(inserted[1].entityLabel).toBe(SEALED_PLACEHOLDER);
    expect(executed).toHaveLength(1);
  });

  it("an edit inside an already encrypted record redacts nothing else", async () => {
    const { db: fake, inserted, executed } = recordingDb();
    await new AuditService().record(fake, TENANT, {
      entityType: "contact",
      entityId: accountant.id,
      action: "updated",
      changes: [{ field: "legalName", from: ENVELOPE, to: ENVELOPE.replace("QQ", "QA") }],
    });
    expect(inserted[0].changes).toEqual([{ field: "legalName", from: null, to: null }]);
    expect(executed).toHaveLength(0);
  });

  it("finds an envelope inside line items and snapshots", () => {
    expect(holdsEnvelope([`${ENVELOPE}`, "x"])).toBe(true);
    expect(holdsEnvelope({ buyer: { legalName: ENVELOPE } })).toBe(true);
    expect(holdsEnvelope(["Konzultace – 1 × 1000"])).toBe(false);
  });

  it("a document with sealed amounts logs no amounts", async () => {
    const calls: { changes?: unknown }[] = [];
    const audit = { record: async (_db: unknown, _t: string, e: { changes?: unknown }) => void calls.push(e) };
    const service = new InvoicesService({} as never, {} as never, undefined, undefined, audit as never);
    const log = (service as unknown as { log: (...a: unknown[]) => Promise<void> }).log.bind(service);
    const changes = [
      { field: "amountPaid", from: 0, to: 1200 },
      { field: "dueDate", from: "a", to: "b" },
    ];
    await log({}, { id: "i", tenantId: TENANT, invoiceNumber: "1", documentType: "invoice", encAmounts: ENVELOPE }, "partial_payment", changes);
    expect(calls[0].changes).toEqual([
      { field: "amountPaid", from: null, to: null },
      { field: "dueDate", from: "a", to: "b" },
    ]);
    await log({}, { id: "i", tenantId: TENANT, invoiceNumber: "1", documentType: "invoice", encAmounts: null }, "partial_payment", changes);
    expect(calls[1].changes).toEqual(changes);
  });

  it("a draft notice names the customer only when the company doesn't encrypt contacts", async () => {
    const vaultDb = (categories: string[] | null) =>
      ({ select: () => ({ from: () => ({ where: () => ({ limit: async () => (categories ? [{ categories }] : []) }) }) }) }) as never;
    expect(await nameForNotice(vaultDb(["contacts"]), TENANT, "Jan Novák")).toBeNull();
    expect(await nameForNotice(vaultDb(["attachments"]), TENANT, "Jan Novák")).toBe("Jan Novák");
    expect(await nameForNotice(vaultDb(null), TENANT, "Jan Novák")).toBe("Jan Novák");
    expect(await nameForNotice(vaultDb(null), TENANT, ENVELOPE)).toBeNull();
  });

  it("the redaction function only blanks values of one record of the current company", () => {
    const policies = readFileSync(join(__dirname, "../../drizzle/rls-policies.sql"), "utf8");
    const fn = policies.slice(policies.indexOf("CREATE OR REPLACE FUNCTION audit_redact_entity"), policies.indexOf("GRANT EXECUTE ON FUNCTION audit_redact_entity"));
    expect(fn).toContain("SECURITY DEFINER");
    expect(fn).toContain("SET search_path = public");
    expect(fn).toContain("a.tenant_id = nullif(current_setting('app.current_tenant_id', true), '')::uuid");
    expect(fn).toContain("a.entity_id = p_entity_id");
    expect(fn).toContain("'from', NULL, 'to', NULL");
    expect(fn).toContain("WHEN e.c->>'field' = 'stepUp' THEN e.c");
    expect(fn).not.toMatch(/DELETE/i);
  });
});
