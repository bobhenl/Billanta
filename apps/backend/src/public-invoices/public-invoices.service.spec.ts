import { NotFoundException } from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";
import { generateDataKey, generateDocumentKey, seal, sealWithDocumentKey } from "@faktur/cz-compliance";
import { clientPdfModel, pdfFilename, PublicInvoicesService, sealedBuyerCiphers } from "./public-invoices.service";

const recordDownload = vi.hoisted(() => vi.fn(async () => true));
vi.mock("../invoices/invoice-downloads", () => ({ recordInvoiceDownload: recordDownload }));

const TOKEN = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";

/** A pool whose execute() answers public_invoice_blocked, then get_public_invoice_view. */
function make(view: Record<string, unknown> | undefined, blocked = false) {
  const execute = vi.fn().mockResolvedValueOnce([{ blocked }]).mockResolvedValueOnce(view ? [view] : []);
  const tenantSet: unknown[] = [];
  const statements: string[] = [];
  const tx = vi.fn((strings: TemplateStringsArray, ...values: unknown[]) => {
    tenantSet.push(values[0]);
    statements.push(strings.join("?"));
    return Promise.resolve([]);
  });
  const sql = { begin: vi.fn(async (fn: (t: unknown) => Promise<unknown>) => fn(tx)) };
  const generateInvoicePdf = vi.fn().mockResolvedValue(Buffer.from("%PDF-1.7"));
  const invoicePdfModel = vi.fn().mockResolvedValue({ model: { noteAbove: null, notes: { noteBelow: null }, table: { items: [] } } });
  recordDownload.mockClear();
  const service = new PublicInvoicesService({ db: { execute }, sql } as never, undefined, undefined, { generateInvoicePdf, invoicePdfModel } as never);
  return { service, sql, generateInvoicePdf, tenantSet, statements };
}

describe("PublicInvoicesService.generatePdf", () => {
  const issued = { id: "inv-1", tenant_id: "tenant-1", invoice_number: "FV 2026/001", status: "issued" };

  it("renders in a transaction scoped to the invoice's own tenant", async () => {
    const { service, generateInvoicePdf, tenantSet } = make(issued);
    const pdf = await service.generatePdf(TOKEN);
    expect(tenantSet).toEqual(["tenant-1"]);
    expect(generateInvoicePdf).toHaveBeenCalledWith(expect.anything(), "tenant-1", "inv-1");
    expect(pdf.filename).toBe("FV-2026-001.pdf");
    expect(pdf.content.toString()).toBe("%PDF-1.7");
  });

  it("is a 404 for a link that resolves to no token", async () => {
    const { service, sql } = make(issued);
    await expect(service.generatePdf("not-a-token")).rejects.toBeInstanceOf(NotFoundException);
    expect(sql.begin).not.toHaveBeenCalled();
    expect(recordDownload).not.toHaveBeenCalled();
  });

  it("notes the buyer's download in the history, as the customer and without a user", async () => {
    const { service, statements } = make(issued);
    await service.generatePdf(TOKEN);
    expect(statements[0]).toContain("set_config('app.current_actor', 'customer', true)");
    expect(recordDownload).toHaveBeenCalledWith(expect.anything(), "tenant-1", "inv-1", "PDF", {
      action: "downloaded_public",
      userId: null,
      label: "FV 2026/001",
    });
  });

  it("notes nothing when the PDF could not be made", async () => {
    const { service, generateInvoicePdf } = make(issued);
    generateInvoicePdf.mockRejectedValueOnce(new Error("render_failed"));
    await expect(service.generatePdf(TOKEN)).rejects.toThrow("render_failed");
    expect(recordDownload).not.toHaveBeenCalled();
  });

  it("notes the download of an encrypted document's PDF, drawn in the buyer's browser", async () => {
    const { service, statements } = make(issued);
    await service.pdfModel(TOKEN);
    expect(statements[0]).toContain("'customer'");
    expect(recordDownload).toHaveBeenCalledWith(expect.anything(), "tenant-1", "inv-1", "PDF", {
      action: "downloaded_public",
      userId: null,
      label: "FV 2026/001",
    });
  });

  it.each([
    ["an unknown token", undefined, false],
    ["a suspended company", issued, true],
    ["a draft", { ...issued, invoice_number: null, status: "draft" }, false],
    ["an AI draft awaiting review", { ...issued, status: "pending_review" }, false],
  ])("is a 404 for %s", async (_label, view, blocked) => {
    const { service, sql } = make(view, blocked);
    await expect(service.generatePdf(TOKEN)).rejects.toBeInstanceOf(NotFoundException);
    expect(sql.begin).not.toHaveBeenCalled();
  });
});

