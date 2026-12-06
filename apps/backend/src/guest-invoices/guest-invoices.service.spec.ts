import { describe, expect, it, vi } from "vitest";
import { GuestInvoicesService, guestInvoiceSchema } from "./guest-invoices.service";

const input = (over: Record<string, unknown> = {}) =>
  guestInvoiceSchema.parse({
    invoiceNumber: "20260001",
    issueDate: "2026-10-01",
    supplier: { name: "Ján Novák", street: "Hlavná 1", city: "Bratislava", postalCode: "811 01", ico: "12345678" },
    customer: { name: "Odberateľ s.r.o." },
    items: [{ description: "Konzultácia", quantity: 1, unitPrice: 100, vatRate: 23 }],
    ...over,
  });

async function render(over: Record<string, unknown>) {
  const generate = vi.fn().mockResolvedValue(Buffer.from(""));
  await new GuestInvoicesService({ generate } as never).generatePdf(input(over));
  const [invoice, , tenant] = generate.mock.calls[0]!;
  return { invoice, tenant };
}

describe("GuestInvoicesService.generatePdf", () => {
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
});
