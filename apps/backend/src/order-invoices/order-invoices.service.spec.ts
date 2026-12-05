import { ForbiddenException } from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";
import { fromOrderSchema } from "./dto/from-order.dto";
import { OrderInvoicesService } from "./order-invoices.service";

/** A query builder stand-in: every call chains, awaiting it gives the next queued result of its kind. */
function fakeDb(selects: unknown[][], inserted: unknown[] = [{ orderId: "1001" }]) {
  const chain = (result: () => unknown): unknown =>
    new Proxy(() => undefined, {
      get: (_t, prop) => (prop === "then" ? (resolve: (v: unknown) => void) => resolve(result()) : () => chain(result)),
      apply: () => chain(result),
    });
  return {
    select: () => chain(() => selects.shift() ?? []),
    insert: () => chain(() => inserted),
    update: () => chain(() => [{ id: "inv-1", status: "pending_review" }]),
    execute: vi.fn(async () => []),
  };
}

const TENANT = { country: "CZ", defaultDueDays: 14, enabledAt: new Date(), enabledBy: "owner-1", dailyLimit: 50, maxAmount: null };
const KEY_WITH_ISSUE = { id: "key-1", email: "", tenantId: "t-1", role: "service" as const, apiKey: true, apiKeyScopes: ["read", "write", "invoices:issue_orders"] };
const body = (over: object = {}) =>
  fromOrderSchema.parse({
    order: { id: "1001" },
    contact_id: "11111111-1111-4111-8111-111111111111",
    currency: "CZK",
    line_items: [{ description: "VIP rank", quantity: 1, unit_price: 299 }],
    issue: true,
    ...over,
  });

function setup() {
  const invoices = {
    create: vi.fn(async (_db: unknown, _t: string, dto: { amount_paid: number | null }, _s: string, _k?: unknown, opts?: { review?: string }) => ({
      id: "inv-1",
      status: opts?.review ? "pending_review" : "draft",
      invoiceNumber: null,
      amountPaid: dto.amount_paid,
    })),
    issue: vi.fn(async () => ({ id: "inv-1", status: "paid", invoiceNumber: "2026-0001" })),
  };
  const audit = { record: vi.fn(async () => undefined) };
  const service = new OrderInvoicesService(invoices as never, { findByIdentifier: vi.fn(), insertContact: vi.fn() } as never, audit as never);
  return { service, invoices, audit };
}

describe("OrderInvoicesService.createFromOrder", () => {
  it("refuses the AI service JWT and dashboard members: only keys and connected apps", async () => {
    const { service, invoices } = setup();
    const db = fakeDb([]);
    await expect(service.createFromOrder(db as never, { id: "svc", tenantId: "t-1", role: "service" }, body())).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.createFromOrder(db as never, { id: "u-1", tenantId: "t-1", role: "owner" }, body())).rejects.toBeInstanceOf(ForbiddenException);
    expect(invoices.create).not.toHaveBeenCalled();
    expect(invoices.issue).not.toHaveBeenCalled();
  });

  it("issues through InvoicesService.issue in the name of whoever switched it on", async () => {
    const { service, invoices } = setup();
    const db = fakeDb([[TENANT], [{ id: "membership-1" }], [{ n: 0 }]]);
    const result = await service.createFromOrder(db as never, KEY_WITH_ISSUE, body());
    expect(invoices.issue).toHaveBeenCalledWith(db, "t-1", "inv-1", "owner-1");
    expect(result).toMatchObject({ issued: true, draft_reason: null, replayed: false });
    // Paid at checkout: the draft carries the whole total as paid.
    expect(invoices.create.mock.calls[0][2]).toMatchObject({ amount_paid: 299, order_number: "1001", document_type: "invoice" });
  });

  it("keeps a draft for review when the key lacks the issue scope", async () => {
    const { service, invoices } = setup();
    const db = fakeDb([[TENANT], [{ id: "membership-1" }]]);
    const result = await service.createFromOrder(db as never, { ...KEY_WITH_ISSUE, apiKeyScopes: ["read", "write"] }, body());
    expect(invoices.issue).not.toHaveBeenCalled();
    expect(invoices.create.mock.calls[0][5]).toEqual({ review: "order" });
    expect(result).toMatchObject({ issued: false, draft_reason: "scope_missing" });
  });

  it("keeps a draft for review when the company did not switch order issuing on", async () => {
    const { service, invoices } = setup();
    const db = fakeDb([[{ ...TENANT, enabledAt: null, enabledBy: null }]]);
    const result = await service.createFromOrder(db as never, KEY_WITH_ISSUE, body());
    expect(invoices.issue).not.toHaveBeenCalled();
    expect(result).toMatchObject({ issued: false, draft_reason: "order_issuing_off" });
  });

  it("falls back to a draft when issuing itself is refused", async () => {
    const { service, invoices } = setup();
    invoices.issue.mockRejectedValueOnce(new ForbiddenException("document_limit_reached"));
    const db = fakeDb([[TENANT], [{ id: "membership-1" }], [{ n: 0 }]]);
    const result = await service.createFromOrder(db as never, KEY_WITH_ISSUE, body());
    expect(result).toMatchObject({ issued: false, draft_reason: "issue_failed" });
    // Lock, savepoint, rollback to it: the request's transaction survives the refusal.
    expect(db.execute.mock.calls.map((c) => JSON.stringify(c)).some((c) => c.includes("ROLLBACK TO SAVEPOINT"))).toBe(true);
  });

  it("returns the first invoice for an order it has seen", async () => {
    const { service, invoices } = setup();
    const db = fakeDb([[{ invoiceId: "inv-1", draftReason: null }], [{ id: "inv-1", status: "paid", invoiceNumber: "2026-0001" }]], []);
    const result = await service.createFromOrder(db as never, KEY_WITH_ISSUE, body());
    expect(invoices.create).not.toHaveBeenCalled();
    expect(result).toMatchObject({ replayed: true, issued: true, invoice: { id: "inv-1" } });
  });
});
