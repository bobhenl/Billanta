import PDFDocument from "pdfkit";
import { DOCUMENT_LANGUAGES } from "@faktur/cz-compliance";
import { describe, expect, it, vi } from "vitest";
import * as schema from "../../drizzle/schema";
import { computeVatBreakdown } from "./invoice-total.util";
import { EXTRA_DRAFT_STAMP, EXTRA_PDF_LABELS, type ExtraDocLanguage } from "./invoice-pdf-labels";
import { InvoicePdfService, PDF_FONT_FILES } from "./invoice-pdf.service";
import { docNumber } from "../common/doc-format";

type InvoiceRow = typeof schema.invoices.$inferSelect;
type ContactRow = typeof schema.contacts.$inferSelect;
type TenantRow = typeof schema.tenants.$inferSelect;
type LineItemRow = typeof schema.invoiceLineItems.$inferSelect;

/** Fictitious parties; only the language changes between the runs. */
const invoice = (language: string, over: Partial<InvoiceRow> = {}) =>
  ({
    id: "inv-1",
    tenantId: "tenant-1",
    contactId: "contact-1",
    invoiceNumber: "2026-0001",
    variableSymbol: "20260001",
    issueDate: new Date("2026-10-05"),
    dueDate: new Date("2026-10-19"),
    taxableSupplyDate: new Date("2026-10-05"),
    currency: "EUR",
    status: "issued",
    source: "manual",
    publicToken: "22222222-2222-2222-2222-222222222222",
    documentType: "invoice",
    paymentMethod: "bank_transfer",
    reminderCount: 0,
    language,
    reverseCharge: false,
    createdAt: new Date("2026-10-01"),
    updatedAt: new Date("2026-10-05"),
    ...over,
  }) as InvoiceRow;
const tenant = {
  id: "tenant-1",
  companyName: "Vzorová firma",
  legalName: "Vzorová firma s.r.o.",
  ico: "12345678",
  dic: "CZ12345678",
  dicVatPayer: true,
  vatStatus: "payer",
  country: "CZ",
  addressStreet: "Hlavní 1",
  addressCity: "Praha",
  addressPostalCode: "11000",
  addressCountry: "CZ",
  bankAccountIban: "CZ6508000000192000145399",
  defaultLocale: "cs",
} as TenantRow;
const contact = {
  id: "contact-1",
  tenantId: "tenant-1",
  legalName: "Beispiel Kunde AG",
  dic: "DE811907980",
  addressStreet: "Testweg 2",
  addressCity: "Leipzig",
  addressPostalCode: "04109",
  addressCountry: "DE",
} as ContactRow;
const lineItems = [
  { id: "li-1", tenantId: "tenant-1", invoiceId: "inv-1", description: "Beratung", quantity: "3", unitPrice: "1500", vatRate: "21", sortOrder: 0 },
] as LineItemRow[];

/** Every string the renderer drew, so the test reads the PDF's text without parsing it. */
async function printed(language: string, over: Partial<InvoiceRow> = {}) {
  const text = vi.spyOn(PDFDocument.prototype, "text");
  try {
    const pdf = await new InvoicePdfService().generate(invoice(language, over), contact, tenant, lineItems, computeVatBreakdown(lineItems));
    expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    return text.mock.calls.map((c) => String(c[0]));
  } finally {
    text.mockRestore();
  }
}

