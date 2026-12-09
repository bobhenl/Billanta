import { csvCell } from "../exports/csv-cell";
import type { ExportBundle } from "./export.service";
import type { ZipEntry } from "./zip.util";

/** A rendered document for `pdf/`. */
export interface ArchivePdf {
  invoiceId: string;
  filename: string;
  content: Buffer;
}

/** A document without a PDF in the archive, and why (a sealed one only the browser can draw). */
export interface ArchiveSkip {
  invoiceId: string;
  invoiceNumber: string | null;
  reason: string;
}

/** Statuses that have a real document to print. Drafts and AI drafts waiting for review do not. */
export const PDF_STATUSES: ReadonlySet<string> = new Set(["issued", "paid", "cancelled"]);

const snake = (key: string) => key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

function cellOf(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "number") return csvCell(value);
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "object") return csvCell(JSON.stringify(value));
  return csvCell(String(value));
}

/**
 * One table as CSV: `;`-separated with a BOM and CRLF, the way the other
 * exports in this app are written, so it opens in Excel with diacritics
 * intact. Columns are the union of the rows' keys, in first-seen order,
 * snake_cased like the database columns.
 */
export function rowsToCsv(rows: Record<string, unknown>[]): string {
  const columns: string[] = [];
  const known = new Set<string>();
  for (const row of rows) {
    for (const key of Object.keys(row)) {
      if (!known.has(key)) {
        known.add(key);
        columns.push(key);
      }
    }
  }
  const lines = [columns.map(snake).join(";"), ...rows.map((row) => columns.map((c) => cellOf(row[c])).join(";"))];
  return `﻿${lines.join("\r\n")}\r\n`;
}

/** A file name that cannot escape its folder or clash with a sibling. */
export function safeFileName(name: string, fallback: string): string {
  const cleaned = name
    .normalize("NFC")
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "_")
    .replace(/^\.+/, "")
    .trim()
    .slice(0, 150);
  return cleaned || fallback;
}

function uniqueName(name: string, taken: Set<string>): string {
  if (!taken.has(name)) {
    taken.add(name);
    return name;
  }
  const dot = name.lastIndexOf(".");
  const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
  for (let i = 2; ; i++) {
    const candidate = `${stem}-${i}${ext}`;
    if (!taken.has(candidate)) {
      taken.add(candidate);
      return candidate;
    }
  }
}

const README = [
  "Billanta – záloha dat / záloha údajov / data backup",
  "",
  "CS: data.json obsahuje všechna data firmy (doklady s položkami, kontakty, náklady, opakované šablony).",
  "    Složka csv/ má stejné tabulky pro Excel, pdf/ vystavené doklady a attachments/ přílohy.",
  "    Vše je v otevřených formátech. Zpětný import celé zálohy do Billanty zatím neumíme, napište podpoře.",
  "SK: data.json obsahuje všetky údaje firmy (doklady s položkami, kontakty, náklady, opakované šablóny).",
  "    Priečinok csv/ má rovnaké tabuľky pre Excel, pdf/ vystavené doklady a attachments/ prílohy.",
  "    Všetko je v otvorených formátoch. Spätný import celej zálohy do Billanty zatiaľ nevieme, napíšte podpore.",
  "EN: data.json holds all company data (documents with lines, contacts, expenses, recurring templates).",
  "    csv/ has the same tables for spreadsheets, pdf/ the issued documents and attachments/ the attachments.",
  "    Everything is in open formats. Billanta cannot import a whole backup back yet; ask support for help.",
  "",
  "manifest.json lists every file. Attachments ending in .sealed were encrypted in your browser",
  "(confidential mode) and open only in Billanta with your vault key or recovery code.",
  "",
].join("\r\n");

/**
 * The files of a ZIP backup. `data.json` is the same bundle the JSON format
 * sends, minus the attachment bytes, which go into `attachments/` as real
 * files instead of base64 inside JSON. Attachments sealed in the browser stay
 * sealed (`.sealed`, their name and type are encrypted too); nothing is
 * decrypted for a backup.
 */
