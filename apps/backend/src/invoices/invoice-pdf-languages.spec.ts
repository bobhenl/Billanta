import PDFDocument from "pdfkit";
import { DOCUMENT_LANGUAGES, spellOutSaraAm } from "@faktur/cz-compliance";
import { describe, expect, it, vi } from "vitest";
import * as schema from "../../drizzle/schema";
import { computeVatBreakdown, documentTaxRounding } from "./invoice-total.util";
import { EXTRA_DRAFT_STAMP, EXTRA_PDF_LABELS, type ExtraDocLanguage } from "./invoice-pdf-labels";
import { InvoicePdfService, PDF_FONT_FILES, PDF_SCRIPT_FONT_FILES, pdfFontFile, pdfFontScript, pdfFontsFor } from "./invoice-pdf.service";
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
  ja: { title: "請求書", due: "お支払期限", supply: "取引年月日", date: "2026/10/19" },
  // Buddhist era, as Thai invoices print it. SARA AM is drawn spelled out, see the test.
  th: { title: "ใบกำกับภาษี", due: "วันครบกำหนดชำระ", supply: "วันที่ส่งมอบ", date: "19/10/2569" },
};

// The first render loads and subsets the fonts, which takes seconds on a cold disk.
describe("invoice PDF in the extra document languages", { timeout: 30_000 }, () => {
  for (const lang of Object.keys(EXPECTED) as ExtraDocLanguage[]) {
    it(`prints a ${lang} invoice with ${lang} labels and dates`, async () => {
      const out = await printed(lang);
      const has = (s: string) => out.some((line) => line.includes(spellOutSaraAm(s)));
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

/** pdfkit's own fontkit, the one that subsets DejaVu into the PDF. */
const fontkit = (() => {
  const { createRequire } = require("node:module") as typeof import("node:module");
  return createRequire(require.resolve("pdfkit"))("fontkit") as { openSync(path: string): { hasGlyphForCodePoint(cp: number): boolean } };
})();
const strings = (value: unknown): string[] =>
  typeof value === "string" ? [value] : value && typeof value === "object" ? Object.values(value).flatMap(strings) : [];

describe("the embedded font", () => {

  it("has a glyph for every character of every document language", () => {
    expect(PDF_FONT_FILES).not.toBeNull();
    // Japanese and Thai print in their own fonts; checked below.
    const latin = (Object.keys(EXTRA_PDF_LABELS) as ExtraDocLanguage[]).filter((l) => !PDF_SCRIPT_FONT_FILES[l]);
    const text = latin.flatMap((l) => [...strings(EXTRA_PDF_LABELS[l]), ...strings(EXTRA_DRAFT_STAMP[l])]).join("");
    // Thousands separators: a no-break space (pl, hu, uk, bg, pt) and the narrow one French uses.
    const numbers = DOCUMENT_LANGUAGES.map((lang) => docNumber({ language: lang }, 1234567.5, { minimumFractionDigits: 2 })).join("");
    const chars = [...new Set([...text, ...numbers, "\u00a0", "\u202f"])];
    for (const file of [PDF_FONT_FILES!.regular, PDF_FONT_FILES!.bold]) {
      const font = fontkit.openSync(file);
      const missing = chars.filter((c) => !font.hasGlyphForCodePoint(c.codePointAt(0)!));
      expect(missing, file).toEqual([]);
    }
  });

  it.each(["ja", "th"] as const)("covers every %s label with the script font or the DejaVu fallback", (lang) => {
    const files = PDF_SCRIPT_FONT_FILES[lang];
    expect(files, lang).toBeDefined();
    const chars = [...new Set([...strings(EXTRA_PDF_LABELS[lang]), ...strings(EXTRA_DRAFT_STAMP[lang])].join(""))];
    for (const weight of ["regular", "bold"] as const) {
      const script = fontkit.openSync(files![weight]);
      const dejavu = fontkit.openSync(PDF_FONT_FILES![weight]);
      const missing = chars.filter((c) => !script.hasGlyphForCodePoint(c.codePointAt(0)!) && !dejavu.hasGlyphForCodePoint(c.codePointAt(0)!));
      expect(missing, `${lang} ${weight}`).toEqual([]);
    }
    // The script font itself carries the script, not the fallback.
    const own = fontkit.openSync(files!.regular);
    expect(own.hasGlyphForCodePoint((lang === "ja" ? "請" : "ก").codePointAt(0)!)).toBe(true);
  });
});

describe("the script fonts", () => {
  it("picks the script font for ja and th, with DejaVu behind it", () => {
    expect(pdfFontScript("ja")).toBe("ja");
    expect(pdfFontScript("cs", "th")).toBe("th");
    expect(pdfFontScript("de", "en")).toBeNull();
    const ja = pdfFontsFor("ja");
    expect(ja?.regular).toMatch(/NotoSansJP-Regular\.otf$/);
    expect(ja?.fallback?.regular).toBe(PDF_FONT_FILES!.regular);
    expect(pdfFontsFor("cs", "th")?.bold).toMatch(/Sarabun-Bold\.ttf$/);
    expect(pdfFontsFor("de")?.regular).toBe(PDF_FONT_FILES!.regular);
  });

  it("serves the script font files and nothing else", () => {
    expect(pdfFontFile("bold", "ja")).toMatchObject({ type: "font/otf" });
    expect(pdfFontFile("regular", "th")).toMatchObject({ type: "font/ttf" });
    expect(pdfFontFile("regular", "constructor")).toBeNull();
    expect(pdfFontFile("italic", "ja")).toBeNull();
    expect(pdfFontFile("regular")?.path).toBe(PDF_FONT_FILES!.regular);
  });

  it("serves the font families of the invoice look and keeps them behind the script fonts", () => {
    expect(pdfFontFile("regular", null, "serif")?.path).toMatch(/DejaVuSerif\.ttf$/);
    expect(pdfFontFile("bold", null, "mono")?.path).toMatch(/DejaVuSansMono-Bold\.ttf$/);
    expect(pdfFontFile("regular", null, "sans")?.path).toBe(PDF_FONT_FILES!.regular);
    expect(pdfFontFile("regular", null, "comic")).toBeNull();
    expect(pdfFontsFor("cs", null, "mono")?.regular).toMatch(/DejaVuSansMono\.ttf$/);
    expect(pdfFontsFor("ja", null, "serif")?.fallback?.bold).toMatch(/DejaVuSerif-Bold\.ttf$/);
  });

  it.each(["serif", "mono"] as const)("has a %s glyph for every character of every Latin, Cyrillic and Greek document language", (family) => {
    const latin = (Object.keys(EXTRA_PDF_LABELS) as ExtraDocLanguage[]).filter((l) => !PDF_SCRIPT_FONT_FILES[l]);
    const text = latin.flatMap((l) => [...strings(EXTRA_PDF_LABELS[l]), ...strings(EXTRA_DRAFT_STAMP[l])]).join("");
    const numbers = DOCUMENT_LANGUAGES.map((lang) => docNumber({ language: lang }, 1234567.5, { minimumFractionDigits: 2 })).join("");
    const chars = [...new Set([...text, ...numbers, ..."ěščřžýáíéůúťďňľĺŕôäĚŠČŘŽÝÁÍÉŮÚŤĎŇĽĹŔÔÄ€", "\u00a0", "\u202f"])];
    for (const weight of ["regular", "bold"] as const) {
      const file = pdfFontFile(weight, null, family)!.path;
      const font = fontkit.openSync(file);
      expect(chars.filter((c) => !font.hasGlyphForCodePoint(c.codePointAt(0)!)), file).toEqual([]);
    }
  });
});

/** Each drawn string with its y before and after, so row heights can be checked. */
async function drawn(language: string, seller: Partial<TenantRow>, buyer: Partial<ContactRow>, items: LineItemRow[], currency: string) {
  const calls: Array<{ s: string; y: number; after: number }> = [];
  const original = PDFDocument.prototype.text;
  const spy = vi.spyOn(PDFDocument.prototype, "text").mockImplementation(function (this: PDFKit.PDFDocument, ...args: unknown[]) {
    const y = typeof args[2] === "number" ? args[2] : this.y;
    const out = (original as (...a: unknown[]) => PDFKit.PDFDocument).apply(this, args);
    calls.push({ s: String(args[0]), y, after: this.y });
    return out;
  });
  try {
    const t = { ...tenant, ...seller } as TenantRow;
    const c = { ...contact, ...buyer } as ContactRow;
    const breakdown = computeVatBreakdown(items, { taxRounding: documentTaxRounding(t.country, currency) });
    await new InvoicePdfService().generate(invoice(language, { currency }), c, t, items, breakdown);
    return calls;
  } finally {
    spy.mockRestore();
  }
}

describe("Japanese and Thai invoices", { timeout: 30_000 }, () => {
  const item = (description: string, unitPrice: string, vatRate: string, sortOrder: number) =>
    ({ id: `li-${sortOrder}`, tenantId: "tenant-1", invoiceId: "inv-1", description, quantity: "1", unitPrice, vatRate, sortOrder }) as LineItemRow;
  const jpSeller = { country: "JP", addressCountry: "JP", dic: "T7000012050002", ico: null, taxIds: {} } as unknown as Partial<TenantRow>;
  const jpBuyer = { legalName: "見本食品合同会社", dic: null, addressCountry: "JP", taxIds: {} } as unknown as Partial<ContactRow>;

  it("marks the reduced rate, explains the mark and truncates the tax of each rate", async () => {
    const items = [item("お茶", "1237", "8", 0), item("設計", "837", "10", 1), item("保守", "838", "10", 2)];
    const out = (await drawn("ja", jpSeller, jpBuyer, items, "JPY")).map((c) => c.s);
    expect(out).toContain("8%※");
    expect(out).toContain("10%");
    expect(out.some((s) => s.includes("※は軽減税率"))).toBe(true);
    expect(out.some((s) => s.includes("登録番号") && s.includes("T7000012050002"))).toBe(true);
    // 1,675 × 10 % = 167.5 and 1,237 × 8 % = 98.96, each rounded down once.
    expect(out.some((s) => /\b167 JPY/.test(s))).toBe(true);
    expect(out.some((s) => /\b98 JPY/.test(s))).toBe(true);
  });

  it("prints no reduced-rate mark for a seller outside Japan", async () => {
    const out = (await drawn("ja", {}, {}, [item("お茶", "1237", "8", 0)], "EUR")).map((c) => c.s);
    expect(out.some((s) => s.includes("※"))).toBe(false);
  });

  const thSeller = { country: "TH", addressCountry: "TH", dic: "0105555123450", ico: null, taxIds: { branch: "00000" } } as unknown as Partial<TenantRow>;
  const thBuyer = { legalName: "ห้างหุ้นส่วนจำกัด ทดสอบ", dic: "3101234567893", addressCountry: "TH", taxIds: { branch: "00003" } } as unknown as Partial<ContactRow>;
  const longThai = "ค่าบริการที่ปรึกษาด้านระบบบัญชีและการออกใบกำกับภาษีอิเล็กทรอนิกส์สำหรับสำนักงานใหญ่และสาขาทั้งหมด";

  it("prints the head office of the seller and the branch of the buyer", async () => {
    const out = (await drawn("th", thSeller, thBuyer, [item("ค่าบริการ", "1000", "7", 0)], "THB")).map((c) => c.s);
    expect(out).toContain("สํานักงานใหญ่");
    expect(out).toContain("สาขาที่ 00003");
  });

  it("spells out SARA AM so the text copies out of the PDF", async () => {
    const out = (await drawn("th", thSeller, thBuyer, [item(longThai, "1000", "7", 0)], "THB")).map((c) => c.s);
    expect(out.join("")).not.toContain("ำ");
    expect(out.some((s) => s.includes("ํา"))).toBe(true);
  });

  it("sizes every wrapped Thai row to the lines it draws", async () => {
    // The text rotated word by word moves every line break, so some line ends
    // right at the column edge, where measuring a line without its "\n" made
    // pdfkit split it again. Intl.Segmenter is newer than the backend's TS lib.
    type Segmenter = { segment(text: string): Iterable<{ segment: string }> };
    const Seg = (Intl as unknown as { Segmenter: new (lang: string, o: object) => Segmenter }).Segmenter;
    const words = [...new Seg("th", { granularity: "word" }).segment(longThai)].map((w) => w.segment);
    const rotations = words.map((_, i) => words.slice(i).join("") + words.slice(0, i).join(""));
    // A long text breaks only between words, so it needs more lines than a
    // fill-every-line break would give, and the row must be measured that way.
    const descriptions = [rotations.slice(0, 3).join(" "), ...rotations];
    const items = descriptions.map((d, i) => item(d, "1000", "7", i));
    const calls = await drawn("th", thSeller, thBuyer, items, "THB");
    const bare = (s: string) => s.replace(/\s/g, "");
    const rows = descriptions.map((d) => calls.find((c) => bare(c.s) === bare(spellOutSaraAm(d)))!);
    expect(rows.every((r) => r?.s.includes("\n"))).toBe(true);
    rows.forEach((row, i) => {
      const lineHeight = (row.after - row.y) / row.s.split("\n").length;
      // pdfkit drew exactly the pre-wrapped lines, without splitting one again …
      expect(lineHeight, row.s).toBeGreaterThan(9);
      expect(lineHeight, row.s).toBeLessThan(14);
      // … and the next row starts below them (unless it went to a new page).
      const next = rows[i + 1];
      if (next && next.y > row.y) expect(next.y).toBeGreaterThanOrEqual(row.after);
    });
  });
});

describe("amounts in a currency without cents", { timeout: 30_000 }, () => {
  const items = (unitPrice: string) =>
    [{ id: "li-1", tenantId: "tenant-1", invoiceId: "inv-1", description: "Beratung", quantity: "3", unitPrice, vatRate: "21", sortOrder: 0 }] as LineItemRow[];

  async function render(currency: string, unitPrice: string) {
    const text = vi.spyOn(PDFDocument.prototype, "text");
    try {
      const doc = invoice("en", { currency, exchangeRate: "0.1500" });
      const rows = items(unitPrice);
      await new InvoicePdfService().generate(doc, contact, tenant, rows, computeVatBreakdown(rows));
      return text.mock.calls.map((c) => String(c[0]));
    } finally {
      text.mockRestore();
    }
  }

  it("prints whole yen for a Czech company invoicing in JPY, and the CZK lines with cents", async () => {
    const out = await render("JPY", "1500");
    // 3 x 1500 = 4500, VAT 945, total 5445.
    expect(out).toEqual(expect.arrayContaining(["4,500 JPY", "5,445 JPY"]));
    expect(out.some((s) => s.includes("5,445.00 JPY") || s.includes("4,500.00 JPY"))).toBe(false);
    // 5445 JPY x 0.15 = 816.75 CZK keeps its two decimals.
    expect(out.some((s) => s.includes("816.75 CZK"))).toBe(true);
  });

  it("keeps the cents of a yen amount that has them, so the lines still add up", async () => {
    const out = await render("JPY", "259.14");
    // 3 x 259.14 = 777.42
    expect(out).toContain("777.42 JPY");
  });

  it("prints three decimals for BHD", async () => {
    const out = await render("BHD", "10");
    expect(out).toContain("30.000 BHD");
  });
});
