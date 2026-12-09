import type { ConfigService } from "@nestjs/config";
import { describe, expect, it, vi } from "vitest";
import type { EmailOutboxService } from "./email-outbox.service";
import { EmailService } from "./email.service";

/** Nothing leaves the process: the outbox is a mock and Resend is never configured. */
function setup() {
  const enqueue = vi.fn().mockResolvedValue(undefined);
  const config = { get: () => undefined } as unknown as ConfigService;
  const service = new EmailService(config, { enqueue } as unknown as EmailOutboxService);
  const sent = () => enqueue.mock.calls[0][0] as { subject: string; html: string };
  return { service, sent };
}

const base = {
  to: "client@example.com",
  invoiceNumber: "2026-0001",
  amount: "1815.00 CZK",
  dueDate: new Date("2026-09-15"),
  publicLink: "2026-0001-aZ09bY18cX27",
};
const queue = { tenantId: "tenant-1" };

describe("EmailService invoice e-mail language", () => {
  it("writes Czech by default and the invoice's own language otherwise", async () => {
    const cs = setup();
    await cs.service.sendInvoiceEmail(base, queue);
    expect(cs.sent().subject).toBe("Faktura 2026-0001");
    expect(cs.sent().html).toContain('lang="cs"');

    const sk = setup();
    await sk.service.sendInvoiceEmail({ ...base, language: "sk" }, queue);
    expect(sk.sent().subject).toBe("Faktúra 2026-0001");
    expect(sk.sent().html).toContain("Číslo faktúry");

    const en = setup();
    await en.service.sendInvoiceEmail({ ...base, language: "en" }, queue);
    expect(en.sent().subject).toBe("Invoice 2026-0001");
    expect(en.sent().html).toContain('lang="en"');
    expect(en.sent().html).not.toContain("Splatnost");
  });

  it("reminds in the invoice's language", async () => {
    const { service, sent } = setup();
    await service.sendPaymentReminderEmail({ ...base, language: "en", reminderCount: 1 }, queue);
    expect(sent().subject).toMatch(/^Reminder/);
    expect(sent().html).not.toContain("Upomínka");
  });

  it("writes the other document languages and links them to the English page", async () => {
    const de = setup();
    await de.service.sendInvoiceEmail({ ...base, language: "de" }, queue);
    expect(de.sent().subject).toBe("Rechnung 2026-0001");
    expect(de.sent().html).toContain('lang="de"');
    expect(de.sent().html).toContain("15.09.2026");
    expect(de.sent().html).toMatch(/href="[^"]*\/en\/i\/2026-0001-aZ09bY18cX27"/);

    const bg = setup();
    await bg.service.sendPaymentReminderEmail({ ...base, language: "bg", reminderCount: 2 }, queue);
    expect(bg.sent().subject).toBe("Напомняне: фактура 2026-0001 е с изтекъл срок за плащане");
    expect(bg.sent().html).toContain("напомняне № 2");

    const fr = setup();
    await fr.service.sendInvoiceEmail({ ...base, documentType: "credit_note", language: "fr" }, queue);
    expect(fr.sent().subject).toBe("Avoir 2026-0001");
  });

  it("falls back to English for a language no document speaks", async () => {
    const { service, sent } = setup();
    await service.sendInvoiceEmail({ ...base, language: "ar" }, queue);
    expect(sent().subject).toBe("Invoice 2026-0001");
  });
});

describe("EmailService links and other e-mails", () => {
  it("opens the invoice link in the invoice's language", async () => {
    const { service, sent } = setup();
    await service.sendInvoiceEmail({ ...base, language: "sk" }, queue);
    expect(sent().html).toMatch(/href="[^"]*\/sk\/i\/2026-0001-aZ09bY18cX27"/);
  });

  it("asks for buyer details in the invoice's language", async () => {
    const params = { to: "client@example.com", companyName: "Jan Novák", amount: "1815.00 CZK", url: "https://x.cz/en/d/t" };
    const cs = setup();
    await cs.service.sendBuyerDetailsRequestEmail({ ...params, language: null }, queue);
    expect(cs.sent().subject).toBe("Jan Novák: doplňte prosím své fakturační údaje");
    const en = setup();
    await en.service.sendBuyerDetailsRequestEmail({ ...params, language: "en" }, queue);
    expect(en.sent().html).toContain('lang="en"');
    expect(en.sent().html).not.toContain("fakturační");
  });

  it("names IČO and DIČ only for a Czech or Slovak seller", async () => {
    const params = { to: "client@example.com", companyName: "Birkenfeld", amount: "100.00 EUR", url: "https://x.cz/d/t", language: "cs" };
    const home = setup();
    await home.service.sendBuyerDetailsRequestEmail({ ...params, sellerCountry: "CZ" }, queue);
    expect(home.sent().html).toContain("IČO a DIČ");
    const sk = setup();
    await sk.service.sendBuyerDetailsRequestEmail({ ...params, language: "sk", sellerCountry: "SK" }, queue);
    expect(sk.sent().html).toContain("IČO a DIČ");
    const de = setup();
    await de.service.sendBuyerDetailsRequestEmail({ ...params, sellerCountry: "DE" }, queue);
    expect(de.sent().html).not.toContain("IČO");
    expect(de.sent().html).toContain("identifikační a daňové číslo");
    const deSk = setup();
    await deSk.service.sendBuyerDetailsRequestEmail({ ...params, language: "sk", sellerCountry: "DE" }, queue);
    expect(deSk.sent().html).toContain("identifikačné a daňové číslo");
  });

  it("sends the invitation in the company's language", async () => {
    const { service, sent } = setup();
    await service.sendInvitationEmail(
      { to: "a@b.cz", companyName: "Novák", role: "viewer", acceptUrl: "https://x.cz/sk/invite/t", locale: "sk" },
      queue,
    );
    expect(sent().subject).toBe("Novák vás pozýva do tímu v Billante");
  });
});

describe("EmailService credit note e-mail", () => {
  it("presents a credit note as a correction, not as something to pay", async () => {
    const { service, sent } = setup();
    await service.sendInvoiceEmail({ ...base, amount: "-1815.00 CZK", documentType: "credit_note" }, queue);
    expect(sent().subject).toBe("Opravný daňový doklad 2026-0001");
    expect(sent().html).toContain("snižuje částku původní faktury");
    expect(sent().html).not.toContain("možnosti úhrady");
    expect(sent().html).not.toContain("Splatnost");
    expect(sent().html).toContain("Zobrazit doklad");
  });

  it("uses the Slovak name for a Slovak credit note", async () => {
    const { service, sent } = setup();
    await service.sendInvoiceEmail({ ...base, documentType: "credit_note", language: "sk" }, queue);
    expect(sent().subject).toBe("Dobropis 2026-0001");
  });
});