export function buildBackupArchiveEntries(
  bundle: ExportBundle,
  pdfs: ArchivePdf[],
  skipped: ArchiveSkip[],
  now: Date = new Date(),
): ZipEntry[] {
  const entries: ZipEntry[] = [];
  const add = (name: string, data: Buffer | string) =>
    entries.push({ name, data: typeof data === "string" ? Buffer.from(data, "utf8") : data, modified: now });

  const attachmentFiles: Array<{ id: string; owner: "invoice" | "expense"; ownerId: string; path: string; encrypted: boolean; mime: string }> = [];
  const taken = new Set<string>();
  const attachmentEntries: Array<[string, Buffer]> = [];
  const placeAttachments = (
    owner: "invoice" | "expense",
    rows: Array<{ id: string; filename: string; mime: string; data: string; encMeta: string | null } & Record<string, unknown>>,
    ownerIdOf: (row: Record<string, unknown>) => string,
  ) => {
    for (const row of rows) {
      const ownerId = ownerIdOf(row);
      const encrypted = Boolean(row.encMeta);
      // A sealed file's real name is inside the envelope; its id is all we can show.
      const base = encrypted ? `${row.id}.sealed` : safeFileName(row.filename, row.id);
      const path = uniqueName(`attachments/${owner}s/${ownerId}/${base}`, taken);
      attachmentEntries.push([path, Buffer.from(row.data, "base64")]);
      attachmentFiles.push({ id: row.id, owner, ownerId, path, encrypted, mime: row.mime });
    }
  };
  if (bundle.attachments) {
    placeAttachments("invoice", bundle.attachments.invoices, (r) => String(r.invoiceId));
    placeAttachments("expense", bundle.attachments.expenses, (r) => String(r.expenseId));
  }

  const strip = <T extends { data?: unknown }>(rows: T[]) => rows.map(({ data: _data, ...rest }) => rest);
  const data = {
    ...bundle,
    ...(bundle.attachments
      ? { attachments: { invoices: strip(bundle.attachments.invoices), expenses: strip(bundle.attachments.expenses) } }
      : {}),
  };
  add("data.json", JSON.stringify(data, null, 2));

  const { lineItemRows, invoiceRows } = bundle.invoices.reduce(
    (acc, { lineItems, ...invoice }) => {
      acc.invoiceRows.push(invoice);
      acc.lineItemRows.push(...lineItems);
      return acc;
    },
    { invoiceRows: [] as Record<string, unknown>[], lineItemRows: [] as Record<string, unknown>[] },
  );
  add("csv/invoices.csv", rowsToCsv(invoiceRows));
  add("csv/invoice_line_items.csv", rowsToCsv(lineItemRows));
  add("csv/contacts.csv", rowsToCsv(bundle.contacts as unknown as Record<string, unknown>[]));
  add("csv/expenses.csv", rowsToCsv(bundle.expenses as unknown as Record<string, unknown>[]));
  if (bundle.recurringTemplates) add("csv/recurring_templates.csv", rowsToCsv(bundle.recurringTemplates as unknown as Record<string, unknown>[]));

  const pdfNames = new Set<string>();
  const pdfFiles = pdfs.map((pdf) => {
    const path = uniqueName(`pdf/${safeFileName(pdf.filename, `${pdf.invoiceId}.pdf`)}`, pdfNames);
    add(path, pdf.content);
    return { invoiceId: pdf.invoiceId, path };
  });
  for (const [path, content] of attachmentEntries) add(path, content);

  const manifest = {
    format: "billanta-backup",
    version: 1,
    exportedAt: bundle.exportedAt,
    tenant: { id: bundle.tenant.id, companyName: bundle.tenant.companyName },
    counts: {
      invoices: bundle.invoices.length,
      contacts: bundle.contacts.length,
      expenses: bundle.expenses.length,
      pdfs: pdfFiles.length,
      attachments: attachmentFiles.length,
    },
    pdfs: pdfFiles,
    pdfsSkipped: skipped,
    attachments: attachmentFiles,
  };
  add("manifest.json", JSON.stringify(manifest, null, 2));
  add("README.txt", README);
  return entries;
}
