import { describe, expect, it, vi, beforeEach } from "vitest";

const record = vi.hoisted(() => vi.fn(async () => true));
vi.mock("./invoice-downloads", () => ({ recordInvoiceDownload: record }));

import { InvoicesController } from "./invoices.controller";

const ID = "11111111-1111-4111-8111-111111111111";
const OWNER = { id: "u-1", tenantId: "t-1", role: "owner" };
const AI_SERVICE = { id: "ai", tenantId: "t-1", role: "service" };

function controller(fail?: string) {
  const order: string[] = [];
  const rendered = (name: string, value: unknown) =>
    vi.fn(async () => {
      if (fail === name) throw new Error("render_failed");
      order.push(name);
      return value;
    });
  const svc = {
    generateInvoicePdfFile: rendered("pdf", { filename: "a.pdf", content: Buffer.from("%PDF") }),
    generateInvoiceIsdoc: rendered("isdoc", "<isdoc/>"),
    generateInvoiceUbl: rendered("ubl", "<ubl/>"),
    generateInvoiceKsef: rendered("ksef", { filename: "a.xml", xml: "<ksef/>" }),
    generateInvoiceXRechnung: rendered("xrechnung", "<x/>"),
    generateInvoiceZugferd: rendered("zugferd", { filename: "a.pdf", content: Buffer.from("%PDF") }),
    generateNationalEInvoice: rendered("national", { filename: "a.xml", xml: "<n/>" }),
    invoicePdfModel: rendered("pdfModel", { filename: "a.pdf", model: {} }),
    invoiceIsdocInput: rendered("isdocInput", { filename: "a.isdoc" }),
    invoiceUblInput: rendered("ublInput", { filename: "a.xml" }),
  };
  record.mockImplementation(async () => {
    order.push("logged");
    return true;
  });
  // assertInvoiceOpen reads lockedAt; nothing is locked here.
  const db = { select: () => ({ from: () => ({ where: () => ({ limit: async () => [] }) }) }) };
  const c = new InvoicesController(svc as never, {} as never, {} as never, {} as never, {} as never);
  const req = (user: object = OWNER) => ({ user, tenantId: "t-1", tenantDb: db }) as never;
  const res = { set: vi.fn(), send: vi.fn() } as never;
  return { c, req, res, db, order };
}

const logged = (format: string, userId: string | null = OWNER.id) =>
  expect(record).toHaveBeenCalledWith(expect.anything(), "t-1", ID, format, { action: "downloaded", userId });

describe("invoice downloads in the history", () => {
  beforeEach(() => record.mockClear());

  it("logs each file route with its format, after the file rendered", async () => {
    const { c, req, res, order } = controller();
    await c.downloadPdf(req(), ID, res);
    logged("PDF");
    expect(order).toEqual(["pdf", "logged"]);
    await c.downloadIsdoc(req(), ID, res);
    logged("ISDOC");
    await c.downloadUbl(req(), ID, res);
    logged("UBL");
    await c.downloadKsef(req(), ID, undefined, res);
    logged("KSeF");
    await c.downloadXRechnung(req(), ID, res);
    logged("XRechnung");
    await c.downloadZugferd(req(), ID, res);
    logged("ZUGFeRD");
    await c.downloadFatturaPa(req(), ID, undefined, res);
    logged("FatturaPA");
    await c.downloadRoEFactura(req(), ID, res);
    logged("RO e-Factura");
    expect(record).toHaveBeenCalledTimes(8);
  });

  it("logs nothing when the file could not be made", async () => {
    const { c, req, res } = controller("pdf");
    await expect(c.downloadPdf(req(), ID, res)).rejects.toThrow("render_failed");
    expect(record).not.toHaveBeenCalled();
  });

  it("matches the AI service's downloads without a user", async () => {
    const { c, req, res } = controller();
    await c.downloadPdf(req(AI_SERVICE), ID, res);
    logged("PDF", null);
  });

  it("logs the Confidential-mode inputs only when the member saves the file", async () => {
    const { c, req } = controller();
    await c.pdfModel(req(), ID);
    await c.isdocInput(req(), ID);
    await c.ublInput(req(), ID);
    expect(record).not.toHaveBeenCalled();
    await c.pdfModel(req(), ID, "1");
    logged("PDF");
    await c.isdocInput(req(), ID, "1");
    logged("ISDOC");
    await c.ublInput(req(), ID, "1");
    logged("UBL");
    expect(record).toHaveBeenCalledTimes(3);
  });
});
