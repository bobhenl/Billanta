import { describe, expect, it, vi } from "vitest";
import { TimeTrackingService } from "./time-tracking.service";

const ENTRY = {
  id: "e1",
  contactId: "c1",
  projectId: null,
  billable: true,
  invoiceId: null,
  endedAt: new Date("2026-03-02T10:00:00Z"),
  startedAt: new Date("2026-03-02T08:00:00Z"),
  minutes: 120,
  hourlyRate: "50",
  description: null,
};

/** Each awaited query resolves to the next of `results`, however its chain is built. */
function fakeDb(results: unknown[]) {
  const db: Record<string, unknown> = {};
  const chain = () => {
    const c: Record<string, unknown> = {};
    for (const m of ["from", "leftJoin", "where", "orderBy", "limit", "set"]) c[m] = () => c;
    c.then = (resolve: (v: unknown) => unknown) => resolve(results.shift());
    return c;
  };
  db.select = chain;
  db.update = chain;
  return db as never;
}

async function invoiceFor(tenant: Record<string, unknown>) {
  const create = vi.fn().mockResolvedValue({ id: "inv1" });
  const service = new TimeTrackingService({ create } as never);
  await service.invoice(fakeDb([[{ entry: ENTRY, project: null }], [tenant], []]), "t", { entry_ids: ["e1"], group_by: "project" } as never);
  return create.mock.calls[0]![2];
}

describe("TimeTrackingService.invoice", () => {
  it("bills a Slovak company at the Slovak rate, in euros and Slovak", async () => {
    const dto = await invoiceFor({ vatPayer: true, country: "SK", defaultLocale: "sk", defaultDueDays: 14 });
    expect(dto.currency).toBe("EUR");
    expect(dto.language).toBe("sk");
    expect(dto.line_items[0].vat_rate).toBe(23);
    expect(dto.line_items[0].description).toMatch(/^Práca/);
  });

  it("keeps a Czech company on 21 % and CZK", async () => {
    const dto = await invoiceFor({ vatPayer: true, country: "CZ", defaultLocale: "cs", defaultDueDays: 14 });
    expect(dto.currency).toBe("CZK");
    expect(dto.language).toBe("cs");
    expect(dto.line_items[0].vat_rate).toBe(21);
  });

  it("gives a German company its own rate and German lines", async () => {
    const dto = await invoiceFor({ vatPayer: true, country: "DE", defaultLocale: "de", defaultDueDays: 14 });
    expect(dto.currency).toBe("EUR");
    expect(dto.language).toBe("de");
    expect(dto.line_items[0].vat_rate).toBe(19);
    expect(dto.line_items[0].description).toMatch(/^Arbeitsleistung/);
  });

  it("leaves VAT off for a non-payer", async () => {
    const dto = await invoiceFor({ vatPayer: false, country: "SK", defaultLocale: "sk", defaultDueDays: 14 });
    expect(dto.line_items[0].vat_rate).toBeNull();
  });
});
