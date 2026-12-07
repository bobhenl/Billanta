import { describe, expect, it, vi } from "vitest";
import type * as schema from "../../drizzle/schema";
import { runDueTemplates, type RecurringIssuer, type RecurringRunStore } from "./recurring-run";

type Template = typeof schema.recurringInvoiceTemplates.$inferSelect;
type Invoice = typeof schema.invoices.$inferSelect;
type Contact = typeof schema.contacts.$inferSelect;

const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const ymd = (date: Date | null | undefined) => (date ? date.toISOString().slice(0, 10) : null);
const ENVELOPE = "enc:v1:AAAAAAAAAAAAAAAA:c2VhbGVkIHRleHQgaGVyZQ==";

function template(over: Partial<Template> = {}): Template {
  return {
    id: "tpl-1",
    tenantId: "t-1",
    contactId: "c-1",
    frequency: "monthly",
    intervalCount: 1,
    nextRunDate: d("2026-03-01"),
    currency: "CZK",
    lineItemsSnapshot: [{ description: "Hosting", quantity: 1, unitPrice: 1000, vatRate: 21 }],
    encAmounts: null,
    isActive: true,
    mode: "draft",
    autoIssueUserId: null,
    startDate: d("2026-03-01"),
    endDate: null,
    maxRuns: null,
    runsCount: 0,
    dueInDays: 10,
    deletedAt: null,
    lastRunAt: null,
    lastOutcome: null,
    createdAt: d("2026-02-01"),
    updatedAt: d("2026-02-01"),
    ...over,
  } as Template;
}

/**
 * The tables the run touches, in memory. Invoices are unique per schedule
 * and run date like the real partial index; a savepoint undoes its writes
 * when the callback throws, like ROLLBACK TO SAVEPOINT.
 */
function memoryStore(opts: { contact?: Partial<Contact> | null; subscriptionStatus?: string; issuerAllowed?: boolean } = {}) {
  const state = {
    invoices: [] as (Invoice & { lineItems: number })[],
    lineItems: [] as Record<string, unknown>[],
    templates: new Map<string, Template>(),
  };
  const contact =
    opts.contact === null ? null : ({ id: "c-1", legalName: "Acme s.r.o.", email: "billing@acme.test", contactPerson: "Jana", ...opts.contact } as Contact);
  const store: RecurringRunStore = {
    tenant: async () => ({ subscriptionStatus: opts.subscriptionStatus ?? "active", defaultDueDays: 14, language: "cs" }),
    contact: async () => contact,
    issuerAllowed: async () => opts.issuerAllowed ?? true,
    insertInvoice: async (values) => {
      if (state.invoices.some((i) => i.recurringTemplateId === values.recurringTemplateId && i.recurringRunDate === values.recurringRunDate)) return null;
      const row = { noteAbove: null, noteBelow: null, buyerSnapshot: null, needsAttention: false, ...values, id: `inv-${state.invoices.length + 1}`, lineItems: 0 } as Invoice & { lineItems: number };
      state.invoices.push(row);
      return row;
    },
    insertLineItems: async (items) => {
      state.lineItems.push(...(items as Record<string, unknown>[]));
    },
    markNeedsAttention: async (id) => {
      const invoice = state.invoices.find((i) => i.id === id);
      if (invoice) invoice.needsAttention = true;
    },
    updateTemplate: async (id, patch) => {
      state.templates.set(id, { ...(state.templates.get(id) as Template), ...patch });
    },
    savepoint: async (_name, fn) => {
      const before = { invoices: structuredClone(state.invoices), lineItems: [...state.lineItems], templates: new Map(state.templates) };
      try {
        return await fn();
      } catch (err) {
        state.invoices = before.invoices;
        state.lineItems = before.lineItems;
        state.templates = before.templates;
        throw err;
      }
    },
  };
  return { store, state };
}

function issuer(over: Partial<RecurringIssuer> = {}) {
  return { issue: vi.fn(async () => ({})), send: vi.fn(async () => ({})), ...over };
}

/** Runs the cron's loop for `asOf` and keeps the template as the database would after the commit. */
async function cron(store: ReturnType<typeof memoryStore>, iss: RecurringIssuer, t: Template, asOf: Date) {
  store.state.templates.set(t.id, store.state.templates.get(t.id) ?? t);
  const current = store.state.templates.get(t.id)!;
  const run = await runDueTemplates({ store: store.store, issuer: iss, now: () => asOf }, "t-1", [current], asOf);
  return { ...run, template: store.state.templates.get(t.id)! };
}