/** Written out on purpose rather than read from the labels, so a swapped set fails here. */
const EXPECTED: Record<ExtraDocLanguage, { title: string; due: string; supply: string; date: string }> = {
  de: { title: "Rechnung", due: "Fällig am", supply: "Leistungsdatum", date: "19.10.2026" },
  pl: { title: "Faktura VAT", due: "Termin płatności", supply: "Data sprzedaży", date: "19.10.2026" },
  fr: { title: "Facture", due: "Date d'échéance", supply: "Date de livraison / prestation", date: "19/10/2026" },
  es: { title: "Factura", due: "Fecha de vencimiento", supply: "Fecha de la operación", date: "19/10/2026" },
  it: { title: "Fattura", due: "Data di scadenza", supply: "Data dell'operazione", date: "19/10/2026" },
  nl: { title: "Factuur", due: "Vervaldatum", supply: "Leveringsdatum", date: "19-10-2026" },
  pt: { title: "Fatura", due: "Data de vencimento", supply: "Data do fornecimento", date: "19/10/2026" },
  hu: { title: "Számla", due: "Fizetési határidő", supply: "Teljesítés dátuma", date: "2026. 10. 19." },
  ro: { title: "Factură", due: "Data scadenței", supply: "Data livrării", date: "19.10.2026" },
  uk: { title: "Рахунок-фактура", due: "Сплатити до", supply: "Дата постачання", date: "19.10.2026" },
  bg: { title: "Фактура", due: "Срок за плащане", supply: "Дата на данъчното събитие", date: "19.10.2026" },
  sl: { title: "Račun", due: "Rok plačila", supply: "Datum opravljene dobave/storitve", date: "19. 10. 2026" },
  hr: { title: "Račun", due: "Datum dospijeća", supply: "Datum isporuke", date: "19. 10. 2026." },
};

// The first render loads and subsets the fonts, which takes seconds on a cold disk.
describe("invoice PDF in the extra document languages", { timeout: 30_000 }, () => {
  for (const lang of Object.keys(EXPECTED) as ExtraDocLanguage[]) {
    it(`prints a ${lang} invoice with ${lang} labels and dates`, async () => {
      const out = await printed(lang);
      const has = (s: string) => out.some((line) => line.includes(s));
      const want = EXPECTED[lang];
      expect(has(want.title), want.title).toBe(true);
      expect(has(want.due), want.due).toBe(true);
      expect(has(want.supply), want.supply).toBe(true);
      expect(has(want.date), want.date).toBe(true);
      // Nothing of the Czech set leaks in.
      expect(has("Datum splatnosti")).toBe(false);
      expect(has("Dodavatel")).toBe(false);
    });
  }

  it("prints an unknown language in Czech, as before", async () => {
    const out = await printed("xx");
    expect(out.some((s) => s.includes("Datum splatnosti"))).toBe(true);
  });

  it("names the correcting document as the law there does", async () => {
    const credit = { documentType: "credit_note" as const };
    expect((await printed("de", credit)).some((s) => s.includes("Rechnungskorrektur"))).toBe(true);
    expect((await printed("pl", credit)).some((s) => s.includes("Faktura korygująca"))).toBe(true);
    expect((await printed("fr", credit)).some((s) => s.includes("Avoir"))).toBe(true);
  });

  it("stamps a draft preview in the document's language", async () => {
    const out = await printed("de", { status: "draft", invoiceNumber: null, issuedAt: null });
    expect(out.some((s) => s.includes(EXTRA_DRAFT_STAMP.de.stamp))).toBe(true);
  });
});

describe("the embedded font", () => {
  /** pdfkit's own fontkit, the one that subsets DejaVu into the PDF. */
  const fontkit = (() => {
    const { createRequire } = require("node:module") as typeof import("node:module");
    return createRequire(require.resolve("pdfkit"))("fontkit") as { openSync(path: string): { hasGlyphForCodePoint(cp: number): boolean } };
  })();
  const strings = (value: unknown): string[] =>
    typeof value === "string" ? [value] : value && typeof value === "object" ? Object.values(value).flatMap(strings) : [];

  it("has a glyph for every character of every document language", () => {
    expect(PDF_FONT_FILES).not.toBeNull();
    const text = [...strings(EXTRA_PDF_LABELS), ...strings(EXTRA_DRAFT_STAMP)].join("");
    // Thousands separators: a no-break space (pl, hu, uk, bg, pt) and the narrow one French uses.
    const numbers = DOCUMENT_LANGUAGES.map((lang) => docNumber({ language: lang }, 1234567.5, { minimumFractionDigits: 2 })).join("");
    const chars = [...new Set([...text, ...numbers, "\u00a0", "\u202f"])];
    for (const file of [PDF_FONT_FILES!.regular, PDF_FONT_FILES!.bold]) {
      const font = fontkit.openSync(file);
      const missing = chars.filter((c) => !font.hasGlyphForCodePoint(c.codePointAt(0)!));
      expect(missing, file).toEqual([]);
    }
  });
});