describe("PublicInvoicesService.findByPublicToken totals", () => {
  const header = {
    invoice_number: "FV 2026/007",
    variable_symbol: "2026007",
    issue_date: "2026-11-01",
    due_date: "2026-11-15",
    currency: "CZK",
    status: "issued",
    amount_paid: "0",
    payment_method: "bank_transfer",
    payment_method_label: null,
    payment_instructions: null,
  };
  // 2 × 1000 at 21 % with 10 % off: base 1800, VAT 378, total 2178 (2420 without the discount).
  const lines = [{ description: "Práce", quantity: "2.000", unit_price: "1000.0000", vat_rate: "21.00", sort_order: 0, discount_percent: "10.00" }];
  const qrRow = (reverseCharge: boolean) => ({
    supplier_ico: "12345678",
    supplier_dic: "CZ12345678",
    supplier_vat_payer: true,
    customer_ico: null,
    customer_dic: null,
    taxable_supply_date: "2026-11-01",
    document_type: "invoice",
    reverse_charge: reverseCharge,
    exchange_rate: null,
    order_number: null,
    customer_country: "CZ",
  });

  function view(
    reverseCharge: boolean,
    items: typeof lines = lines,
    extra: Record<string, unknown> = {},
    begin?: () => Promise<unknown>,
    supplier: Record<string, unknown> = {},
  ) {
    const execute = vi.fn();
    for (const rows of [
      [{ blocked: false }],
      [{ ...header, ...extra }],
      items,
      [{ company_name: "Dodavatel s.r.o.", bank_account_iban: "CZ6508000000192000145399", bank_account_number: null, bank_account_bank_code: null, ...supplier }],
      [],
      [qrRow(reverseCharge)],
      [],
      [{ document_type: "invoice" }],
      [{ demo: false }],
      [],
    ]) {
      execute.mockResolvedValueOnce(rows);
    }
    const sql = { begin: vi.fn(begin ?? (async () => [])) };
    const service = new PublicInvoicesService({ db: { execute }, sql } as never);
    return service.findByPublicToken(TOKEN);
  }

  it("takes the line discount off, like the PDF", async () => {
    const v = await view(false);
    expect(v.subtotal).toBe(1800);
    expect(v.vatTotal).toBe(378);
    expect(v.total).toBe(2178);
    expect(v.lineItems[0].discountPercent).toBe(10);
    expect(v.qrInvoice).toContain("*AM:2178.00*");
    expect(v.cardPayment).toBe(true);
  });

  it("never returns the text of a sealed item, only its ciphertext without the wrapped key", async () => {
    const company = await generateDataKey();
    const doc = await generateDocumentKey(company);
    const docSealed = await sealWithDocumentKey(doc, "Tajný audit");
    const companySealed = await seal(company, "Starší tajný text");
    const v = await view(false, [
      { ...lines[0], description: docSealed },
      { ...lines[0], description: companySealed, sort_order: 1 },
      { ...lines[0], description: "Plain", sort_order: 2 },
    ]);
    const [a, b, c] = v.lineItems;
    expect(a.description).toBe("");
    expect(a.confidential).toBe(true);
    expect(a.sealed).toEqual({ cipher: docSealed.split(":").slice(0, 4).join(":"), keyId: doc.wrap.split(":")[0] });
    expect(JSON.stringify(v)).not.toContain(doc.wrap.split(":")[1]);
    expect(b.description).toBe("");
    expect(b.sealed?.keyId).toBeNull();
    expect(c).toMatchObject({ description: "Plain" });
    expect(c.sealed).toBeUndefined();
    // The amounts still count the sealed lines.
    expect(v.subtotal).toBe(5400);
  });

  it("hands out the sealed buyer only as client ciphertext, and stays up when that lookup fails", async () => {
    const cipher = { cipher: "enc:v1:a:b", keyId: "w" };
    const v = await view(false, lines, { id: "inv-1", tenant_id: "tenant-1" }, async () => [cipher]);
    expect(v.sealedBuyer).toEqual([cipher]);
    const failed = await view(false, lines, { id: "inv-1", tenant_id: "tenant-1" }, async () => {
      throw new Error("db down");
    });
    expect(failed.sealedBuyer).toEqual([]);
    expect(failed.total).toBe(2178);
  });

  it("gives a Finnish supplier's reference and bar code", async () => {
    const fi = { tax_country: "FI", bank_account_iban: "FI7944052020036082", fi_reference: "national" };
    const v = await view(false, lines, { invoice_number: "2026000123", currency: "EUR" }, undefined, fi);
    // 2178 EUR due 2026-11-15, the national reference as the company chose.
    expect(v.finnishPayment).toEqual({
      reference: "20260001230",
      display: "2 02600 01230",
      creditorReference: "RF3620260001230",
      virtualBarcode: "479440520200360820021780000000000000020260001230261115",
    });
    // Automatic gives the Czech buyer an RF reference; paid, there is no bar code.
    const rf = await view(false, lines, { invoice_number: "2026000123", currency: "EUR", status: "paid" }, undefined, { ...fi, fi_reference: null });
    expect(rf.finnishPayment).toMatchObject({ reference: "RF3620260001230", virtualBarcode: null });
    expect((await view(false)).finnishPayment).toBeNull();
  });

  it("charges no VAT under reverse charge", async () => {
    const v = await view(true);
    expect(v.vatTotal).toBe(0);
    expect(v.total).toBe(1800);
    expect(v.qrInvoice).toContain("*AM:1800.00*");
  });
});

