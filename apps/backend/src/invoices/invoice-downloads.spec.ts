import { describe, expect, it } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { DOWNLOAD_REPEAT_WINDOW_MS, recordInvoiceDownload } from "./invoice-downloads";

const dialect = new PgDialect();
const NOW = new Date("2026-12-07T10:00:00.000Z");
const USER = "00000000-0000-4000-8000-000000000001";

/** A drizzle stand-in: selects answer from the queue and keep their WHERE as SQL text; inserts are recorded. */
function fakeDb(selects: unknown[][]) {
  const wheres: { sql: string; params: unknown[] }[] = [];
  const inserts: Record<string, unknown>[] = [];
  const select = () => {
    const c: Record<string, unknown> = {};
    c.from = () => c;
    c.where = (w: SQL) => {
      wheres.push(dialect.sqlToQuery(w));
      return c;
    };
    c.limit = () => Promise.resolve(selects.shift() ?? []);
    return c;
  };
  return {
    wheres,
    inserts,
    db: {
      select,
      insert: () => ({
        values: (v: Record<string, unknown>) => {
          inserts.push(v);
          return Promise.resolve();
        },
      }),
    } as never,
  };
}

describe("recordInvoiceDownload", () => {
  it("writes one entry with the format and the invoice number it looked up", async () => {
    const f = fakeDb([[], [{ invoiceNumber: "FV 2026/007" }]]);
    const wrote = await recordInvoiceDownload(f.db, "t1", "inv-1", "ISDOC", { action: "downloaded", userId: USER, now: NOW });
    expect(wrote).toBe(true);
    expect(f.inserts).toEqual([
      {
        tenantId: "t1",
        entityType: "invoice",
        entityId: "inv-1",
        entityLabel: "FV 2026/007",
        action: "downloaded",
        changes: [{ field: "format", from: null, to: "ISDOC" }],
      },
    ]);
  });

  it("uses the given label without a lookup", async () => {
    const f = fakeDb([[]]);
    await recordInvoiceDownload(f.db, "t1", "inv-1", "PDF", { action: "downloaded_public", userId: null, label: "FV 1", now: NOW });
    expect(f.wheres).toHaveLength(1);
    expect(f.inserts[0]).toMatchObject({ entityLabel: "FV 1", action: "downloaded_public" });
    // No user, no visitor detail: only what the column defaults add.
    expect(Object.keys(f.inserts[0]!).sort()).toEqual(["action", "changes", "entityId", "entityLabel", "entityType", "tenantId"]);
  });

  it("writes nothing for a repeat inside the window", async () => {
    const f = fakeDb([[{ id: "a1" }]]);
    const wrote = await recordInvoiceDownload(f.db, "t1", "inv-1", "PDF", { action: "downloaded", userId: USER, now: NOW });
    expect(wrote).toBe(false);
    expect(f.inserts).toEqual([]);
  });

  it("counts as a repeat only the same document, action, format and member, within the window", async () => {
    const f = fakeDb([[{ id: "a1" }]]);
    await recordInvoiceDownload(f.db, "t1", "inv-1", "UBL", { action: "downloaded", userId: USER, now: NOW });
    const { sql, params } = f.wheres[0]!;
    expect(params).toEqual(
      expect.arrayContaining([
        "t1",
        "invoice",
        "inv-1",
        "downloaded",
        USER,
        new Date(NOW.getTime() - DOWNLOAD_REPEAT_WINDOW_MS).toISOString(),
        JSON.stringify([{ field: "format", from: null, to: "UBL" }]),
      ]),
    );
    expect(sql).toContain(`"audit_log"."user_id" = `);
    expect(sql).toContain(`"audit_log"."created_at" > `);
    expect(sql).toContain("@>");
  });

  it("matches the buyer's repeats by the missing user", async () => {
    const f = fakeDb([[{ id: "a1" }]]);
    await recordInvoiceDownload(f.db, "t1", "inv-1", "PDF", { action: "downloaded_public", userId: null, now: NOW });
    expect(f.wheres[0]!.sql).toContain(`"audit_log"."user_id" is null`);
    expect(f.wheres[0]!.params).toContain("downloaded_public");
  });

  it("the window is five minutes", () => {
    expect(DOWNLOAD_REPEAT_WINDOW_MS).toBe(5 * 60 * 1000);
  });
});
