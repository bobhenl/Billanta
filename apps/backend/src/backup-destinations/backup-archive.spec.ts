import { describe, expect, it } from "vitest";
import { unzip } from "../common/xlsx-read";
import { buildBackupArchiveEntries, rowsToCsv, safeFileName } from "./backup-archive";
import type { ExportBundle } from "./export.service";
import { buildZip } from "./zip.util";

const bundle = {
  exportedAt: "2026-12-09T02:00:00.000Z",
  tenant: { id: "t1", companyName: "Firma s.r.o.", legalName: "Firma s.r.o.", ico: "12345678", dic: null },
  invoices: [{ id: "i1", invoiceNumber: "2026001", total: "121.00", lineItems: [{ id: "l1", invoiceId: "i1", description: "Práce; hodiny" }] }],
  contacts: [{ id: "c1", name: "Žluťoučký kůň", isCompany: true }],
  expenses: [],
  attachments: {
    invoices: [
      { id: "a1", invoiceId: "i1", filename: "smlouva.pdf", mime: "application/pdf", data: Buffer.from("PDF1").toString("base64"), encMeta: null },
      { id: "a2", invoiceId: "i1", filename: "smlouva.pdf", mime: "application/pdf", data: Buffer.from("PDF2").toString("base64"), encMeta: null },
      { id: "a3", invoiceId: "i1", filename: "secret-name.pdf", mime: "application/octet-stream", data: Buffer.from("SEALED").toString("base64"), encMeta: "x" },
    ],
    expenses: [],
  },
} as unknown as ExportBundle;

describe("rowsToCsv", () => {
  it("writes a BOM, snake_case headers, CRLF and quotes cells with the separator", () => {
    const csv = rowsToCsv([{ invoiceNumber: "1", note: "a;b" }, { invoiceNumber: "2", paid: true, at: new Date("2026-01-01T00:00:00Z") }]);
    expect(csv).toBe('﻿invoice_number;note;paid;at\r\n1;"a;b";;\r\n2;;true;2026-01-01T00:00:00.000Z\r\n');
  });
});

describe("safeFileName", () => {
  it("cannot climb out of its folder", () => {
    expect(safeFileName("../../etc/passwd", "x")).toBe("_.._etc_passwd");
    expect(safeFileName("...", "fallback")).toBe("fallback");
  });
});

describe("buildBackupArchiveEntries", () => {
  const files = unzip(
    buildZip(buildBackupArchiveEntries(bundle, [{ invoiceId: "i1", filename: "2026001.pdf", content: Buffer.from("%PDF") }], [{ invoiceId: "i2", invoiceNumber: "2026002", reason: "sealed" }])),
    () => true,
  );

  it("has data, CSV tables, PDFs, attachments, a manifest and a README", () => {
    expect([...files.keys()].sort()).toEqual([
      "README.txt",
      "attachments/invoices/i1/a3.sealed",
      "attachments/invoices/i1/smlouva-2.pdf",
      "attachments/invoices/i1/smlouva.pdf",
      "csv/contacts.csv",
      "csv/expenses.csv",
      "csv/invoice_line_items.csv",
      "csv/invoices.csv",
      "data.json",
      "manifest.json",
      "pdf/2026001.pdf",
    ]);
  });

  it("keeps attachment bytes out of data.json and as real files", () => {
    const data = JSON.parse(files.get("data.json")!.toString("utf8"));
    expect(data.attachments.invoices[0]).not.toHaveProperty("data");
    expect(data.invoices[0].lineItems).toHaveLength(1);
    expect(files.get("attachments/invoices/i1/smlouva.pdf")!.toString()).toBe("PDF1");
    expect(files.get("attachments/invoices/i1/a3.sealed")!.toString()).toBe("SEALED");
  });

  it("splits line items into their own table", () => {
    expect(files.get("csv/invoices.csv")!.toString("utf8")).not.toContain("line_items");
    expect(files.get("csv/invoice_line_items.csv")!.toString("utf8")).toContain('"Práce; hodiny"');
  });

  it("lists every file and every skipped PDF in the manifest", () => {
    const manifest = JSON.parse(files.get("manifest.json")!.toString("utf8"));
    expect(manifest.counts).toEqual({ invoices: 1, contacts: 1, expenses: 0, pdfs: 1, attachments: 3 });
    expect(manifest.pdfsSkipped).toEqual([{ invoiceId: "i2", invoiceNumber: "2026002", reason: "sealed" }]);
    expect(manifest.attachments.find((a: { id: string }) => a.id === "a3")).toMatchObject({ encrypted: true, path: "attachments/invoices/i1/a3.sealed" });
  });
});
