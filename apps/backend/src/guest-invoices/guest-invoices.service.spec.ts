import { afterEach, describe, expect, it, vi } from "vitest";
import { GuestInvoicesService, guestInvoiceSchema } from "./guest-invoices.service";

const raw = {
  invoiceNumber: "20260001",
  issueDate: "2026-10-01",
  supplier: { name: "Ján Novák", street: "Hlavná 1", city: "Bratislava", postalCode: "811 01", ico: "12345678" },
  customer: { name: "Odberateľ s.r.o." },
  items: [{ description: "Konzultácia", quantity: 1, unitPrice: 100, vatRate: 23 }],
};
const input = (over: Record<string, unknown> = {}) => guestInvoiceSchema.parse({ ...raw, ...over });

async function render(over: Record<string, unknown>) {
  const generate = vi.fn().mockResolvedValue(Buffer.from(""));
  await new GuestInvoicesService({ generate } as never).generatePdf(input(over));
  const [invoice, , tenant] = generate.mock.calls[0]!;
  return { invoice, tenant };
}

describe("GuestInvoicesService.generatePdf", () => {
  it("passes the chosen look on as the tenant's PDF settings, and none by default", async () => {
    expect((await render({})).tenant.invoiceFormPrefs).toEqual({});
    const styled = await render({ style: { template: "modern", font: "serif", accent: "#7c3aed" } });
    expect(styled.tenant.invoiceFormPrefs).toEqual({ pdfTemplate: "modern", pdfFont: "serif", pdfAccent: "#7c3aed" });
    expect(guestInvoiceSchema.safeParse({ ...raw, style: { template: "fancy" } }).success).toBe(false);
    expect(guestInvoiceSchema.safeParse({ ...raw, style: { accent: "red" } }).success).toBe(false);
    expect(guestInvoiceSchema.safeParse({ ...raw, style: {} }).data?.style).toEqual({ template: "classic", font: "sans" });
  });

  it("builds the preview model from the same rows as the PDF", async () => {
    const buildModel = vi.fn().mockResolvedValue({ version: 1 });
    const generate = vi.fn().mockResolvedValue(Buffer.from(""));
    const service = new GuestInvoicesService({ buildModel, generate } as never);
    const data = input({ style: { template: "bold" } });
    await service.buildModel(data);
    await service.generatePdf(data);
    expect(buildModel.mock.calls[0]).toEqual(generate.mock.calls[0]);
  });

  it("prints for the supplier's country: its QR scheme and home currency", async () => {
    const sk = await render({ country: "SK" });
    expect(sk.tenant.country).toBe("SK");
    expect(sk.invoice.currency).toBe("EUR");
    const cz = await render({ country: "CZ" });
    expect(cz.tenant.country).toBe("CZ");
    expect(cz.invoice.currency).toBe("CZK");
  });

  it("guesses the country from the document language for an older page", async () => {
    expect((await render({ language: "sk" })).tenant.country).toBe("SK");
    expect((await render({ language: "en" })).tenant.country).toBe("CZ");
    expect((await render({ language: "sk", currency: "USD" })).invoice.currency).toBe("USD");
  });

  describe("a pack country", () => {
    afterEach(() => vi.unstubAllEnvs());

    it("is refused until the deployment opens it", () => {
      vi.stubEnv("EXTRA_COUNTRIES", "DE");
      expect(() => input({ country: "GB" })).toThrow();
      expect(() => input({ country: "XX" })).toThrow();
    });

    it("prints in the pack's currency, with its IDs and no Czech payment symbols", async () => {
      vi.stubEnv("EXTRA_COUNTRIES", "GB,AU");
      const gb = await render({
        country: "gb",
        language: "en",
        supplier: { name: "Hollowbrook Studio Ltd", ico: "01234567", taxIds: { other: "x" } },
      });
      expect(gb.tenant.country).toBe("GB");
      expect(gb.invoice.currency).toBe("GBP");
      expect(gb.invoice.variableSymbol).toBeNull();
      expect(gb.tenant.taxIds).toEqual({ other: "x" });
      const au = await render({ country: "AU", language: "en", supplier: { name: "Wattle Creek Digital Pty Ltd", localAccount: "BSB 000-000" }, note: "Thanks" });
      expect(au.invoice.currency).toBe("AUD");
      expect(au.invoice.noteBelow).toBe("BSB 000-000\n\nThanks");
    });
  });
});
