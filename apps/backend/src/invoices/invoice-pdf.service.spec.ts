import { inflateSync } from "node:zlib";
import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import { contrastOnWhite, generateDataKey, open, openInvoicePdfModel, renderInvoicePdf, seal } from "@faktur/cz-compliance";
import { describe, expect, it, vi } from "vitest";
import * as schema from "../../drizzle/schema";
import { computeVatBreakdown } from "./invoice-total.util";
import { bilingualLabels, InvoicePdfService, packLabels, mentionsReverseCharge, displayPostalCode } from "./invoice-pdf.service";

type InvoiceRow = typeof schema.invoices.$inferSelect;
type ContactRow = typeof schema.contacts.$inferSelect;
type TenantRow = typeof schema.tenants.$inferSelect;
type LineItemRow = typeof schema.invoiceLineItems.$inferSelect;

function makeInvoice(overrides: Partial<InvoiceRow> = {}): InvoiceRow {
  return {
    id: "inv-1",
    tenantId: "tenant-1",
    contactId: "contact-1",
    invoiceNumber: "2026-0001",
    variableSymbol: "20260001",
    issueDate: new Date("2026-09-09"),
    dueDate: new Date("2026-09-23"),
    currency: "CZK",
    status: "issued",
    source: "manual",
    aiConfidenceScore: null,
    issuedByUserId: "user-1",
    issuedAt: new Date("2026-09-09"),
    aiDraftReviewedAt: null,
    needsAttention: false,
    rawAiPayload: null,
    publicToken: "22222222-2222-2222-2222-222222222222",
    sentAt: null,
    lastReminderSentAt: null,
    reminderCount: 0,
    documentType: "invoice",
    relatedInvoiceId: null,
    taxableSupplyDate: null,
    paymentMethod: "bank_transfer",
    constantSymbol: null,
    specificSymbol: null,
    orderNumber: null,
    noteAbove: null,
    noteBelow: null,
    internalNote: null,
    language: "cs",
    reverseCharge: false,
    paidAt: null,
    cancelledAt: null,
    createdAt: new Date("2026-09-01"),
    updatedAt: new Date("2026-09-09"),
    ...overrides,
  } as InvoiceRow;
}

function makeTenant(overrides: Partial<TenantRow> = {}): TenantRow {
  return {
    id: "tenant-1",
    companyName: "Moje Firma",
    legalName: "Moje Firma s.r.o.",
    ico: "12345678",
    dic: "CZ12345678",
    dicVatPayer: true,
    addressStreet: "Hlavní 1",
    addressCity: "Praha",
    addressPostalCode: "11000",
    addressCountry: "CZ",
    bankAccountNumber: "123456",
    bankAccountBankCode: "0300",
    bankAccountIban: "CZ6508000000192000145399",
    defaultLocale: "cs",
    subscriptionPlanId: null,
    subscriptionStatus: "active",
    stripeCustomerId: null,
    gopayPayerId: null,
    createdAt: new Date("2026-01-01"),
    updatedAt: new Date("2026-01-01"),
    ...overrides,
  } as TenantRow;
}

function makeContact(overrides: Partial<ContactRow> = {}): ContactRow {
  return {
    id: "contact-1",
    tenantId: "tenant-1",
    ico: "87654321",
    dic: null,
    legalName: "ACME s.r.o.",
    email: "client@example.com",
    addressStreet: "Vedlejší 2",
    addressCity: "Brno",
    addressPostalCode: "60200",
    addressCountry: "CZ",
    aresVerifiedAt: null,
    isVatPayer: null,
    createdAt: new Date("2026-01-01"),
    updatedAt: new Date("2026-01-01"),
    ...overrides,
  } as ContactRow;
}

function makeLineItems(): LineItemRow[] {
  return [
    {
      id: "li-1",
      tenantId: "tenant-1",
      invoiceId: "inv-1",
      description: "Konzultace",
      quantity: "3",
      unitPrice: "500",
      vatRate: "21",
      sortOrder: 0,
      createdAt: new Date("2026-09-01"),
    },
  ] as LineItemRow[];
}