describe("recurring run, draft mode", () => {
  it("makes a draft for review with the due date counted from the run, and moves on a month", async () => {
    const mem = memoryStore();
    const iss = issuer();
    const { results, notices, template: after } = await cron(mem, iss, template(), d("2026-03-01"));

    expect(results).toEqual([expect.objectContaining({ result: "draft", runDate: "2026-03-01", invoiceId: "inv-1" })]);
    const [invoice] = mem.state.invoices;
    expect(invoice).toMatchObject({ status: "draft", source: "recurring", recurringTemplateId: "tpl-1", recurringRunDate: "2026-03-01", buyerContactPerson: "Jana", language: "cs" });
    expect(ymd(invoice.dueDate)).toBe("2026-03-11");
    // Issued later by a member: the issue date is that day, not the run's.
    expect(invoice.issueDate).toBeNull();
    expect(mem.state.lineItems).toHaveLength(1);
    expect(iss.issue).not.toHaveBeenCalled();
    expect(iss.send).not.toHaveBeenCalled();
    expect(notices.map((n) => n.kind)).toEqual(["draft_ready"]);
    expect(ymd(after.nextRunDate)).toBe("2026-04-01");
    expect(after.runsCount).toBe(1);
    expect(after.lastOutcome).toMatchObject({ result: "draft", invoiceId: "inv-1" });
  });

  it("falls back to the company's due days", async () => {
    const mem = memoryStore();
    await cron(mem, issuer(), template({ dueInDays: null }), d("2026-03-01"));
    expect(ymd(mem.state.invoices[0].dueDate)).toBe("2026-03-15");
  });
});

describe("recurring run, issue and e-mail automatically", () => {
  const auto = (over: Partial<Template> = {}) => template({ mode: "auto", autoIssueUserId: "u-owner", ...over });

  it("issues and sends as the member who switched it on, dated the run day", async () => {
    const mem = memoryStore();
    const iss = issuer();
    const { results } = await cron(mem, iss, auto(), d("2026-03-01"));

    expect(results[0]).toMatchObject({ result: "sent", invoiceId: "inv-1" });
    expect(iss.issue).toHaveBeenCalledWith("inv-1", "u-owner");
    expect(iss.send).toHaveBeenCalledWith("inv-1", "u-owner");
    const [invoice] = mem.state.invoices;
    expect(ymd(invoice.issueDate)).toBe("2026-03-01");
    expect(ymd(invoice.taxableSupplyDate)).toBe("2026-03-01");
    expect(invoice.needsAttention).toBe(false);
  });

  it("never issues twice when the same run is retried", async () => {
    const mem = memoryStore();
    const iss = issuer();
    const t = auto();
    // The same template row twice: a second cron that read it before the first moved it on.
    const first = await runDueTemplates({ store: mem.store, issuer: iss }, "t-1", [t], d("2026-03-01"));
    const second = await runDueTemplates({ store: mem.store, issuer: iss }, "t-1", [t], d("2026-03-01"));

    expect(first.results[0].result).toBe("sent");
    expect(second.results[0]).toMatchObject({ duplicate: true, invoiceId: null });
    expect(mem.state.invoices).toHaveLength(1);
    expect(iss.issue).toHaveBeenCalledTimes(1);
    expect(iss.send).toHaveBeenCalledTimes(1);
  });

  it("does nothing on a second cron the same day once the run moved the schedule on", async () => {
    const mem = memoryStore();
    const iss = issuer();
    await cron(mem, iss, auto(), d("2026-03-01"));
    const again = await cron(mem, iss, auto(), d("2026-03-01"));
    expect(again.results).toEqual([]);
    expect(iss.issue).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["no e-mail on the customer", { contact: { email: null } }, "no_email"],
    ["an encrypted e-mail", { contact: { email: ENVELOPE } }, "email_sealed"],
    ["a lapsed plan", { subscriptionStatus: "past_due" }, "plan_lapsed"],
    ["an issuer who lost the right", { issuerAllowed: false }, "no_issuer"],
  ] as const)("leaves a draft marked for attention and says why on %s", async (_label, opts, reason) => {
    const mem = memoryStore(opts);
    const iss = issuer();
    const { results, notices, template: after } = await cron(mem, iss, auto(), d("2026-03-01"));

    expect(results[0]).toMatchObject({ result: "skipped", reason });
    expect(iss.issue).not.toHaveBeenCalled();
    expect(iss.send).not.toHaveBeenCalled();
    expect(mem.state.invoices[0]).toMatchObject({ status: "draft", needsAttention: true });
    expect(notices).toHaveLength(1);
    expect(notices[0].payload.link).toBe("/invoices/inv-1");
    // The run counts: next month is a new invoice, this one waits for a person.
    expect(ymd(after.nextRunDate)).toBe("2026-04-01");
  });

  it("does not issue a document with encrypted texts", async () => {
    const mem = memoryStore();
    const iss = issuer();
    const { results } = await cron(mem, iss, auto({ lineItemsSnapshot: [{ description: ENVELOPE, quantity: 1, unitPrice: 10 }] }), d("2026-03-01"));
    expect(results[0]).toMatchObject({ result: "skipped", reason: "sealed" });
    expect(iss.issue).not.toHaveBeenCalled();
  });

  it("keeps the draft when issuing is refused (e.g. the plan's document limit)", async () => {
    const mem = memoryStore();
    const iss = issuer({ issue: vi.fn(async () => Promise.reject(Object.assign(new Error("limit"), { getResponse: () => ({ error: "plan_limit" }) }))) });
    const { results, notices } = await cron(mem, iss, auto(), d("2026-03-01"));
    expect(results[0]).toMatchObject({ result: "skipped", reason: "issue_failed" });
    expect(iss.send).not.toHaveBeenCalled();
    expect(mem.state.invoices[0]).toMatchObject({ status: "draft", needsAttention: true });
    expect(notices[0].payload.body).toContain("plan_limit");
  });

  it("gives back the number when issuing fails halfway", async () => {
    const mem = memoryStore();
    const iss = issuer({
      issue: vi.fn(async (invoiceId: string) => {
        // Number taken and status changed, then the exchange-rate lookup (say) throws.
        Object.assign(mem.state.invoices.find((i) => i.id === invoiceId)!, { status: "issued", invoiceNumber: "2026-0001" });
        throw new Error("rate lookup failed");
      }),
    });
    await cron(mem, iss, auto(), d("2026-03-01"));
    expect(mem.state.invoices[0]).toMatchObject({ status: "draft", needsAttention: true });
    expect(mem.state.invoices[0].invoiceNumber ?? null).toBeNull();
  });

  it("reports an issued invoice whose e-mail failed", async () => {
    const mem = memoryStore();
    const iss = issuer({ send: vi.fn(async () => Promise.reject(new Error("rate limited"))) });
    const { results, notices } = await cron(mem, iss, auto(), d("2026-03-01"));
    expect(results[0]).toMatchObject({ result: "issued", reason: "send_failed" });
    expect(notices).toHaveLength(1);
  });
});