describe("clientPdfModel", () => {
  it("hands the client only document-key ciphertext of the items and drops sealed notes", async () => {
    const company = await generateDataKey();
    const doc = await generateDocumentKey(company);
    const item = await sealWithDocumentKey(doc, "Tajná položka");
    const note = await seal(company, "Interní poznámka");
    const model = {
      noteAbove: note,
      notes: { noteBelow: "Děkujeme" },
      table: { items: [{ description: item }, { description: "Plain" }] },
    } as never;
    const out = clientPdfModel(model) as unknown as {
      noteAbove: string | null;
      notes: { noteBelow: string | null };
      table: { items: { description: string }[] };
    };
    expect(out.noteAbove).toBeNull();
    expect(out.notes.noteBelow).toBe("Děkujeme");
    expect(out.table.items[0].description).toBe(item.split(":").slice(0, 4).join(":"));
    expect(out.table.items[1].description).toBe("Plain");
    // The wrapped document key stays on the server.
    expect(JSON.stringify(out)).not.toContain(doc.wrap.split(":")[1]);
  });
});

describe("sealed buyer for the client", () => {
  it("strips the company-key wrap from every sealed buyer text, also inside composed lines", async () => {
    const company = await generateDataKey();
    const doc = await generateDocumentKey(company);
    const name = await sealWithDocumentKey(doc, "Novák s.r.o.");
    const zip = await sealWithDocumentKey(doc, "602 00");
    const city = await sealWithDocumentKey(doc, "Brno");
    const short = (e: string) => e.split(":").slice(0, 4).join(":");
    const out = clientPdfModel({
      noteAbove: null,
      notes: { noteBelow: null },
      table: { items: [] },
      customer: { name, lines: [{ text: zip + " " + city }, { text: "IČO: 27604977" }] },
    } as never) as unknown as { customer: { name: string; lines: { text: string }[] } };
    expect(out.customer.name).toBe(short(name));
    expect(out.customer.lines).toEqual([{ text: short(zip) + " " + short(city) }, { text: "IČO: 27604977" }]);
    expect(JSON.stringify(out)).not.toContain(doc.wrap.split(":")[1]);
  });

  it("lists the sealed texts the document prints, snapshot over contact, and nothing for a plain buyer", async () => {
    const company = await generateDataKey();
    const doc = await generateDocumentKey(company);
    const snapName = await sealWithDocumentKey(doc, "Novák s.r.o.");
    const person = await seal(company, "Jana");
    const ciphers = sealedBuyerCiphers(
      { buyerSnapshot: { legalName: snapName }, buyerContactPerson: person },
      { legalName: await seal(company, "Live name"), addressStreet: "Dlouhá 5", addressCity: null, addressPostalCode: null },
    );
    expect(ciphers).toEqual([
      { cipher: snapName.split(":").slice(0, 4).join(":"), keyId: doc.wrap.split(":")[0] },
      { cipher: person, keyId: null },
    ]);
    expect(sealedBuyerCiphers({ buyerSnapshot: null }, { legalName: "Plain", addressStreet: null, addressCity: null, addressPostalCode: null })).toEqual([]);
  });
});

describe("pdfFilename", () => {
  it("keeps a plain number and makes anything else header-safe", () => {
    expect(pdfFilename("2026001")).toBe("2026001.pdf");
    expect(pdfFilename('Záloha "č." 5/26')).toBe("Zaloha-c.-5-26.pdf");
    expect(pdfFilename("../..")).toBe("invoice.pdf");
  });
});