describe("InvoicePdfService.generate", () => {
  const service = new InvoicePdfService();

  it("refuses a document with sealed amounts instead of printing the zero placeholders", async () => {
    const invoice = makeInvoice({ encAmounts: `enc:v1:AAAAAAAAAAAAAAAA:${"Q".repeat(24)}` });
    const lineItems = makeLineItems();
    await expect(service.generate(invoice, makeContact(), makeTenant(), lineItems, computeVatBreakdown(lineItems))).rejects.toMatchObject({
      status: 409,
      message: "confidential_content",
    });
  });

  it("produces a non-empty, valid PDF buffer", async () => {
    const invoice = makeInvoice();
    const tenant = makeTenant();
    const contact = makeContact();
    const lineItems = makeLineItems();
    const totals = computeVatBreakdown(lineItems);

    const pdf = await service.generate(invoice, contact, tenant, lineItems, totals);

    expect(pdf).toBeInstanceOf(Buffer);
    expect(pdf.length).toBeGreaterThan(0);
    // pdfkit output is a real PDF file — every valid PDF starts with the
    // "%PDF-" magic bytes/header per the PDF spec.
    expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    // ...and ends with the standard PDF trailer marker.
    expect(pdf.subarray(-6).toString("latin1").trim()).toBe("%%EOF");
  });

  it("renders optional header fields and item codes", async () => {
    const invoice = makeInvoice({
      issuePlace: "Brno",
      issuedByName: "Jana Nováková",
      customFields: [{ label: "Číslo smlouvy", value: "SML-2026-07" }],
    });
    const lineItems = makeLineItems().map((li) => ({ ...li, code: "EAN-123" }));
    const pdf = await service.generate(invoice, makeContact(), makeTenant(), lineItems, computeVatBreakdown(lineItems));

    expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  });

  it("embeds QR Platba + Faktura with an IBAN on file, a standalone QR Faktura without one", async () => {
    const lineItems = makeLineItems();
    const qr = vi.spyOn(QRCode, "toBuffer");
    const totals = computeVatBreakdown(lineItems);

    const withIban = await service.generate(
      makeInvoice(),
      makeContact(),
      makeTenant({ bankAccountIban: "CZ6508000000192000145399" }),
      lineItems,
      totals,
    );
    const withoutIban = await service.generate(
      makeInvoice(),
      makeContact(),
      makeTenant({ bankAccountIban: null, bankAccountNumber: null }),
      lineItems,
      totals,
    );

    expect(withIban.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(withoutIban.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    const payloads = qr.mock.calls.map((c) => String(c[0]));
    expect(payloads[0]).toMatch(/^SPD\*1\.0\*ACC:CZ6508000000192000145399\*.*\*X-INV:SID%2A1\.0%2AID:/);
    expect(payloads[1]).toMatch(/^SID\*1\.0\*ID:/);
    qr.mockRestore();
  });

  it("embeds the company logo, and skips a broken one without failing", async () => {
    const lineItems = makeLineItems();
    const totals = computeVatBreakdown(lineItems);
    // 1×1 PNG
    const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    const withLogo = await service.generate(makeInvoice(), makeContact(), makeTenant({ logoData: png, logoMime: "image/png" }), lineItems, totals);
    const without = await service.generate(makeInvoice(), makeContact(), makeTenant({ logoData: null }), lineItems, totals);
    expect(withLogo.length).toBeGreaterThan(without.length);
    const broken = await service.generate(makeInvoice(), makeContact(), makeTenant({ logoData: "bm90IGFuIGltYWdl" }), lineItems, totals);
    expect(broken.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  });

  it("renders an unissued draft as a stamped preview without a payment QR code", async () => {
    const lineItems = makeLineItems();
    const totals = computeVatBreakdown(lineItems);
    const qr = vi.spyOn(QRCode, "toBuffer");
    const text = vi.spyOn(PDFDocument.prototype, "text");

    const pdf = await service.generate(makeInvoice({ invoiceNumber: null, status: "draft" }), makeContact(), makeTenant({ bankAccountIban: "CZ6508000000192000145399" }), lineItems, totals);

    expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(qr).not.toHaveBeenCalled();
    const written = text.mock.calls.map((c) => String(c[0]));
    expect(written).toContain("NÁHLED – nevystaveno");
    expect(written.some((w) => w.includes("(koncept)"))).toBe(true);
    qr.mockRestore();
    text.mockRestore();
  });
});

describe("packLabels", () => {
  const en = { vat: "VAT", vatRecap: "VAT summary", vatInHome: "VAT in {currency}", total: "Total" };
  it("names the pack's own tax in English", () => {
    const out = packLabels(en as never, "AU", "en") as unknown as typeof en;
    expect(out).toEqual({ vat: "GST", vatRecap: "GST summary", vatInHome: "GST in {currency}", total: "Total" });
  });
  it("keeps VAT for GB, CZ and other languages", () => {
    expect(packLabels(en as never, "GB", "en")).toBe(en);
    expect(packLabels(en as never, "CZ", "en")).toBe(en);
    expect(packLabels(en as never, "AU", "cs")).toBe(en);
  });
});

describe("bilingualLabels", () => {
  it("joins differing labels, keeps identical ones single, and recurses into nested groups", () => {
    const cs = { issueDate: "Datum vystavení", vat: "DPH", methods: { cash: "Hotově" } };
    const en = { issueDate: "Issue date", vat: "DPH", methods: { cash: "Cash" } };
    const out = bilingualLabels(cs as never, en as never) as unknown as typeof cs;
    expect(out).toEqual({ issueDate: "Datum vystavení / Issue date", vat: "DPH", methods: { cash: "Hotově / Cash" } });
  });

  it("renders a bilingual PDF when the tenant has a second language set", async () => {
    const lineItems = makeLineItems();
    const pdf = await new InvoicePdfService().generate(
      makeInvoice(),
      makeContact(),
      makeTenant({ invoiceFormPrefs: { pdfSecondLanguage: "en" } } as Partial<TenantRow>),
      lineItems,
      computeVatBreakdown(lineItems),
    );
    expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    if (process.env.PDF_SAMPLE_OUT) require("node:fs").writeFileSync(process.env.PDF_SAMPLE_OUT, pdf);
  });
});

describe("InvoicePdfService invoice look", () => {
  const lineItems = makeLineItems();
  const model = (invoiceFormPrefs: Record<string, unknown>) =>
    new InvoicePdfService().buildModel(makeInvoice(), makeContact(), makeTenant({ invoiceFormPrefs } as Partial<TenantRow>), lineItems, computeVatBreakdown(lineItems));

  it("carries no style for the default look, so those models stay as they were", async () => {
    expect(await model({})).not.toHaveProperty("style");
    expect(await model({ pdfTemplate: "classic", pdfFont: "sans" })).not.toHaveProperty("style");
    expect(await model({ pdfTemplate: "retro", pdfFont: "comic" })).not.toHaveProperty("style");
  });

  it("carries the saved template and font, and a readable custom accent", async () => {
    const m = await model({ pdfTemplate: "elegant", pdfFont: "serif", pdfAccent: "#ffff00" });
    expect(m.style).toEqual({ template: "elegant", font: "serif" });
    expect(m.accent).not.toBe("#ffff00");
    expect(contrastOnWhite(m.accent)).toBeGreaterThanOrEqual(3);
    expect((await model({ pdfAccent: "#0d9488" })).accent).toBe("#0d9488");
  });

  it("embeds the saved font family", async () => {
    const pdf = async (pdfFont: string) =>
      (
        await new InvoicePdfService().generate(makeInvoice(), makeContact(), makeTenant({ invoiceFormPrefs: { pdfTemplate: "modern", pdfFont } } as Partial<TenantRow>), lineItems, computeVatBreakdown(lineItems))
      ).toString("latin1");
    expect(await pdf("serif")).toMatch(/\/BaseFont \/[A-Z]{6}\+DejaVuSerif\b/);
    expect(await pdf("mono")).toMatch(/\/BaseFont \/[A-Z]{6}\+DejaVuSansMono\b/);
    expect(await pdf("sans")).not.toMatch(/DejaVuSerif|DejaVuSansMono/);
  });
});

describe("InvoicePdfService exchange rate line", () => {
  /** Every string the renderer wrote, for a EUR document with these rate fields. */
  async function printed(over: Partial<InvoiceRow>) {
    const text = vi.spyOn(PDFDocument.prototype, "text");
    const lineItems = makeLineItems();
    await new InvoicePdfService().generate(
      makeInvoice({ currency: "EUR", exchangeRate: "25.120000", taxableSupplyDate: new Date("2026-03-14T10:00:00Z"), ...over }),
      makeContact(),
      makeTenant(),
      lineItems,
      computeVatBreakdown(lineItems),
    );
    const out = text.mock.calls.map((c) => String(c[0]));
    text.mockRestore();
    return out;
  }

  it("names the ČNB list day for a daily rate", async () => {
    expect(await printed({ exchangeRateMode: "cnb_daily", exchangeRateDate: "2026-03-13" })).toContain("Kurz ČNB k 13.03.2026 25,12 CZK/EUR");
  });
  it("names the year for an annual rate", async () => {
    expect(await printed({ exchangeRateMode: "annual", exchangeRateDate: "2026-01-01", exchangeRate: "24.600000" })).toContain(
      "Jednotný kurz pro rok 2026 24,6 CZK/EUR",
    );
  });
  it("prints no conversion when hidden", async () => {
    const out = await printed({ exchangeRateMode: "none" });
    expect(out.some((s) => s.includes("CZK/EUR") || s.startsWith("Celkem v CZK"))).toBe(false);
  });
  it("writes the rate and amounts in the document's language", async () => {
    const out = await printed({ language: "en", exchangeRateMode: "cnb_daily", exchangeRateDate: "2026-03-13" });
    expect(out.some((s) => s.endsWith(" 25.12 CZK/EUR"))).toBe(true);
    expect(out.some((s) => s.includes("25,12"))).toBe(false);
    expect(out.some((s) => /\d\.\d{2} (EUR|CZK)$/.test(s))).toBe(true);
    expect(out.some((s) => /\d,\d{2} (EUR|CZK)$/.test(s))).toBe(false);
    expect(out.some((s) => /^23 Sept? 2026$/.test(s))).toBe(true);
  });
  it("keeps the old line for documents issued before the setting", async () => {
    expect(await printed({ exchangeRateMode: null, exchangeRateDate: null })).toContain("Kurz ČNB 25,12 CZK/EUR");
  });
});

describe("InvoicePdfService buyer contact person", () => {
  async function printed(invoice: InvoiceRow, contact: ContactRow = makeContact()) {
    const text = vi.spyOn(PDFDocument.prototype, "text");
    const lineItems = makeLineItems();
    await new InvoicePdfService().generate(invoice, contact, makeTenant(), lineItems, computeVatBreakdown(lineItems));
    const out = text.mock.calls.map((c) => String(c[0]));
    text.mockRestore();
    return out;
  }

  it("prints the document's contact person in the buyer block, in the document language", async () => {
    expect(await printed(makeInvoice({ buyerContactPerson: "Jana Nováková" }))).toContain("Kontaktní osoba: Jana Nováková");
    expect(await printed(makeInvoice({ buyerContactPerson: "Ján Kováč", language: "sk" }))).toContain("Kontaktná osoba: Ján Kováč");
    expect(await printed(makeInvoice({ buyerContactPerson: "John Smith", language: "en" }))).toContain("Contact person: John Smith");
  });

  it("uses the document's value, not the contact's current one, and prints nothing when empty", async () => {
    const contact = makeContact({ contactPerson: "Někdo Jiný" });
    const out = await printed(makeInvoice({ buyerContactPerson: "Jana Nováková" }), contact);
    expect(out).toContain("Kontaktní osoba: Jana Nováková");
    expect(out.some((s) => s.includes("Někdo Jiný"))).toBe(false);
    expect((await printed(makeInvoice({ buyerContactPerson: null }), contact)).some((s) => s.startsWith("Kontaktní osoba"))).toBe(false);
  });
});

describe("mentionsReverseCharge", () => {
  it("spots the reverse-charge wording an imported note already carries", () => {
    expect(mentionsReverseCharge("584611057\r\nDaň odvede zákazník v režimu přenesené daňové povinnosti.")).toBe(true);
    expect(mentionsReverseCharge("Prenesenie daňovej povinnosti")).toBe(true);
    expect(mentionsReverseCharge("Reverse charge")).toBe(true);
    expect(mentionsReverseCharge("Děkujeme za objednávku.")).toBe(false);
    expect(mentionsReverseCharge(null)).toBe(false);
  });
});

describe("InvoicePdfService.generateLetter", () => {
  it("renders a reminder letter with Czech diacritics and CRLF input", async () => {
    const pdf = await new InvoicePdfService().generateLetter({
      language: "cs",
      title: "Výzva k úhradě",
      body: "Odesílatel: Jan Novák\r\nAdresát: Firma s.r.o.\r\n\r\nDobrý den,\r\n\r\nvyzýváme vás k úhradě faktury č. 2026-0042."
    });
    expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(pdf.subarray(-6).toString("latin1").trim()).toBe("%%EOF");
  });
});

describe("InvoicePdfService VAT columns", () => {
  async function lines(dicVatPayer: boolean, vatRate: string) {
    const text = vi.spyOn(PDFDocument.prototype, "text");
    const items = makeLineItems().map((item) => ({ ...item, vatRate }));
    await new InvoicePdfService().generate(makeInvoice(), makeContact(), makeTenant({ dicVatPayer }), items, computeVatBreakdown(items));
    const out = text.mock.calls.map((c) => String(c[0]));
    text.mockRestore();
    return out;
  }

  it("leaves the VAT column and summary off a non-VAT payer's invoice", async () => {
    const payer = await lines(true, "21");
    expect(payer).toContain("REKAPITULACE DPH");
    expect(payer).toContain("21%");
    const nonPayer = await lines(false, "0");
    expect(nonPayer).not.toContain("REKAPITULACE DPH");
    expect(nonPayer).not.toContain("0%");
    expect(nonPayer).not.toContain("DPH");
    // VAT charged by mistake is still shown, not hidden.
    expect(await lines(false, "21")).toContain("REKAPITULACE DPH");
  });

  it("bills a non-payer's whole jobs without quantity and unit price, unless a tax document needs them", async () => {
    async function headers(tenant: Partial<TenantRow>, quantity: string, contact: ContactRow = makeContact()) {
      const text = vi.spyOn(PDFDocument.prototype, "text");
      const items = makeLineItems().map((item) => ({ ...item, quantity, vatRate: "0" }));
      await new InvoicePdfService().generate(makeInvoice(), contact, makeTenant(tenant), items, computeVatBreakdown(items));
      const out = text.mock.calls.map((c) => String(c[0]));
      text.mockRestore();
      return out;
    }
    const lump = await headers({ dicVatPayer: false, vatStatus: "non_payer" } as Partial<TenantRow>, "1");
    expect(lump).not.toContain("Množství");
    expect(lump).not.toContain("Cena/j.");
    expect(await headers({ dicVatPayer: false, vatStatus: "non_payer" } as Partial<TenantRow>, "3")).toContain("Množství");
    expect(await headers({ dicVatPayer: true }, "1")).toContain("Množství");
    // An identified person's service to an EU business is a tax document.
    const euBuyer = makeContact({ addressCountry: "DE", dic: "DE123456789", ico: null } as Partial<ContactRow>);
    expect(await headers({ dicVatPayer: false, vatStatus: "identified" } as Partial<TenantRow>, "1", euBuyer)).toContain("Množství");
  });
});

describe("InvoicePdfService paid documents and foreign buyers", () => {
  async function render(invoice: InvoiceRow, contact: ContactRow = makeContact()) {
    const text = vi.spyOn(PDFDocument.prototype, "text");
    const qr = vi.spyOn(QRCode, "toBuffer");
    const lineItems = makeLineItems();
    const totals = computeVatBreakdown(lineItems);
    await new InvoicePdfService().generate(invoice, contact, makeTenant({ bankAccountIban: "CZ6508000000192000145399" }), lineItems, totals);
    const out = { lines: text.mock.calls.map((c) => String(c[0])), qr: qr.mock.calls.map((c) => String(c[0])), total: totals.totalWithVat };
    text.mockRestore();
    qr.mockRestore();
    return out;
  }

  it("asks a paid invoice for nothing: no payment QR, and zero left to pay", async () => {
    const paid = await render(makeInvoice({ status: "paid" }));
    expect(paid.qr.some((p) => p.startsWith("SPD*"))).toBe(false);
    expect(paid.qr.some((p) => p.startsWith("SID*"))).toBe(true);
    expect(paid.lines).toContain("Celkem");
    expect(paid.lines).not.toContain("Celkem k úhradě");
    expect(paid.lines).toContain("Zbývá uhradit");
    expect(paid.lines.some((l) => /^0,00\s/.test(l))).toBe(true);
  });

  it("keeps the payment QR for the rest after a partial payment", async () => {
    const partial = await render(makeInvoice({ amountPaid: "100.00" }));
    expect(partial.qr.find((p) => p.startsWith("SPD*"))).toMatch(new RegExp(`AM:${(partial.total - 100).toFixed(2)}\*`));
    expect(partial.lines).toContain("Zbývá uhradit");
    const unpaid = await render(makeInvoice());
    expect(unpaid.lines).toContain("Celkem k úhradě");
    expect(unpaid.lines).not.toContain("Zbývá uhradit");
  });

  it("prints the QR code the company chose in Settings → Faktury", async () => {
    async function qrFor(pdfQr: string, invoice: InvoiceRow = makeInvoice()) {
      const qr = vi.spyOn(QRCode, "toBuffer");
      const lineItems = makeLineItems();
      const tenant = makeTenant({ bankAccountIban: "CZ6508000000192000145399", invoiceFormPrefs: { pdfQr } } as Partial<TenantRow>);
      await new InvoicePdfService().generate(invoice, makeContact(), tenant, lineItems, computeVatBreakdown(lineItems));
      const out = qr.mock.calls.map((c) => String(c[0]));
      qr.mockRestore();
      return out;
    }
    expect((await qrFor("auto"))[0]).toMatch(/^SPD\*/);
    const link = await qrFor("link");
    expect(link).toHaveLength(1);
    expect(link[0]).toMatch(/\/cs\/i\/.*22222222-2222-2222-2222-222222222222/);
    // No public token, no page to link to.
    expect(await qrFor("link", makeInvoice({ publicToken: null } as unknown as Partial<InvoiceRow>))).toEqual([]);
    expect(await qrFor("off")).toEqual([]);
    // Both: the payment first, the page second; a paid one keeps QR Faktura next to the link.
    const both = await qrFor("auto_link");
    expect(both).toHaveLength(2);
    expect(both[0]).toMatch(/^SPD\*/);
    expect(both[1]).toMatch(/\/cs\/i\/.*22222222-2222-2222-2222-222222222222/);
    const paidBoth = await qrFor("auto_link", makeInvoice({ status: "paid" }));
    expect(paidBoth[0]).toMatch(/^SID\*/);
    expect(paidBoth[1]).toMatch(/\/cs\/i\//);
    expect(await qrFor("auto_link", makeInvoice({ invoiceNumber: null, status: "draft" }))).toEqual([]);
    // Nothing left to pay: "payment only" prints no QR Faktura instead.
    expect((await qrFor("payment_only"))[0]).toMatch(/^SPD\*/);
    expect(await qrFor("payment_only", makeInvoice({ status: "paid" }))).toEqual([]);
    expect((await qrFor("auto", makeInvoice({ status: "paid" })))[0]).toMatch(/^SID\*/);
  });

  it("leaves the due date out of the payment QR unless the company asks, so the bank offers to pay now", async () => {
    async function spayd(invoiceFormPrefs: Record<string, unknown>) {
      const qr = vi.spyOn(QRCode, "toBuffer");
      const lineItems = makeLineItems();
      const tenant = makeTenant({ bankAccountIban: "CZ6508000000192000145399", invoiceFormPrefs } as Partial<TenantRow>);
      await new InvoicePdfService().generate(makeInvoice(), makeContact(), tenant, lineItems, computeVatBreakdown(lineItems));
      const out = qr.mock.calls.map((c) => String(c[0])).find((p) => p.startsWith("SPD*")) ?? "";
      qr.mockRestore();
      return out;
    }
    expect(await spayd({ pdfQrDueDate: true })).toMatch(/\*DT:\d{8}\*/);
    const now = await spayd({});
    expect(now).toMatch(/^SPD\*/);
    // Banks read the date from the QR Faktura inside the payment code too.
    expect(now).toContain("X-INV:");
    expect(now).not.toMatch(/DT:/);
    // A QR Faktura on its own is for bookkeeping and keeps the due date.
    const qr = vi.spyOn(QRCode, "toBuffer");
    const lineItems = makeLineItems();
    const tenant = makeTenant({ bankAccountIban: "CZ6508000000192000145399", invoiceFormPrefs: {} } as Partial<TenantRow>);
    await new InvoicePdfService().generate(makeInvoice({ status: "paid" }), makeContact(), tenant, lineItems, computeVatBreakdown(lineItems));
    const sid = qr.mock.calls.map((c) => String(c[0])).find((p) => p.startsWith("SID*")) ?? "";
    qr.mockRestore();
    expect(sid).toMatch(/\*DT:\d{8}\*/);
  });

  it("prints IBAN only when the payer is abroad or pays in another currency", async () => {
    const home = await render(makeInvoice(), makeContact({ addressCountry: "CZ" }));
    expect(home.lines).toContain("123456/0300");
    expect(home.lines).not.toContain("IBAN");
    expect((await render(makeInvoice(), makeContact({ addressCountry: "DE" }))).lines).toContain("IBAN");
    expect((await render(makeInvoice({ currency: "EUR", exchangeRate: "25.000000" }), makeContact({ addressCountry: "CZ" }))).lines).toContain("IBAN");
  });

  it("keeps the QR code's place on a draft preview without a payable code", async () => {
    const draft = await render(makeInvoice({ invoiceNumber: null, status: "draft" }));
    expect(draft.qr).toEqual([]);
    expect(draft.lines).toContain("QR platba se doplní po vystavení");
    expect((await render(makeInvoice())).lines).not.toContain("QR platba se doplní po vystavení");
    const paid = await render(makeInvoice({ invoiceNumber: null, status: "pending_review", amountPaid: "1000000" }));
    expect(paid.lines).toContain("QR Faktura se doplní po vystavení");
    expect(paid.lines).not.toContain("QR platba se doplní po vystavení");
  });

  it("prints a Czech non-payer's own DIČ only for a buyer abroad", async () => {
    async function supplierLines(tenant: Partial<TenantRow>, contact: ContactRow = makeContact()) {
      const text = vi.spyOn(PDFDocument.prototype, "text");
      const items = makeLineItems().map((item) => ({ ...item, vatRate: "0" }));
      await new InvoicePdfService().generate(makeInvoice(), contact, makeTenant(tenant), items, computeVatBreakdown(items));
      const out = text.mock.calls.map((c) => String(c[0]));
      text.mockRestore();
      return out;
    }
    const identified = { dicVatPayer: false, vatStatus: "identified", dic: "CZ0202284379" } as Partial<TenantRow>;
    expect(await supplierLines(identified)).not.toContain("DIČ: CZ0202284379");
    expect(await supplierLines({ dicVatPayer: true, dic: "CZ0202284379" })).toContain("DIČ: CZ0202284379");
    const euBuyer = makeContact({ addressCountry: "DE", dic: "DE123456789", ico: null } as Partial<ContactRow>);
    expect(await supplierLines(identified, euBuyer)).toContain("DIČ: CZ0202284379");
    expect(await supplierLines(identified, makeContact({ addressCountry: "US", dic: null, ico: null } as Partial<ContactRow>))).toContain("DIČ: CZ0202284379");
    const slovak = { dicVatPayer: false, vatStatus: "non_payer", dic: "2020123456", country: "SK" } as Partial<TenantRow>;
    expect(await supplierLines(slovak, makeContact({ addressCountry: "SK" } as Partial<ContactRow>))).toContain("DIČ: 2020123456");

    // DUZP only on a tax document: an identified person's EU reverse charge, not a domestic invoice.
    expect(await supplierLines(identified)).not.toContain("DUZP");
    expect(await supplierLines(identified, euBuyer)).toContain("DUZP");
    expect(await supplierLines({ dicVatPayer: true })).toContain("DUZP");

    // The register entry sits with the seller, above the items.
    const note = "Fyzická osoba zapsaná v živnostenském rejstříku.";
    const lines = await supplierLines({ ...identified, registryNote: note } as Partial<TenantRow>);
    expect(lines.indexOf(note)).toBeGreaterThan(-1);
    expect(lines.indexOf(note)).toBeLessThan(lines.indexOf("Popis"));
    expect(lines.filter((l) => l === note)).toHaveLength(1);
  });

  it("prints a Czech or Slovak PSČ with the space, whatever the register gave", async () => {
    expect((await render(makeInvoice(), makeContact({ addressPostalCode: "60200", addressCity: "Brno", addressCountry: "CZ" }))).lines).toContain("602 00 Brno");
    expect(displayPostalCode("81101", "SK")).toBe("811 01");
    expect(displayPostalCode("602 00", "CZ")).toBe("602 00");
    expect(displayPostalCode("10115", "DE")).toBe("10115");
    expect(displayPostalCode("SW1A 1AA", "GB")).toBe("SW1A 1AA");
  });

  it("prints the country of a buyer abroad, not of a domestic one", async () => {
    expect((await render(makeInvoice(), makeContact({ addressCountry: "US" }))).lines).toContain("Spojené státy");
    expect((await render(makeInvoice({ language: "en" }), makeContact({ addressCountry: "US" }))).lines).toContain("United States");
    expect((await render(makeInvoice(), makeContact({ addressCountry: "CZ" }))).lines.some((l) => l === "Česko")).toBe(false);
  });

  it("prints the seller's country next to a foreign buyer's, in the document language", async () => {
    const abroad = await render(makeInvoice({ language: "en" }), makeContact({ addressCountry: "DE" }));
    expect(abroad.lines).toContain("Germany");
    expect(abroad.lines).toContain("Czechia");
    expect((await render(makeInvoice({ language: "en" }), makeContact({ addressCountry: "CZ" }))).lines).not.toContain("Czechia");
  });

  it("asks a cancelled invoice for nothing: no payment QR and no \"Celkem k úhradě\"", async () => {
    const cancelled = await render(makeInvoice({ status: "cancelled" }));
    expect(cancelled.qr.some((p) => p.startsWith("SPD*"))).toBe(false);
    expect(cancelled.lines).not.toContain("Celkem k úhradě");
    expect(cancelled.lines).toContain("Celkem");
  });
});

describe("InvoicePdfService credit note", () => {
  it("labels the negative total \"Celkem\", not as something to pay", async () => {
    const text = vi.spyOn(PDFDocument.prototype, "text");
    const lineItems = makeLineItems().map((li) => ({ ...li, quantity: `-${li.quantity}` }));
    const totals = computeVatBreakdown(lineItems);
    expect(totals.totalWithVat).toBeLessThan(0);
    await new InvoicePdfService().generate(makeInvoice({ documentType: "credit_note" }), makeContact(), makeTenant(), lineItems, totals);
    const lines = text.mock.calls.map((c) => String(c[0]));
    text.mockRestore();
    expect(lines).not.toContain("Celkem k úhradě");
    expect(lines).toContain("Celkem");
  });
});

describe("InvoicePdfService Důvěrný režim (sealed texts)", () => {
  async function sealedInvoice() {
    const key = await generateDataKey();
    const lineItems = makeLineItems().map((li) => ({ ...li, description: "" }));
    lineItems[0]!.description = await seal(key, "Tajná položka");
    const invoice = makeInvoice({ noteAbove: await seal(key, "Tajná poznámka"), noteBelow: null });
    return { key, invoice, lineItems, totals: computeVatBreakdown(lineItems) };
  }

  it("refuses to render a sealed invoice on the server", async () => {
    const { invoice, lineItems, totals } = await sealedInvoice();
    const service = new InvoicePdfService();
    // Before any of the layout work: the shared renderer refusing too is only the second line.
    const build = vi.spyOn(service, "buildModel");
    await expect(service.generate(invoice, makeContact(), makeTenant(), lineItems, totals)).rejects.toThrow("confidential_content");
    expect(build).not.toHaveBeenCalled();
  });

  it("hands the browser a model with the envelopes untouched, which only renders once opened", async () => {
    const { key, invoice, lineItems, totals } = await sealedInvoice();
    const model = await new InvoicePdfService().buildModel(invoice, makeContact(), makeTenant(), lineItems, totals);
    expect(model.noteAbove).toBe(invoice.noteAbove);
    expect(model.table.items[0]!.description).toBe(lineItems[0]!.description);
    expect(JSON.stringify(model)).not.toContain("Tajná");

    await expect(renderInvoicePdf(PDFDocument, model, null)).rejects.toThrow("confidential_content");

    const text = vi.spyOn(PDFDocument.prototype, "text");
    const pdf = await renderInvoicePdf(PDFDocument, await openInvoicePdfModel(model, (v) => open(key, v)), null);
    const lines = text.mock.calls.map((c) => String(c[0]));
    text.mockRestore();
    expect(Buffer.from(pdf).subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(lines).toContain("Tajná položka");
    expect(lines.some((l) => l.includes("Tajná poznámka"))).toBe(true);
    expect(lines.some((l) => l.startsWith("enc:v1:"))).toBe(false);
  });
});

describe("InvoicePdfService EET", () => {
  const build = (overrides: Partial<InvoiceRow>) => {
    const lineItems = makeLineItems();
    return new InvoicePdfService().buildModel(makeInvoice(overrides), makeContact(), makeTenant(), lineItems, computeVatBreakdown(lineItems));
  };

  it("prints the POK of a sale recorded in EET next to the payment details", async () => {
    const pok = "0f7e5c39-8a6b-4f2d-9c11-2e3a4b5c6d7e-ff";
    const model = await build({ paymentMethod: "cash", status: "paid", eetPok: pok });
    expect(model.rows.right).toContainEqual(["POK (EET)", pok]);
  });

  it("prints no POK line for a document without one", async () => {
    const model = await build({ paymentMethod: "cash", status: "paid" });
    expect(model.rows.right.some(([label]) => label.includes("POK"))).toBe(false);
  });
});

describe("a company of a pack country (DE)", () => {
  const german = (overrides: Partial<TenantRow> = {}) =>
    makeTenant({
      country: "DE",
      legalName: "Muster GmbH",
      ico: "HRB 12345",
      dic: "DE123456789",
      vatStatus: "payer",
      dicVatPayer: true,
      bankAccountNumber: null,
      bankAccountBankCode: null,
      bankAccountIban: "DE89370400440532013000",
      bankAccountSwift: "COBADEFFXXX",
      taxIds: { tax: "2181508150" },
      addressCountry: "DE",
      ...overrides,
    } as Partial<TenantRow>);
  const model = (invoice: Partial<InvoiceRow>, tenant: TenantRow, contact: ContactRow) => {
    const items = makeLineItems().map((i) => ({ ...i, vatRate: invoice.reverseCharge ? "0" : "19" }));
    return new InvoicePdfService().buildModel(
      makeInvoice({ currency: "EUR", language: "en", ...invoice }),
      contact,
      tenant,
      items,
      computeVatBreakdown(items, { reverseCharge: !!invoice.reverseCharge }),
    );
  };
  const czBuyer = (overrides: Partial<ContactRow> = {}) => makeContact({ addressCountry: "CZ", dic: "CZ87654321", ...overrides } as Partial<ContactRow>);
  const deBuyer = () => makeContact({ addressCountry: "DE", ico: null, dic: "DE811907980" } as Partial<ContactRow>);
  const supplierTexts = async (m: ReturnType<typeof model>) => (await m).supplier.lines.map((l) => l.text);

  it("prints its pack's ID names and the extra IDs, where a Czech company prints IČO / DIČ", async () => {
    const lines = await supplierTexts(model({}, german(), deBuyer()));
    expect(lines).toContain("VAT ID (USt-IdNr.): DE123456789");
    expect(lines).toContain("Commercial register number: HRB 12345");
    expect(lines).toContain("Tax number (Steuernummer): 2181508150");
    // The Czech company keeps the document's own labels.
    expect(await supplierTexts(model({}, makeTenant(), deBuyer()))).toContain("VAT ID: CZ12345678");
  });

  it("names the buyer's IDs by the buyer's country, the seller's by the seller's", async () => {
    const customerTexts = async (m: ReturnType<typeof model>) => (await m).customer.lines.map((l) => l.text);
    const germanBuyer = makeContact({ addressCountry: "DE", ico: "HRB 999", dic: "DE811907980" } as Partial<ContactRow>);
    // A Czech seller, a Czech document: IČO / DIČ for the seller only.
    const cz = new InvoicePdfService().buildModel(makeInvoice(), germanBuyer, makeTenant(), makeLineItems(), computeVatBreakdown(makeLineItems()));
    const czCustomer = (await cz).customer.lines.map((l) => l.text);
    expect(czCustomer).toContain("VAT ID (USt-IdNr.): DE811907980");
    expect(czCustomer).toContain("Commercial register number: HRB 999");
    expect(czCustomer.some((l) => /IČO|DIČ/.test(l))).toBe(false);
    expect((await cz).supplier.lines.map((l) => l.text)).toEqual(expect.arrayContaining(["IČO: 12345678", "DIČ: CZ12345678"]));
    // A German seller and an Australian buyer: two packs, each with its own names.
    const au = await customerTexts(model({}, german(), makeContact({ addressCountry: "AU", ico: "51824753556", dic: null } as Partial<ContactRow>)));
    expect(au).toContain("ABN: 51824753556");
    expect(await supplierTexts(model({}, german(), makeContact({ addressCountry: "AU" } as Partial<ContactRow>)))).toContain("VAT ID (USt-IdNr.): DE123456789");
    // A Czech buyer of a German seller keeps the document's own labels.
    expect(await customerTexts(model({}, german(), czBuyer()))).toContain("VAT ID: CZ87654321");
  });

  it("shifts the VAT to an EU buyer with a VAT ID in the pack's wording", async () => {
    expect((await model({ reverseCharge: true }, german(), czBuyer())).notes.reverseCharge).toBe("Reverse charge – the recipient is liable for the VAT");
    // A Czech seller keeps its own EU note.
    expect((await model({ reverseCharge: true }, makeTenant(), makeContact({ addressCountry: "DE", dic: "DE811907980" } as Partial<ContactRow>))).notes.reverseCharge).toBe(
      "Reverse charge – VAT to be accounted for by the customer.",
    );
  });

  it("an identified seller's EU note needs the buyer's VAT ID and a buyer in another state", async () => {
    const tenant = german({ vatStatus: "identified", dicVatPayer: false } as Partial<TenantRow>);
    expect((await model({}, tenant, czBuyer())).notes.reverseCharge).not.toBeNull();
    expect((await model({}, tenant, czBuyer({ dic: null } as Partial<ContactRow>))).notes.reverseCharge).toBeNull();
    expect((await model({}, tenant, deBuyer())).notes.reverseCharge).toBeNull();
  });

  it("pays a euro invoice with the EPC (SEPA) code and gets no Czech code in another currency", async () => {
    const toBuffer = vi.spyOn(QRCode, "toBuffer");
    try {
      const m = await model({}, german(), czBuyer());
      expect(m.payment.qr?.label).toBe("SEPA QR PAYMENT");
      const payload = String(toBuffer.mock.calls.at(-1)?.[0]);
      expect(payload.split("\n").slice(0, 8)).toEqual(["BCD", "002", "1", "SCT", "COBADEFFXXX", "Muster GmbH", "DE89370400440532013000", "EUR1785.00"]);
      toBuffer.mockClear();
      const czk = await model({ currency: "CZK", exchangeRate: "0.04" }, german(), czBuyer());
      expect(czk.payment.qr).toBeNull();
      expect(toBuffer.mock.calls.some((c) => String(c[0]).startsWith("SPD*") || String(c[0]).startsWith("SID*"))).toBe(false);
    } finally {
      toBuffer.mockRestore();
    }
  });

  it.each([
    ["NL", "Voorbeeld B.V.", "NL91ABNA0417164300", "ABNANL2A"],
    ["CY", "Paradeigma Ltd", "CY17002001280000001200527600", "BCYPCY2N"],
  ])("prints the EPC code on a %s euro invoice", async (country, legalName, iban, bic) => {
    const toBuffer = vi.spyOn(QRCode, "toBuffer");
    try {
      const tenant = german({ country, legalName, addressCountry: country, bankAccountIban: iban, bankAccountSwift: bic, taxIds: {} } as Partial<TenantRow>);
      const m = await model({}, tenant, czBuyer());
      expect(m.payment.qr?.label).toBe("SEPA QR PAYMENT");
      const payload = String(toBuffer.mock.calls.at(-1)?.[0]);
      expect(payload.split("\n").slice(0, 7)).toEqual(["BCD", "002", "1", "SCT", bic, legalName, iban]);
    } finally {
      toBuffer.mockRestore();
    }
  });

  it("a non-payer prints its pack's small-business note instead of the Czech one", async () => {
    const tenant = german({ vatStatus: "non_payer", dicVatPayer: false, dic: null } as Partial<TenantRow>);
    const lines = await supplierTexts(model({}, tenant, deBuyer()));
    expect(lines).toContain("No VAT charged – small business exemption under § 19 UStG.");
    expect(lines).not.toContain("Not a VAT payer");
  });
});

describe("a company of a non-EU pack country", () => {
  // Fictitious sellers; the IDs only need to be present, the PDF does not validate them.
  const SELLERS: Record<string, { currency: string; dic: string | null; ico: string | null; city: string; rate: string }> = {
    GB: { currency: "GBP", dic: "GB123456789", ico: "01234567", city: "Leeds", rate: "20" },
    AU: { currency: "AUD", dic: null, ico: "51824753556", city: "Perth", rate: "10" },
    NZ: { currency: "NZD", dic: "123-456-789", ico: null, city: "Nelson", rate: "15" },
    HK: { currency: "HKD", dic: null, ico: null, city: "Kowloon", rate: "0" },
    US: { currency: "USD", dic: null, ico: null, city: "Austin", rate: "8.25" },
    CA: { currency: "CAD", dic: "123456789RT0001", ico: null, city: "Halifax", rate: "14" },
    SG: { currency: "SGD", dic: "M90312345X", ico: null, city: "Singapore", rate: "9" },
    CH: { currency: "CHF", dic: "CHE-123.456.789 MWST", ico: null, city: "Bern", rate: "8.1" },
    LI: { currency: "CHF", dic: "12345", ico: null, city: "Vaduz", rate: "8.1" },
    JP: { currency: "JPY", dic: "T1234567890123", ico: null, city: "Sapporo", rate: "10" },
  };
  const seller = (country: string, registered = true) => {
    const s = SELLERS[country]!;
    return makeTenant({
      country,
      legalName: "Juniper Example Co",
      ico: s.ico,
      dic: registered ? s.dic : null,
      vatStatus: registered ? "payer" : "non_payer",
      dicVatPayer: registered,
      bankAccountNumber: null,
      bankAccountBankCode: null,
      bankAccountIban: null,
      taxIds: {},
      addressStreet: "1 Sample Street",
      addressCity: s.city,
      addressPostalCode: "1000",
      addressCountry: country,
    } as Partial<TenantRow>);
  };
  const buyer = (country: string, overrides: Partial<ContactRow> = {}) =>
    makeContact({ legalName: "Heron Test Ltd", ico: null, dic: null, addressCountry: country, addressCity: SELLERS[country]?.city ?? "Köln", ...overrides } as Partial<ContactRow>);
  const model = (country: string, invoice: Partial<InvoiceRow> = {}, opts: { registered?: boolean; contact?: ContactRow } = {}) => {
    const registered = opts.registered ?? true;
    const s = SELLERS[country]!;
    const items = makeLineItems().map((i) => ({ ...i, description: "Consulting", vatRate: registered && !invoice.reverseCharge ? s.rate : "0" }));
    return new InvoicePdfService().buildModel(
      makeInvoice({ currency: s.currency, language: "en", ...invoice }),
      opts.contact ?? buyer(country),
      seller(country, registered),
      items,
      computeVatBreakdown(items, { reverseCharge: !!invoice.reverseCharge }),
    );
  };
  const supplierTexts = async (m: ReturnType<typeof model>) => (await m).supplier.lines.map((l) => l.text);

  it.each([
    ["GB", "Tax invoice", "VAT summary"],
    ["AU", "Tax invoice", "GST summary"],
    ["NZ", "Tax invoice", "GST summary"],
    ["SG", "Tax Invoice", "GST summary"],
    ["CA", "Tax invoice", "GST/HST summary"],
    ["US", "Invoice", "Sales tax summary"],
    ["HK", "Invoice", "VAT summary"],
    ["CH", "Tax invoice", "VAT (MWST) summary"],
    ["JP", "Tax invoice", "Consumption tax summary"],
  ])("%s: a registered seller's English invoice is titled %s with a %s", async (country, title, recap) => {
    const m = await model(country);
    expect(m.title).toBe(title);
    expect(m.labels.vatRecap).toBe(recap);
    const lines = await supplierTexts(model(country));
    const dic = SELLERS[country]!.dic;
    if (dic) expect(lines.some((l) => l.endsWith(`: ${dic}`))).toBe(true);
  });

  it.each([
    ["GB", "Not registered for VAT."],
    ["AU", "Not registered for GST."],
    ["NZ", "Not registered for GST."],
    ["SG", "Not registered for GST."],
    ["CH", "Not registered for VAT."],
  ])("%s: a seller outside the tax says so in its own terms", async (country, note) => {
    const lines = await supplierTexts(model(country, {}, { registered: false }));
    expect(lines).toContain(note);
    expect(lines).not.toContain("Not a VAT payer");
  });

  it.each(["US", "HK"])("%s: no registration note, there is no such status to state", async (country) => {
    const lines = await supplierTexts(model(country, {}, { registered: false }));
    expect(lines.some((l) => /VAT|registered/i.test(l))).toBe(false);
  });

  it.each(["US", "HK"])("%s: a ticked reverse charge prints no EU or Czech wording", async (country) => {
    expect((await model(country, { reverseCharge: true }, { contact: buyer(country, { dic: "X1" } as Partial<ContactRow>) })).notes.reverseCharge).toBeNull();
  });

  it("GB keeps its reverse charge note", async () => {
    expect((await model("GB", { reverseCharge: true }, { contact: buyer("GB", { dic: "GB987654321" } as Partial<ContactRow>) })).notes.reverseCharge).toBeTruthy();
  });

  it("CA in French names TPS/TVH, not the French TVA", async () => {
    const m = await model("CA", { language: "fr" });
    expect(m.labels.vat).toBe("TPS/TVH");
    expect(m.labels.vatRecap).toBe("Récapitulatif TPS/TVH");
  });

  it.each(["CH", "LI"])("%s in German names MWST, not the German USt.", async (country) => {
    const m = await model(country, { language: "de" });
    expect(m.labels.vat).toBe("MWST");
    expect(m.labels.vatRecap).toBe("MWST-Übersicht");
  });

  it("CH in Italian prints the note for a supply taxed abroad in Italian", async () => {
    const tenant = seller("CH");
    const items = makeLineItems().map((i) => ({ ...i, vatRate: "0" }));
    const m = await new InvoicePdfService().buildModel(
      makeInvoice({ currency: "CHF", language: "it", reverseCharge: true }),
      buyer("CH", { dic: "CHE-987.654.321 MWST" } as Partial<ContactRow>),
      tenant,
      items,
      computeVatBreakdown(items, { reverseCharge: true }),
    );
    expect(m.notes.reverseCharge).toContain("Prestazione imponibile all’estero");
  });

  it("GB: an invoice in euro states the VAT in sterling", async () => {
    const m = await model("GB", { currency: "EUR", exchangeRate: "0.85" });
    expect(JSON.stringify(m.totals)).toContain("VAT in GBP");
  });
});

describe("packLabels outside English", () => {
  const de = { vat: "USt.", vatRecap: "Umsatzsteuer-Übersicht", vatInHome: "USt. in {currency}", total: "Gesamt" };
  it("keeps the EU packs' German labels", () => {
    expect(packLabels(de as never, "DE", "de")).toBe(de);
    expect(packLabels(de as never, "AT", "de")).toBe(de);
  });
  it("swaps in MWST for CH", () => {
    expect(packLabels(de as never, "CH", "de")).toEqual({ vat: "MWST", vatRecap: "MWST-Übersicht", vatInHome: "MWST in {currency}", total: "Gesamt" });
  });
});

/** The PDF's object text plus every compressed stream inflated. */
function pdfText(pdf: Buffer): string {
  const body = pdf.toString("latin1");
  const parts = [body];
  const re = /stream\r?\n/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body))) {
    const start = m.index + m[0].length;
    const end = body.indexOf("endstream", start);
    if (end < 0) break;
    try {
      parts.push(inflateSync(pdf.subarray(start, end)).toString("utf8"));
    } catch {
      // An uncompressed stream (the XMP) is already in `body`.
    }
  }
  return parts.join("\n");
}

describe("InvoicePdfService hybrid PDF (ZUGFeRD / Factur-X)", () => {
  const service = new InvoicePdfService();
  const lineItems = makeLineItems();
  const totals = computeVatBreakdown(lineItems);
  const xml = '<?xml version="1.0" encoding="UTF-8"?><rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100"/>';

  it("writes PDF/A-3b with the XML embedded and the ZUGFeRD XMP", async () => {
    const pdf = await service.generate(makeInvoice(), makeContact(), makeTenant(), lineItems, totals, null, { xml, profile: "xrechnung", flavor: "zugferd" });
    const text = pdfText(pdf);
    expect(text).toContain("/AF");
    expect(text).toContain("/EmbeddedFile");
    expect(text).toContain("/AFRelationship /Alternative");
    expect(text).toContain("(xrechnung.xml)");
    expect(text).toContain("rsm:CrossIndustryInvoice");
    expect(text).toMatch(/<pdfaid:part>3<\/pdfaid:part>/);
    expect(text).toMatch(/<pdfaid:conformance>B<\/pdfaid:conformance>/);
    expect(text).toContain("urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#");
    expect(text).toMatch(/<fx:ConformanceLevel>XRECHNUNG<\/fx:ConformanceLevel>/);
    expect(text).toContain("/OutputIntents");
    // PDF/A: Info Producer and XMP pdf:Producer must agree.
    // pdfkit writes the Info strings as indirect objects: "/Producer 9 0 R" … "9 0 obj\n(PDFKit)".
    const ref = /\/Producer (\d+) 0 R/.exec(text)?.[1];
    const producer = ref && new RegExp(`\\n${ref} 0 obj\\n\\(([^)]*)\\)`).exec(text)?.[1];
    expect(producer).toBeTruthy();
    expect(text).toContain(`<pdf:Producer>${producer}</pdf:Producer>`);
  });

  it("marks Factur-X data as /Data with the EN 16931 level, and a plain PDF stays plain", async () => {
    const pdf = await service.generate(makeInvoice(), makeContact(), makeTenant(), lineItems, totals, null, { xml, profile: "en16931", flavor: "facturx" });
    const text = pdfText(pdf);
    expect(text).toContain("/AFRelationship /Data");
    expect(text).toContain("(factur-x.xml)");
    expect(text).toMatch(/<fx:ConformanceLevel>EN 16931<\/fx:ConformanceLevel>/);

    const plain = pdfText(await service.generate(makeInvoice(), makeContact(), makeTenant(), lineItems, totals));
    expect(plain).not.toContain("/EmbeddedFile");
    expect(plain).not.toContain("pdfaid:part");
  });
});

describe("InvoicePdfService Swiss QR-bill", () => {
  const swissTenant = (overrides: Partial<TenantRow> = {}) =>
    makeTenant({
      country: "CH",
      legalName: "Bergholz Schreinerei GmbH",
      addressStreet: "Talweg 14a",
      addressPostalCode: "3011",
      addressCity: "Bern",
      addressCountry: "CH",
      bankAccountIban: "CH58 0079 1123 0008 8901 2",
      dicVatPayer: false,
      ...overrides,
    } as Partial<TenantRow>);
  const swissBuyer = (overrides: Partial<ContactRow> = {}) =>
    makeContact({ legalName: "Lindenhof AG", addressStreet: "Seestrasse 3", addressPostalCode: "8002", addressCity: "Zürich", addressCountry: "CH", ...overrides });

  async function render(invoice: InvoiceRow, tenant: TenantRow, contact: ContactRow = swissBuyer()) {
    const text = vi.spyOn(PDFDocument.prototype, "text");
    const create = vi.spyOn(QRCode, "create");
    const lineItems = makeLineItems();
    const totals = computeVatBreakdown(lineItems);
    const model = await new InvoicePdfService().buildModel(invoice, contact, tenant, lineItems, totals);
    await new InvoicePdfService().generate(invoice, contact, tenant, lineItems, totals);
    const out = { model, lines: text.mock.calls.map((c) => String(c[0])), payloads: create.mock.calls.map((c) => String(c[0])), total: totals.totalWithVat };
    text.mockRestore();
    create.mockRestore();
    return out;
  }

  it("prints the payment part and receipt with an RF reference for a normal IBAN", async () => {
    const out = await render(makeInvoice({ currency: "CHF", language: "de", invoiceNumber: "2026-0042" }), swissTenant());
    const payload = out.payloads.find((p) => p.startsWith("SPC\n"))!;
    const lines = payload.split("\n");
    expect(lines.slice(0, 11)).toEqual(["SPC", "0200", "1", "CH5800791123000889012", "S", "Bergholz Schreinerei GmbH", "Talweg", "14a", "3011", "Bern", "CH"]);
    expect(lines.slice(18, 20)).toEqual([out.total.toFixed(2), "CHF"]);
    expect(lines.slice(20, 27)).toEqual(["S", "Lindenhof AG", "Seestrasse", "3", "8002", "Zürich", "CH"]);
    expect(lines.slice(27)).toEqual(["SCOR", "RF8820260042", "2026-0042", "EPD"]);
    expect(out.lines).toEqual(expect.arrayContaining(["Zahlteil", "Empfangsschein", "Konto / Zahlbar an", "CH58 0079 1123 0008 8901 2", "RF88 2026 0042", "Annahmestelle"]));
    expect(out.model.swissQrBill?.qr.modules).toHaveLength(out.model.swissQrBill!.qr.size ** 2);
    // The Swiss account gets no EPC or Czech code next to the slip.
    expect(out.model.payment.qr).toBeNull();
  });

  it("uses a QR reference with a QR-IBAN, and no slip for one in euro", async () => {
    const qrIban = swissTenant({ bankAccountIban: "CH4431999123000889012" });
    const chf = await render(makeInvoice({ currency: "CHF", language: "en", variableSymbol: "20260042" }), qrIban);
    const payload = chf.payloads.find((p) => p.startsWith("SPC\n"))!.split("\n");
    expect(payload.slice(27, 29)).toEqual(["QRR", "000000000000000000202600427"]);
    expect(chf.lines).toEqual(expect.arrayContaining(["Payment part", "00 00000 00000 00000 02026 00427"]));
    const eur = await render(makeInvoice({ currency: "EUR", language: "en" }), qrIban);
    expect(eur.model.swissQrBill).toBeNull();
  });

  it("leaves the slip off for drafts, paid documents, other currencies and non-Swiss accounts", async () => {
    const tenant = swissTenant();
    expect((await render(makeInvoice({ currency: "CHF", invoiceNumber: null }), tenant)).model.swissQrBill).toBeNull();
    expect((await render(makeInvoice({ currency: "CHF", status: "paid" }), tenant)).model.swissQrBill).toBeNull();
    expect((await render(makeInvoice({ currency: "USD" }), tenant)).model.swissQrBill).toBeNull();
    expect((await render(makeInvoice({ currency: "CHF" }), swissTenant({ bankAccountIban: "DE89370400440532013000" }))).model.swissQrBill).toBeNull();
    expect((await render(makeInvoice({ currency: "CHF" }), makeTenant())).model.swissQrBill).toBeNull();
  });

  it("asks the payer to fill in an incomplete buyer address by hand", async () => {
    const out = await render(makeInvoice({ currency: "CHF", language: "fr" }), swissTenant(), swissBuyer({ addressPostalCode: null }));
    expect(out.model.swissQrBill?.debtor).toBeNull();
    expect(out.payloads.find((p) => p.startsWith("SPC\n"))!.split("\n").slice(20, 27)).toEqual(["", "", "", "", "", "", ""]);
    expect(out.lines).toContain("Payable par (nom/adresse)");
  });
});

describe("InvoicePdfService Settings → Country and documents", () => {
  const irish = (countryPrefs: Record<string, unknown> = {}, overrides: Partial<TenantRow> = {}) =>
    makeTenant({
      country: "IE",
      legalName: "Example Ltd",
      ico: null,
      dic: "IE1234567T",
      bankAccountNumber: null,
      bankAccountBankCode: null,
      bankAccountIban: "IE29AIBK93115212345678",
      bankAccountSwift: "AIBKIE2D",
      addressCountry: "IE",
      taxIds: {},
      countryPrefs,
      ...overrides,
    } as Partial<TenantRow>);
  const buyer = () => makeContact({ addressCountry: "IE", ico: null, dic: null } as Partial<ContactRow>);
  async function payloads(invoice: InvoiceRow, tenant: TenantRow, contact: ContactRow = buyer()) {
    const toBuffer = vi.spyOn(QRCode, "toBuffer");
    try {
      const lineItems = makeLineItems();
      const model = await new InvoicePdfService().buildModel(invoice, contact, tenant, lineItems, computeVatBreakdown(lineItems));
      return { model, qr: toBuffer.mock.calls.map((c) => String(c[0])) };
    } finally {
      toBuffer.mockRestore();
    }
  }
  const eur = (overrides: Partial<InvoiceRow> = {}) => makeInvoice({ currency: "EUR", language: "en", ...overrides });

  it("payment QR: the pack's EPC code by default, none once switched off", async () => {
    const on = await payloads(eur(), irish());
    expect(on.qr.some((p) => p.startsWith("BCD\n"))).toBe(true);
    const off = await payloads(eur(), irish({ paymentQr: false }));
    expect(off.qr).toEqual([]);
    expect(off.model.payment.qr).toBeNull();
  });

  it("payment QR off: a draft keeps no place for the payment code, a Czech one keeps the QR Faktura's", async () => {
    const draft = (overrides: Partial<InvoiceRow> = {}) => ({ invoiceNumber: null, status: "draft", ...overrides }) as Partial<InvoiceRow>;
    expect((await payloads(eur(draft()), irish())).model.payment.qr).not.toBeNull();
    expect((await payloads(eur(draft()), irish({ paymentQr: false }))).model.payment.qr).toBeNull();
    const cz = await payloads(makeInvoice(draft()), makeTenant({ countryPrefs: { paymentQr: false } } as Partial<TenantRow>), makeContact());
    expect(cz.model.payment.qr).toMatchObject({ pending: "QR Faktura se doplní po vystavení" });
  });

  it("payment QR: an EPC code for a SEPA country without one in its pack once switched on", async () => {
    const swedish = (prefs: Record<string, unknown>) =>
      irish(prefs, { country: "SE", addressCountry: "SE", bankAccountIban: "SE4550000000058398257466", bankAccountSwift: "ESSESESS" } as Partial<TenantRow>);
    expect((await payloads(eur(), swedish({}))).qr).toEqual([]);
    expect((await payloads(eur(), swedish({ paymentQr: true }))).qr.some((p) => p.startsWith("BCD\n"))).toBe(true);
  });

  it("payment QR off: a Czech invoice drops SPAYD but keeps the QR Faktura", async () => {
    const out = await payloads(makeInvoice(), makeTenant({ countryPrefs: { paymentQr: false } } as Partial<TenantRow>));
    expect(out.qr.some((p) => p.startsWith("SPD*"))).toBe(false);
    expect(out.qr[0]).toMatch(/^SID\*/);
    expect((await payloads(makeInvoice(), makeTenant({ countryPrefs: {} } as Partial<TenantRow>))).qr[0]).toMatch(/^SPD\*/);
  });

  it("payment QR off: no Swiss QR-bill", async () => {
    const swiss = (countryPrefs: Record<string, unknown>) =>
      makeTenant({
        country: "CH",
        legalName: "Bergholz Schreinerei GmbH",
        addressStreet: "Talweg 14a",
        addressPostalCode: "3011",
        addressCity: "Bern",
        addressCountry: "CH",
        bankAccountIban: "CH58 0079 1123 0008 8901 2",
        dicVatPayer: false,
        countryPrefs,
      } as Partial<TenantRow>);
    const contact = makeContact({ legalName: "Lindenhof AG", addressStreet: "Seestrasse 3", addressPostalCode: "8002", addressCity: "Zürich", addressCountry: "CH" });
    expect((await payloads(makeInvoice({ currency: "CHF" }), swiss({}), contact)).model.swissQrBill).not.toBeNull();
    expect((await payloads(makeInvoice({ currency: "CHF" }), swiss({ paymentQr: false }), contact)).model.swissQrBill).toBeNull();
  });

  it("tax status note: printed by default, left out when switched off, kept where the law asks for it", async () => {
    const texts = async (tenant: TenantRow, invoice = eur()) => (await payloads(invoice, tenant)).model.supplier.lines.map((l) => l.text);
    const nonPayer = { vatStatus: "non_payer", dicVatPayer: false, dic: null } as Partial<TenantRow>;
    expect(await texts(irish({}, nonPayer))).toContain("Not registered for VAT.");
    expect(await texts(irish({ taxStatusNote: false }, nonPayer))).not.toContain("Not registered for VAT.");
    // Czech "Neplátce DPH".
    const czech = (countryPrefs: Record<string, unknown>) => makeTenant({ ...nonPayer, countryPrefs } as Partial<TenantRow>);
    expect((await texts(czech({}), makeInvoice())).some((l) => /plátce DPH/i.test(l))).toBe(true);
    expect((await texts(czech({ taxStatusNote: false }), makeInvoice())).some((l) => /plátce DPH/i.test(l))).toBe(false);
    // § 19 UStG explains why no VAT is charged: it stays.
    const german = makeTenant({
      ...nonPayer,
      country: "DE",
      addressCountry: "DE",
      bankAccountIban: "DE89370400440532013000",
      taxIds: {},
      countryPrefs: { taxStatusNote: false },
    } as Partial<TenantRow>);
    expect(await texts(german)).toContain("No VAT charged – small business exemption under § 19 UStG.");
  });
});

describe("InvoicePdfService – Finnish payment reference", () => {
  const finnish = (overrides: Partial<TenantRow> = {}) =>
    makeTenant({
      country: "FI",
      addressCountry: "FI",
      bankAccountNumber: null,
      bankAccountBankCode: null,
      bankAccountIban: "FI7944052020036082",
      ...overrides,
    } as Partial<TenantRow>);
  const fiBuyer = makeContact({ addressCountry: "FI" } as Partial<ContactRow>);
  // 3 × 500 at 21 % = 1 815.00, due 2026-09-23.
  const rows = async (invoice: Partial<InvoiceRow>, tenant: TenantRow, contact = fiBuyer) => {
    const items = makeLineItems();
    const m = await new InvoicePdfService().buildModel(
      makeInvoice({ invoiceNumber: "2026000123", currency: "EUR", language: "en", ...invoice }),
      contact,
      tenant,
      items,
      computeVatBreakdown(items),
    );
    return m.payment.rows;
  };

  it("prints the viitenumero and the version 4 virtual bar code", async () => {
    const r = await rows({}, finnish());
    expect(r).toContainEqual(["Viitenumero / Reference", "2 02600 01230"]);
    expect(r).toContainEqual(["Virtuaaliviivakoodi / Virtual bar code", "479440520200360820018150000000000000020260001230260923"]);
  });

  it("uses the RF reference when the company chose it", async () => {
    const r = await rows({}, finnish({ countryPrefs: { fiReference: "rf" } } as Partial<TenantRow>));
    expect(r).toContainEqual(["Viitenumero / Reference", "RF36 2026 0001 230"]);
    expect(r.find(([l]) => l.startsWith("Virtuaaliviivakoodi"))?.[1]).toMatch(/^5/);
  });

  it("leaves out the bar code once paid, and both rows on a draft or outside Finland", async () => {
    const paid = await rows({ status: "paid" }, finnish());
    expect(paid.map(([l]) => l)).toContain("Viitenumero / Reference");
    expect(paid.map(([l]) => l)).not.toContain("Virtuaaliviivakoodi / Virtual bar code");
    expect((await rows({ invoiceNumber: null, status: "draft" }, finnish())).map(([l]) => l)).not.toContain("Viitenumero / Reference");
    expect((await rows({}, makeTenant({ country: "DE", bankAccountIban: "DE89370400440532013000" } as Partial<TenantRow>))).map(([l]) => l)).not.toContain(
      "Viitenumero / Reference",
    );
  });
});