describe("recurring run, schedule state", () => {
  it("never runs a paused, deleted or ended schedule", async () => {
    const iss = issuer();
    for (const t of [
      template({ isActive: false }),
      template({ deletedAt: d("2026-02-20") }),
      template({ maxRuns: 2, runsCount: 2 }),
      template({ endDate: d("2026-02-28") }),
    ]) {
      const mem = memoryStore();
      const { results } = await cron(mem, iss, t, d("2026-03-01"));
      expect(results).toEqual([]);
      expect(mem.state.invoices).toHaveLength(0);
    }
  });

  it("switches itself off after the last run", async () => {
    const mem = memoryStore();
    const { template: after } = await cron(mem, issuer(), template({ maxRuns: 1 }), d("2026-03-01"));
    expect(after).toMatchObject({ runsCount: 1, isActive: false });
    const next = await cron(mem, issuer(), after, d("2026-04-01"));
    expect(next.results).toEqual([]);
  });

  it("runs a schedule started on the 31st on the last day of each shorter month", async () => {
    const mem = memoryStore();
    let t = template({ startDate: d("2026-01-31"), nextRunDate: d("2026-01-31") });
    const runDates: string[] = [];
    for (const day of ["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30", "2026-05-31"]) {
      const run = await cron(mem, issuer(), t, d(day));
      runDates.push(...run.results.map((r) => r.runDate));
      t = run.template;
    }
    expect(runDates).toEqual(["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30", "2026-05-31"]);
    expect(mem.state.invoices).toHaveLength(5);
  });

  it("undoes a failing schedule's writes and still runs the others", async () => {
    const mem = memoryStore();
    const errors: string[] = [];
    let call = 0;
    const store: RecurringRunStore = {
      ...mem.store,
      insertLineItems: (items) => (call++ === 0 ? Promise.reject(new Error("boom")) : mem.store.insertLineItems(items)),
    };
    const { results } = await runDueTemplates(
      { store, issuer: issuer(), onError: (t) => errors.push(t.id) },
      "t-1",
      [template({ id: "tpl-a" }), template({ id: "tpl-b" })],
      d("2026-03-01"),
    );
    expect(errors).toEqual(["tpl-a"]);
    expect(results.map((r) => r.templateId)).toEqual(["tpl-b"]);
    expect(mem.state.invoices.map((i) => i.recurringTemplateId)).toEqual(["tpl-b"]);
  });
});
