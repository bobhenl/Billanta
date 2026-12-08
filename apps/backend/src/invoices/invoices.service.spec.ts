import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from "@nestjs/common";
import { generateDataKey, seal } from "@faktur/cz-compliance";
import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EmailService } from "../email/email.service";
import type { InvoicePdfService } from "./invoice-pdf.service";
import { customerRequiredError, invoiceFileBase, InvoicesService, isOverdue, proformaDeposit, rateAfterEdit, rateModeAfterEdit } from "./invoices.service";

// The sending guard has its own spec; here it always allows the send.
vi.mock("../abuse/sending-guard", () => ({ assertCanSendEmail: vi.fn(async () => undefined), recordEmailSent: vi.fn(async () => undefined) }));

// No network: the ČNB list for any day is the Friday 13 March 2026 one.
const cnb = vi.hoisted(() => ({
  getCnbDay: vi.fn(async () => ({ date: "2026-03-13", rates: new Map([["EUR", { rate: 25.12, country: "EMU", name: "euro" }]]) })),
}));
vi.mock("../exports/cnb-rates", async (orig) => ({ ...(await orig<typeof import("../exports/cnb-rates")>()), getCnbDay: cnb.getCnbDay }));
// ECB publishes 25.2 CZK per euro on Friday 13 March 2026.
const ecb = vi.hoisted(() => ({ getEcbFixing: vi.fn(async () => ({ rate: 25.2, day: "2026-03-13" })) }));
vi.mock("../exports/ecb-rates", async (orig) => ({ ...(await orig<typeof import("../exports/ecb-rates")>()), getEcbFixing: ecb.getEcbFixing }));
// The other official lists: HMRC's March 2026 list quotes 0.85 GBP per euro, Riksbank 11.2 SEK.
const official = vi.hoisted(() => ({
  fetchRateList: vi.fn(async (spec: { id: string }) =>
    spec.id === "hmrc"
      ? { date: "2026-03-01", rows: [{ code: "EUR", perUnit: 0.85, quoted: 0.85, units: 1 }] }
      : spec.id === "riksbank"
        ? { date: "2026-03-13", rows: [{ code: "EUR", perUnit: 11.2, quoted: 11.2, units: 1 }] }
        : null,
  ),
}));
vi.mock("@faktur/cz-compliance", async (orig) => ({ ...(await orig<typeof import("@faktur/cz-compliance")>()), fetchRateList: official.fetchRateList }));

// The plan's document counter has its own SQL; here it allows unless a test says otherwise.
const limits = vi.hoisted(() => ({ countIssuedDocument: vi.fn(async () => undefined) }));
vi.mock("../billing/plan-limits", () => ({ countIssuedDocument: limits.countIssuedDocument }));

type MockEmailService = { sendInvoiceEmail: ReturnType<typeof vi.fn>; sendNow: ReturnType<typeof vi.fn> };
type MockInvoicePdfService = { generate: ReturnType<typeof vi.fn> };

/**
 * Minimal fake of a Drizzle query-builder chain: supports the exact method
 * sequences `InvoicesService.sendInvoice` calls
 * (`.select().from().where().limit()` and `.select().from().where()` with
 * no `.limit()` for the line-items query) without pulling in a real
 * drizzle-orm query builder or a database. The chain object is itself
 * thenable so `await` works whether or not `.limit()` was called.
 */
function makeSelectChain<T>(result: T[]) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const chain: any = {};
  chain.from = vi.fn(() => chain);
  chain.leftJoin = vi.fn(() => chain);
  chain.where = vi.fn(() => chain);
  chain.orderBy = vi.fn(() => chain);
  chain.limit = vi.fn(() => Promise.resolve(result));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  chain.then = (resolve: any, reject?: any) => Promise.resolve(result).then(resolve, reject);
  return chain;
}

function makeUpdateChain<T>(result: T[]) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const chain: any = {};
  chain.set = vi.fn(() => chain);
  chain.where = vi.fn(() => chain);
  chain.returning = vi.fn(() => Promise.resolve(result));
  return chain;
}

function makeInvoice(overrides: Record<string, unknown> = {}) {
  return {
    id: "inv-1",
    tenantId: "tenant-1",
    contactId: "contact-1",
    invoiceNumber: "2026-0001",
    variableSymbol: null,
    issueDate: new Date("2026-09-01"),
    dueDate: new Date("2026-09-15"),
    currency: "CZK",
    status: "issued",
    source: "manual",
    aiConfidenceScore: null,
    issuedByUserId: null,
    issuedAt: new Date("2026-09-01"),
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
    issuePlace: null,
    issuedByName: null,
    customFields: [],
    noteAbove: null,
    noteBelow: null,
    internalNote: null,
    language: "cs",
    reverseCharge: false,
    paidAt: null,
    cancelledAt: null,
    createdAt: new Date("2026-09-01"),
    updatedAt: new Date("2026-09-01"),
    ...overrides,
  };
}

function makeContact(overrides: Record<string, unknown> = {}) {
  return {
    id: "contact-1",
    tenantId: "tenant-1",
    ico: null,
    dic: null,
    legalName: "ACME s.r.o.",
    email: "client@example.com",
    addressStreet: null,
    addressCity: null,
    addressPostalCode: null,
    addressCountry: "CZ",
    aresVerifiedAt: null,
    isVatPayer: null,
    isStarred: false,
    createdAt: new Date("2026-01-01"),
    updatedAt: new Date("2026-01-01"),
    ...overrides,
  };
}

const lineItems = [
  {
    id: "li-1",
    tenantId: "tenant-1",
    invoiceId: "inv-1",
    description: "Consulting",
    quantity: "3",
    unitPrice: "500",
    vatRate: "21",
    sortOrder: 0,
    createdAt: new Date("2026-09-01"),
  },
];

describe("InvoicesService.sendInvoice", () => {
  let emailService: MockEmailService;
  let invoicePdfService: MockInvoicePdfService;
  let service: InvoicesService;

  beforeEach(() => {
    emailService = { sendInvoiceEmail: vi.fn().mockResolvedValue(undefined), sendNow: vi.fn().mockResolvedValue(undefined) };
    invoicePdfService = { generate: vi.fn().mockResolvedValue(Buffer.from("%PDF-fake")) };
    service = new InvoicesService(
      emailService as unknown as EmailService,
      invoicePdfService as unknown as InvoicePdfService,
    );
  });

  it("happy path: emails the invoice's contact and stamps sent_at", async () => {
    const invoice = makeInvoice({ publicKey: "aZ09bY18cX27" });
    const contact = makeContact({ portalToken: "33333333-3333-4333-8333-333333333333", portalKey: "Qw12Er34Ty56" });
    const updated = { ...invoice, sentAt: new Date("2026-09-09T09:00:00Z") };

    const select = vi
      .fn()
      .mockReturnValueOnce(makeSelectChain([invoice]))
      .mockReturnValueOnce(makeSelectChain([contact]))
      .mockReturnValueOnce(makeSelectChain(lineItems))
      // the company's link prefix setting
      .mockReturnValueOnce(makeSelectChain([{ companyName: "Vejtom", publicProfile: {}, invoiceFormPrefs: { publicLinkPrefix: "number" } }]))
      // the plan and referral code for the "made with" line: a free company shows it
      .mockReturnValueOnce(makeSelectChain([{ planEnforced: true, invoiceFormPrefs: {}, referralCode: "AbCd1234" }]));
    const update = vi.fn().mockReturnValue(makeUpdateChain([updated]));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = { select, update } as any;

    const result = await service.sendInvoice(db, "inv-1");

    expect(emailService.sendInvoiceEmail).toHaveBeenCalledWith({
      corrected: false,
      to: "client@example.com",
      invoiceNumber: "2026-0001",
      amount: "1815.00 CZK", // 3 * 500 * 1.21
      dueDate: invoice.dueDate,
      // the readable links, never the bare key or uuid
      publicLink: "2026-0001-aZ09bY18cX27",
      clientPortalLink: "acme-s-r-o-Qw12Er34Ty56",
      language: "cs",
      documentType: "invoice",
      variableSymbol: null,
      // best effort: this fixture has no tenant data to build a QR from
      paymentQr: null,
      credit: {
        label: "Vystaveno v aplikaci Billanta",
        url: expect.stringMatching(/\/cs\?utm_source=invoice&utm_medium=footer&utm_content=email&ref=AbCd1234$/),
      },
    }, expect.objectContaining({ tenantId: invoice.tenantId, db, idempotencyKey: expect.stringMatching(/^invoice:inv-1:\d+$/) }));
    expect(update).toHaveBeenCalled();
    expect(result).toEqual(updated);
  });

  it("throws NotFoundException when the invoice doesn't exist (or isn't visible under RLS)", async () => {
    const select = vi.fn().mockReturnValueOnce(makeSelectChain([]));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = { select, update: vi.fn() } as any;

    await expect(service.sendInvoice(db, "missing")).rejects.toBeInstanceOf(NotFoundException);
    expect(emailService.sendInvoiceEmail).not.toHaveBeenCalled();
  });

  it("throws BadRequestException when the invoice has no contact at all", async () => {
    const invoice = makeInvoice({ contactId: null });
    const select = vi.fn().mockReturnValueOnce(makeSelectChain([invoice]));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = { select, update: vi.fn() } as any;

    await expect(service.sendInvoice(db, "inv-1")).rejects.toBeInstanceOf(BadRequestException);
    expect(emailService.sendInvoiceEmail).not.toHaveBeenCalled();
  });

  it("throws BadRequestException when the contact has no email on file", async () => {
    const invoice = makeInvoice();
    const contact = makeContact({ email: null });
    const select = vi
      .fn()
      .mockReturnValueOnce(makeSelectChain([invoice]))
      .mockReturnValueOnce(makeSelectChain([contact]));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = { select, update: vi.fn() } as any;

    await expect(service.sendInvoice(db, "inv-1")).rejects.toBeInstanceOf(BadRequestException);
    expect(emailService.sendInvoiceEmail).not.toHaveBeenCalled();
  });

  it("refuses to e-mail a contact whose address the user encrypted (409 contact_email_sealed)", async () => {
    const invoice = makeInvoice();
    const contact = makeContact({ legalName: `enc:v1:AAAAAAAAAAAAAAAA:${"Q".repeat(30)}`, email: `enc:v1:AAAAAAAAAAAAAAAA:${"R".repeat(30)}` });
    const select = vi
      .fn()
      .mockReturnValueOnce(makeSelectChain([invoice]))
      .mockReturnValueOnce(makeSelectChain([contact]));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = { select, update: vi.fn() } as any;

    const error = await service.sendInvoice(db, "inv-1").catch((e: Error) => e);
    expect(error).toBeInstanceOf(ConflictException);
    expect((error as Error).message).toBe("contact_email_sealed");
    expect(emailService.sendInvoiceEmail).not.toHaveBeenCalled();
    expect(emailService.sendNow).not.toHaveBeenCalled();
  });

  it("never marks sent_at if queueing the email throws", async () => {
    const invoice = makeInvoice();
    const contact = makeContact();
    const select = vi
      .fn()
      .mockReturnValueOnce(makeSelectChain([invoice]))
      .mockReturnValueOnce(makeSelectChain([contact]))
      .mockReturnValueOnce(makeSelectChain(lineItems))
      .mockReturnValueOnce(makeSelectChain([{ companyName: "Vejtom", publicProfile: {}, invoiceFormPrefs: {} }]))
      .mockReturnValueOnce(makeSelectChain([{ planEnforced: true, invoiceFormPrefs: {}, referralCode: null }]));
    const update = vi.fn();
    emailService.sendInvoiceEmail.mockRejectedValueOnce(new Error("Resend outage"));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = { select, update } as any;

    await expect(service.sendInvoice(db, "inv-1")).rejects.toThrow("Resend outage");
    expect(update).not.toHaveBeenCalled();
  });

  it("asks for the rest after a partial payment, in the invoice's language", async () => {
    const invoice = makeInvoice({ amountPaid: "815.00", language: "sk" });
    const select = vi
      .fn()
      .mockReturnValueOnce(makeSelectChain([invoice]))
      .mockReturnValueOnce(makeSelectChain([makeContact()]))
      .mockReturnValueOnce(makeSelectChain(lineItems))
      .mockReturnValueOnce(makeSelectChain([{ companyName: "Vejtom", publicProfile: {}, invoiceFormPrefs: {} }]))
      .mockReturnValueOnce(makeSelectChain([{ planEnforced: true, invoiceFormPrefs: {}, referralCode: null }]));
    const update = vi.fn().mockReturnValue(makeUpdateChain([invoice]));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = { select, update } as any;

    await service.sendInvoice(db, "inv-1");

    expect(emailService.sendInvoiceEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: "1000.00 CZK", // 1815 − 815
        language: "sk",
        credit: expect.objectContaining({ label: "Vystavené v aplikácii Billanta", url: expect.stringContaining("/sk?") }),
      }),
      expect.anything(),
    );
  });

  // Files a member's browser decrypted for this one e-mail (send-with-files).
  const passed = [{ filename: "uctenka.pdf", content: Buffer.from("%PDF-1.7 decrypted"), contentType: "application/pdf" }];

  it("sends decrypted files straight to the provider, never through the stored outbox", async () => {
    const invoice = makeInvoice();
    const select = vi
      .fn()
      .mockReturnValueOnce(makeSelectChain([invoice]))
      .mockReturnValueOnce(makeSelectChain([makeContact()]))
      .mockReturnValueOnce(makeSelectChain(lineItems))
      .mockReturnValueOnce(makeSelectChain([{ companyName: "Vejtom", publicProfile: {}, invoiceFormPrefs: {} }]))
      .mockReturnValueOnce(makeSelectChain([{ planEnforced: true, invoiceFormPrefs: {}, referralCode: null }]));
    const update = vi.fn().mockReturnValue(makeUpdateChain([invoice]));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = { select, update } as any;

    await service.sendInvoice(db, "inv-1", undefined, "user-1", { extra: passed });

    expect(emailService.sendInvoiceEmail).not.toHaveBeenCalled();
    expect(emailService.sendNow).toHaveBeenCalledWith(expect.objectContaining({ to: "client@example.com" }), expect.objectContaining({ userId: "user-1" }));
  });

  it("sends the browser's PDF and decrypted files in one e-mail at once, even in the wait mode", async () => {
    const invoice = makeInvoice({ noteAbove: await seal(await generateDataKey(), "důvěrné") });
    const select = vi
      .fn()
      .mockReturnValueOnce(makeSelectChain([invoice]))
      .mockReturnValueOnce(makeSelectChain([makeContact()]))
      .mockReturnValueOnce(makeSelectChain(lineItems))
      // Důvěrný režim set to "wait for the PDF" and PDFs attached: without the browser's PDF the e-mail would wait.
      .mockReturnValue(
        makeSelectChain([{ mode: "wait", emailPrefs: { attachPdf: true }, companyName: "Vejtom", publicProfile: {}, invoiceFormPrefs: {}, planEnforced: true, referralCode: null }]),
      );
    const insert = vi.fn();
    const update = vi.fn().mockReturnValue(makeUpdateChain([invoice]));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = { select, update, insert } as any;

    const result = await service.sendInvoice(db, "inv-1", undefined, "user-1", { pdf: Buffer.from("%PDF-1.3 sealed"), extra: passed });

    expect(result).not.toHaveProperty("vaultEmail");
    expect(insert).not.toHaveBeenCalled();
    expect(emailService.sendInvoiceEmail).not.toHaveBeenCalled();
    const [email] = emailService.sendNow.mock.calls[0]!;
    expect((email as { attachments: { filename: string }[] }).attachments.map((a) => a.filename)).toEqual([expect.stringMatching(/\.pdf$/), "uctenka.pdf"]);
  });

  it("refuses decrypted files when the e-mail would wait for a browser, so they are never queued", async () => {
    const invoice = makeInvoice({ noteAbove: await seal(await generateDataKey(), "důvěrné") });
    const select = vi
      .fn()
      .mockReturnValueOnce(makeSelectChain([invoice]))
      .mockReturnValueOnce(makeSelectChain([makeContact()]))
      .mockReturnValueOnce(makeSelectChain(lineItems))
      // Důvěrný režim set to "wait for the PDF", and the company attaches PDFs
      .mockReturnValueOnce(makeSelectChain([{ mode: "wait" }]))
      .mockReturnValueOnce(makeSelectChain([{ emailPrefs: { attachPdf: true } }]));
    const insert = vi.fn();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = { select, update: vi.fn(), insert } as any;

    await expect(service.sendInvoice(db, "inv-1", "tenant-1", "user-1", { extra: passed })).rejects.toThrow("pass_files_waiting");
    expect(insert).not.toHaveBeenCalled();
    expect(emailService.sendNow).not.toHaveBeenCalled();
    expect(emailService.sendInvoiceEmail).not.toHaveBeenCalled();
  });
});

describe("InvoicesService.sendReminder", () => {
  it("refuses to chase a credit note or a quote for payment", async () => {
    const emailService = { sendPaymentReminderEmail: vi.fn() };
    const service = new InvoicesService(emailService as unknown as EmailService, { generate: vi.fn() } as unknown as InvoicePdfService);
    for (const documentType of ["credit_note", "quote"]) {
      const select = vi.fn().mockReturnValueOnce(makeSelectChain([makeInvoice({ documentType, dueDate: new Date("2020-01-01") })]));
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await expect(service.sendReminder({ select } as any, "inv-1")).rejects.toThrow("not_remindable");
    }
    expect(emailService.sendPaymentReminderEmail).not.toHaveBeenCalled();
  });
});

describe("isOverdue", () => {
  const past = new Date("2020-01-01");
  it("is true for an issued invoice or proforma past due, never for a credit note or quote", () => {
    expect(isOverdue({ status: "issued", documentType: "invoice", dueDate: past })).toBe(true);
    expect(isOverdue({ status: "issued", documentType: "proforma", dueDate: past })).toBe(true);
    expect(isOverdue({ status: "issued", documentType: "credit_note", dueDate: past })).toBe(false);
    expect(isOverdue({ status: "issued", documentType: "quote", dueDate: past })).toBe(false);
  });
});

describe("proformaDeposit", () => {
  it("is what a paid proforma covered on its final invoice, and zero otherwise", () => {
    expect(proformaDeposit({ documentType: "invoice", amountPaid: "1815.00" }, { documentType: "proforma", status: "paid" })).toBe(1815);
    // an unpaid proforma, a payment on a plain invoice, a credit note
    expect(proformaDeposit({ documentType: "invoice", amountPaid: "1815.00" }, { documentType: "proforma", status: "issued" })).toBe(0);
    expect(proformaDeposit({ documentType: "invoice", amountPaid: "1815.00" }, null)).toBe(0);
    expect(proformaDeposit({ documentType: "credit_note", amountPaid: "100" }, { documentType: "proforma", status: "paid" })).toBe(0);
  });
});

/** Minimal fake of `.insert().values().onConflictDoUpdate().returning()`, as `allocateNextInvoiceSequence` calls it. */
function makeSequenceInsertChain(lastNumber: number) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const chain: any = {};
  chain.values = vi.fn(() => chain);
  chain.onConflictDoUpdate = vi.fn(() => chain);
  chain.returning = vi.fn(() => Promise.resolve([{ lastNumber }]));
  return chain;
}

describe("InvoicesService.issue", () => {
  let emailService: MockEmailService;
  let invoicePdfService: MockInvoicePdfService;
  let service: InvoicesService;

  beforeEach(() => {
    emailService = { sendInvoiceEmail: vi.fn().mockResolvedValue(undefined), sendNow: vi.fn().mockResolvedValue(undefined) };
    invoicePdfService = { generate: vi.fn().mockResolvedValue(Buffer.from("%PDF-fake")) };
    service = new InvoicesService(
      emailService as unknown as EmailService,
      invoicePdfService as unknown as InvoicePdfService,
    );
  });

  const issuableInvoice = () =>
    makeInvoice({ status: "draft", invoiceNumber: null, issuedAt: null, issuedByUserId: null });

  it("happy path: allocates a sequential number and flips status -> issued", async () => {
    const invoice = issuableInvoice();
    const updated = { ...invoice, status: "issued", invoiceNumber: "2026-0001" };

    const select = vi
      .fn(() => makeSelectChain([])) // then: no tenant / contact row to snapshot
      .mockReturnValueOnce(makeSelectChain([invoice])) // load invoice
      .mockReturnValueOnce(makeSelectChain(lineItems)) // load line items
      .mockReturnValueOnce(makeSelectChain([])) // parties: tenant, contact; rate settings
      .mockReturnValueOnce(makeSelectChain([]))
      .mockReturnValueOnce(makeSelectChain([]))
      .mockReturnValueOnce(makeSelectChain([{ numberFormats: null }])) // tenant's number formats
      .mockReturnValueOnce(makeSelectChain([])); // number not taken yet
    const insert = vi.fn().mockReturnValue(makeSequenceInsertChain(1));
    const update = vi.fn().mockReturnValue(makeUpdateChain([updated]));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = { select, insert, update } as any;

    const result = await service.issue(db, "tenant-1", "inv-1", "user-1");

    expect(result).toEqual(updated);
    expect(update).toHaveBeenCalled();
    const setArg = (update.mock.results[0]!.value.set as ReturnType<typeof vi.fn>).mock.calls[0]![0];
    expect(setArg).toMatchObject({
      invoiceNumber: "2026-0001",
      variableSymbol: "20260001",
      status: "issued",
      issuedByUserId: "user-1",
    });
    expect(setArg.issuedAt).toBeInstanceOf(Date);
  });

  it("numbers in the company's own pattern, per month, skipping a number that already exists", async () => {
    // Issue date 2026-09-01 → the September 2026 counter; 1/09/2026 was imported, so 2/09/2026.
    const invoice = issuableInvoice();
    const updated = { ...invoice, status: "issued", invoiceNumber: "2/09/2026" };
    const select = vi
      .fn(() => makeSelectChain([]))
      .mockReturnValueOnce(makeSelectChain([invoice]))
      .mockReturnValueOnce(makeSelectChain(lineItems))
      .mockReturnValueOnce(makeSelectChain([])) // parties: tenant, contact; rate settings
      .mockReturnValueOnce(makeSelectChain([]))
      .mockReturnValueOnce(makeSelectChain([]))
      .mockReturnValueOnce(makeSelectChain([{ numberFormats: { invoice: "{N}/{MM}/{YYYY}" } }]))
      .mockReturnValueOnce(makeSelectChain([{ id: "imported" }])) // 1/09/2026 taken
      .mockReturnValueOnce(makeSelectChain([])); // 2/09/2026 free
    let last = 0;
    const chains: ReturnType<typeof makeSequenceInsertChain>[] = [];
    const insert = vi.fn(() => {
      const chain = makeSequenceInsertChain(++last);
      chains.push(chain);
      return chain;
    });
    const update = vi.fn().mockReturnValue(makeUpdateChain([updated]));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = { select, insert, update } as any;

    await service.issue(db, "tenant-1", "inv-1", "user-1");

    expect(insert).toHaveBeenCalledTimes(2);
    expect(chains[0]!.values).toHaveBeenCalledWith({ tenantId: "tenant-1", series: "", year: 2026, month: 9, lastNumber: 1 });
    const setArg = (update.mock.results[0]!.value.set as ReturnType<typeof vi.fn>).mock.calls[0]![0];
    expect(setArg).toMatchObject({ invoiceNumber: "2/09/2026", variableSymbol: "2092026" });
  });

  it("counts the issued document against the plan", async () => {
    limits.countIssuedDocument.mockClear();
    const invoice = issuableInvoice();
    const select = vi
      .fn(() => makeSelectChain([]))
      .mockReturnValueOnce(makeSelectChain([invoice]))
      .mockReturnValueOnce(makeSelectChain(lineItems))
      .mockReturnValueOnce(makeSelectChain([])) // parties: tenant, contact; rate settings
      .mockReturnValueOnce(makeSelectChain([]))
      .mockReturnValueOnce(makeSelectChain([]))
      .mockReturnValueOnce(makeSelectChain([{ numberFormats: null }]))
      .mockReturnValueOnce(makeSelectChain([]));
    const update = vi.fn().mockReturnValue(makeUpdateChain([{ ...invoice, status: "issued" }]));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = { select, insert: vi.fn().mockReturnValue(makeSequenceInsertChain(1)), update } as any;

    await service.issue(db, "tenant-1", "inv-1", "user-1");

    expect(limits.countIssuedDocument).toHaveBeenCalledWith(db, "tenant-1", expect.any(Date));
  });

  it("stops at the plan's document limit before a number is taken", async () => {
    const refusal = new ForbiddenException({ error: "plan_required", feature: "documents", plan: "start", limit: 10 });
    limits.countIssuedDocument.mockRejectedValueOnce(refusal);
    const select = vi
      .fn(() => makeSelectChain([]))
      .mockReturnValueOnce(makeSelectChain([issuableInvoice()]))
      .mockReturnValueOnce(makeSelectChain(lineItems));
    const insert = vi.fn();
    const update = vi.fn();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = { select, insert, update } as any;

    await expect(service.issue(db, "tenant-1", "inv-1", "user-1")).rejects.toBe(refusal);
    expect(insert).not.toHaveBeenCalled(); // no number allocated, so no gap in the series
    expect(update).not.toHaveBeenCalled();
  });

  it("refuses a pack company's invoice that lacks a mandatory item, before a number is taken", async () => {
    // A fictitious German company without USt-IdNr. or Steuernummer (§ 14 Abs. 4 Nr. 2 UStG).
    const deTenant = { ...liveTenant, country: "DE", addressCountry: "DE", dic: null, taxIds: null, vatStatus: "payer" };
    const select = vi
      .fn(() => makeSelectChain([]))
      .mockReturnValueOnce(makeSelectChain([{ ...issuableInvoice(), currency: "EUR" }]))
      .mockReturnValueOnce(makeSelectChain(lineItems))
      .mockReturnValueOnce(makeSelectChain([deTenant]))
      .mockReturnValueOnce(makeSelectChain([makeContact({ addressStreet: "Testallee 3", addressCity: "Köln", addressCountry: "DE" })]));
    const insert = vi.fn();
    const update = vi.fn();
    limits.countIssuedDocument.mockClear();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = { select, insert, update } as any;

    const error = await service.issue(db, "tenant-1", "inv-1", "user-1").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BadRequestException);
    expect((error as BadRequestException).getResponse()).toMatchObject({ error: "invoice_requirements_missing" });
    expect(insert).not.toHaveBeenCalled(); // no number allocated, so no gap in the series
    expect(update).not.toHaveBeenCalled();
    expect(limits.countIssuedDocument).not.toHaveBeenCalled();
  });

  it("rejects issuing an already-issued invoice (400), without touching the sequence or the row", async () => {
    const invoice = makeInvoice({ status: "issued" });
    const select = vi.fn().mockReturnValueOnce(makeSelectChain([invoice]));
    const insert = vi.fn();
    const update = vi.fn();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = { select, insert, update } as any;

    await expect(service.issue(db, "tenant-1", "inv-1", "user-1")).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(insert).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it("refuses a payout draft the platform self-bills, before a number is taken", async () => {
    const select = vi
      .fn(() => makeSelectChain([]))
      .mockReturnValueOnce(makeSelectChain([{ ...issuableInvoice(), source: "import" }]))
      .mockReturnValueOnce(makeSelectChain([{ id: "row-1" }])); // linked self-billed payout row
    const insert = vi.fn();
    const update = vi.fn();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = { select, insert, update } as any;

    await expect(service.issue(db, "tenant-1", "inv-1", "user-1")).rejects.toThrow("self_billed_by_platform");
    expect(insert).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it("rejects issuing an already-paid invoice (400)", async () => {
    const invoice = makeInvoice({ status: "paid" });
    const select = vi.fn().mockReturnValueOnce(makeSelectChain([invoice]));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = { select, insert: vi.fn(), update: vi.fn() } as any;

    await expect(service.issue(db, "tenant-1", "inv-1", "user-1")).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it("rejects issuing a cancelled invoice (400)", async () => {
    const invoice = makeInvoice({ status: "cancelled" });
    const select = vi.fn().mockReturnValueOnce(makeSelectChain([invoice]));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = { select, insert: vi.fn(), update: vi.fn() } as any;

    await expect(service.issue(db, "tenant-1", "inv-1", "user-1")).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it("throws NotFoundException when the invoice doesn't exist", async () => {
    const select = vi.fn().mockReturnValueOnce(makeSelectChain([]));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = { select, insert: vi.fn(), update: vi.fn() } as any;

    await expect(service.issue(db, "tenant-1", "missing", "user-1")).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it("rejects when the invoice has no contact assigned", async () => {
    const invoice = { ...issuableInvoice(), contactId: null };
    const select = vi.fn().mockReturnValueOnce(makeSelectChain([invoice]));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = { select, insert: vi.fn(), update: vi.fn() } as any;

    await expect(service.issue(db, "tenant-1", "inv-1", "user-1")).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it("rejects when the invoice has no due date set", async () => {
    const invoice = { ...issuableInvoice(), dueDate: null };
    const select = vi.fn().mockReturnValueOnce(makeSelectChain([invoice]));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = { select, insert: vi.fn(), update: vi.fn() } as any;

    await expect(service.issue(db, "tenant-1", "inv-1", "user-1")).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it("rejects when the invoice has no line items", async () => {
    const invoice = issuableInvoice();
    const select = vi
      .fn()
      .mockReturnValueOnce(makeSelectChain([invoice]))
      .mockReturnValueOnce(makeSelectChain([])); // no line items
    const insert = vi.fn();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = { select, insert, update: vi.fn() } as any;

    await expect(service.issue(db, "tenant-1", "inv-1", "user-1")).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(insert).not.toHaveBeenCalled();
  });

  it("sets aiDraftReviewedAt for an AI-sourced draft that hadn't been reviewed yet", async () => {
    const invoice = { ...issuableInvoice(), source: "ai_telegram" as const, aiDraftReviewedAt: null };
    const updated = { ...invoice, status: "issued", invoiceNumber: "2026-0001" };

    const select = vi
      .fn(() => makeSelectChain([]))
      .mockReturnValueOnce(makeSelectChain([invoice]))
      .mockReturnValueOnce(makeSelectChain(lineItems))
      .mockReturnValueOnce(makeSelectChain([])) // parties: tenant, contact; rate settings
      .mockReturnValueOnce(makeSelectChain([]))
      .mockReturnValueOnce(makeSelectChain([]))
      .mockReturnValueOnce(makeSelectChain([{ numberFormats: null }]))
      .mockReturnValueOnce(makeSelectChain([]));
    const insert = vi.fn().mockReturnValue(makeSequenceInsertChain(1));
    const update = vi.fn().mockReturnValue(makeUpdateChain([updated]));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = { select, insert, update } as any;

    await service.issue(db, "tenant-1", "inv-1", "user-1");

    const setArg = (update.mock.results[0]!.value.set as ReturnType<typeof vi.fn>).mock.calls[0]![0];
    expect(setArg.aiDraftReviewedAt).toBeInstanceOf(Date);
  });
});

describe("InvoicesService.issue – exchange rate mode", () => {
  let service: InvoicesService;
  beforeEach(() => {
    cnb.getCnbDay.mockClear();
    service = new InvoicesService({ sendInvoiceEmail: vi.fn() } as unknown as EmailService, { generate: vi.fn() } as unknown as InvoicePdfService);
  });

  /** Issues a EUR draft (DUZP Saturday 14 March 2026) for a company with these prefs and VAT status; returns what was written. */
  async function issueEur(prefs: Record<string, unknown>, vatStatus: string, over: Record<string, unknown> = {}, items: unknown[] = lineItems, country = "CZ") {
    const invoice = makeInvoice({
      status: "draft",
      invoiceNumber: null,
      issuedAt: null,
      currency: "EUR",
      exchangeRate: null,
      taxableSupplyDate: new Date("2026-03-14T10:00:00Z"),
      ...over,
    });
    const select = vi
      .fn(() => makeSelectChain([]))
      .mockReturnValueOnce(makeSelectChain([invoice]))
      .mockReturnValueOnce(makeSelectChain(items))
      .mockReturnValueOnce(makeSelectChain([])) // snapshot: tenant
      .mockReturnValueOnce(makeSelectChain([])) // snapshot: contact
      .mockReturnValueOnce(makeSelectChain([{ invoiceFormPrefs: prefs, vatStatus, country }])) // rate settings
      .mockReturnValueOnce(makeSelectChain([{ numberFormats: null }]))
      .mockReturnValueOnce(makeSelectChain([])); // number free
    const update = vi.fn().mockReturnValue(makeUpdateChain([invoice]));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = { select, insert: vi.fn().mockReturnValue(makeSequenceInsertChain(1)), update } as any;
    await service.issue(db, "tenant-1", "inv-1", "user-1");
    return (update.mock.results[0]!.value.set as ReturnType<typeof vi.fn>).mock.calls[0]![0];
  }

  const noVat = [{ ...lineItems[0]!, vatRate: null }];

  it("daily ČNB: stores the rate and the day of the list ČNB published for the DUZP", async () => {
    const set = await issueEur({}, "payer");
    expect(set).toMatchObject({ exchangeRate: "25.1200000000", exchangeRateMode: "cnb_daily", exchangeRateDate: "2026-03-13" });
    expect(cnb.getCnbDay).toHaveBeenCalledWith(new Date("2026-03-14T10:00:00Z"));
  });

  it("the old annual setting: the invoice still gets the daily ČNB rate", async () => {
    const set = await issueEur({ exchangeRateMode: "annual", annualRates: [{ year: 2026, currency: "EUR", rate: 24.6 }] }, "payer");
    expect(set).toMatchObject({ exchangeRate: "25.1200000000", exchangeRateMode: "cnb_daily", exchangeRateDate: "2026-03-13" });
  });

  it("annual reports never change what the invoice prints", async () => {
    const set = await issueEur({ exchangeRateMode: "cnb_daily", reportRateMode: "annual", annualRates: [{ year: 2026, currency: "EUR", rate: 24.6 }] }, "payer");
    expect(set).toMatchObject({ exchangeRate: "25.1200000000", exchangeRateMode: "cnb_daily" });
  });

  it("none: hidden for a non-payer, the rate is still kept for reports", async () => {
    const set = await issueEur({ exchangeRateMode: "none" }, "non_payer", {}, noVat);
    expect(set).toMatchObject({ exchangeRate: "25.1200000000", exchangeRateMode: "none" });
  });

  it("none is ignored for a VAT payer", async () => {
    const set = await issueEur({ exchangeRateMode: "none" }, "payer", {}, noVat);
    expect(set.exchangeRateMode).toBe("cnb_daily");
  });

  it("a rate typed on the draft is kept and labelled as a plain rate", async () => {
    const set = await issueEur({}, "payer", { exchangeRate: "25.500000" });
    expect(set).toMatchObject({ exchangeRate: "25.500000", exchangeRateMode: "manual", exchangeRateDate: null });
  });

  it("a rate loaded with 'Načíst z ČNB' is stored as the ČNB rate of its day, not as a typed one", async () => {
    const set = await issueEur({}, "payer", { exchangeRate: "25.120000" });
    expect(set).toMatchObject({ exchangeRate: "25.1200000000", exchangeRateMode: "cnb_daily", exchangeRateDate: "2026-03-13" });
  });

  it("a Slovak company stores the ECB rate in EUR per unit, never ČNB", async () => {
    const set = await issueEur({ exchangeRateMode: "annual", annualRates: [{ year: 2026, currency: "CZK", rate: 0.04 }] }, "payer", { currency: "CZK" }, lineItems, "SK");
    expect(set).toMatchObject({ exchangeRate: (1 / 25.2).toFixed(10), exchangeRateMode: "ecb_daily", exchangeRateDate: "2026-03-13" });
    expect(cnb.getCnbDay).not.toHaveBeenCalled();
  });

  it("a British company stores HMRC's monthly rate, never ČNB", async () => {
    const set = await issueEur({}, "payer", {}, lineItems, "GB");
    expect(set).toMatchObject({ exchangeRate: (0.85).toFixed(10), exchangeRateMode: "hmrc_monthly", exchangeRateDate: "2026-03-01" });
    expect(cnb.getCnbDay).not.toHaveBeenCalled();
  });

  it("a Swedish company stores the Riksbank rate", async () => {
    const set = await issueEur({}, "payer", {}, lineItems, "SE");
    expect(set).toMatchObject({ exchangeRate: (11.2).toFixed(10), exchangeRateMode: "riksbank_daily", exchangeRateDate: "2026-03-13" });
  });

  it("a Slovak company's EUR invoice needs no rate", async () => {
    const set = await issueEur({}, "payer", {}, lineItems, "SK");
    expect(set).toMatchObject({ exchangeRate: null, exchangeRateMode: null, exchangeRateDate: null });
  });
});

describe("customerRequiredError", () => {
  it("lets a draft be saved without a customer", () => {
    expect(customerRequiredError("save_draft", null)).toBeNull();
    expect(customerRequiredError("save_draft", undefined)).toBeNull();
  });
  it("needs a customer to issue, and an issued document keeps one", () => {
    expect(customerRequiredError("issue", null)).toMatch(/no contact/);
    expect(customerRequiredError("edit_issued", null)).toMatch(/keep its customer/);
    expect(customerRequiredError("issue", "contact-1")).toBeNull();
    expect(customerRequiredError("edit_issued", "contact-1")).toBeNull();
  });
});

describe("InvoicesService – drafts without a customer", () => {
  let service: InvoicesService;
  beforeEach(() => {
    service = new InvoicesService({ sendInvoiceEmail: vi.fn() } as unknown as EmailService, { generate: vi.fn() } as unknown as InvoicePdfService);
  });

  it("create() saves a draft with no contact and never looks one up", async () => {
    const values = vi.fn(() => ({ returning: vi.fn(async () => [{ id: "inv-1", tenantId: "tenant-1", invoiceNumber: null, documentType: "invoice" }]) }));
    const insert = vi.fn(() => ({ values }));
    const select = vi.fn();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = { insert, select, update: vi.fn() } as any;
    await service.create(db, "tenant-1", {
      document_type: "invoice",
      contact_id: null,
      currency: "CZK",
      language: "cs",
      line_items: [{ description: "Kurz", quantity: 1, unit_price: 100, vat_rate: null }],
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);
    expect(select).not.toHaveBeenCalled();
    expect((values.mock.calls[0] as unknown[])[0]).toMatchObject({ contactId: null, status: "draft" });
  });

  const createWith = async (dto: Record<string, unknown>, contact: Record<string, unknown>) => {
    const values = vi.fn(() => ({ returning: vi.fn(async () => [{ id: "inv-1", tenantId: "tenant-1", invoiceNumber: null, documentType: "invoice" }]) }));
    const select = vi.fn(() => makeSelectChain([contact]));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = { insert: vi.fn(() => ({ values })), select, update: vi.fn() } as any;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await service.create(db, "tenant-1", { document_type: "invoice", currency: "CZK", line_items: [{ description: "Kurz", quantity: 1, unit_price: 100 }], ...dto } as any);
    return (values.mock.calls[0] as unknown[])[0] as Record<string, unknown>;
  };

  it("create() starts a draft in the company's own currency and language when the caller leaves them out", async () => {
    const values = vi.fn(() => ({ returning: vi.fn(async () => [{ id: "inv-1", tenantId: "tenant-1", invoiceNumber: null, documentType: "invoice" }]) }));
    const draft = async (tenant: Record<string, unknown>, dto: Record<string, unknown> = {}) => {
      values.mockClear();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const db = { insert: vi.fn(() => ({ values })), select: vi.fn(() => makeSelectChain([tenant])), update: vi.fn() } as any;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await service.create(db, "tenant-1", { document_type: "invoice", contact_id: null, line_items: [{ description: "Kurz", quantity: 1, unit_price: 100 }], ...dto } as any);
      return (values.mock.calls[0] as unknown[])[0] as Record<string, unknown>;
    };
    expect(await draft({ country: "SK", defaultLocale: "sk" })).toMatchObject({ currency: "EUR", language: "sk" });
    expect(await draft({ country: "PL", defaultLocale: "pl" })).toMatchObject({ currency: "PLN", language: "pl" });
    expect(await draft({ country: "CZ", defaultLocale: "cs" })).toMatchObject({ currency: "CZK", language: "cs" });
    // What the caller sends wins.
    expect(await draft({ country: "SK", defaultLocale: "sk" }, { currency: "usd", language: "en" })).toMatchObject({ currency: "USD", language: "en" });
    expect(await draft({ country: "SK", defaultLocale: "sk" }, { currency: "usd" })).toMatchObject({ currency: "USD", language: "sk" });
  });

  it("create() prefills the customer's contact person unless the request says otherwise", async () => {
    const contact = { id: "contact-1", contactPerson: "Jana Nováková" };
    expect(await createWith({ contact_id: "contact-1" }, contact)).toMatchObject({ buyerContactPerson: "Jana Nováková" });
    expect(await createWith({ contact_id: "contact-1", buyer_contact_person: "Petr Malý" }, contact)).toMatchObject({ buyerContactPerson: "Petr Malý" });
    expect(await createWith({ contact_id: "contact-1", buyer_contact_person: "" }, contact)).toMatchObject({ buyerContactPerson: null });
  });

  const updateWith = async (invoice: Record<string, unknown>, dto: Record<string, unknown>, contact: Record<string, unknown> = {}) => {
    const select = vi.fn(() => makeSelectChain([contact])).mockReturnValueOnce(makeSelectChain([invoice]));
    const update = vi.fn().mockReturnValue(makeUpdateChain([invoice]));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = { select, update, insert: vi.fn(() => ({ values: vi.fn() })) } as any;
    await service.update(db, "tenant-1", "inv-1", dto as never);
    return (update.mock.results[0]!.value.set as ReturnType<typeof vi.fn>).mock.calls[0]![0] as Record<string, unknown>;
  };

  it("update() takes the new customer's contact person when the customer changes, and leaves it alone otherwise", async () => {
    const draft = makeInvoice({ status: "draft", invoiceNumber: null, buyerContactPerson: "Starý Kontakt" });
    expect(await updateWith(draft, { contact_id: "contact-2" }, { id: "contact-2", contactPerson: "Nový Kontakt" })).toMatchObject({
      buyerContactPerson: "Nový Kontakt",
    });
    expect(await updateWith(draft, { contact_id: "contact-2", buyer_contact_person: "Ručně" }, { id: "contact-2", contactPerson: "Nový Kontakt" })).toMatchObject({
      buyerContactPerson: "Ručně",
    });
    expect(await updateWith(draft, { contact_id: "contact-1", note_below: "díky" }, { id: "contact-1", contactPerson: "Nový Kontakt" })).not.toHaveProperty(
      "buyerContactPerson",
    );
  });

  it("update() refuses to remove the customer from an issued document", async () => {
    const select = vi.fn().mockReturnValueOnce(makeSelectChain([makeInvoice({ status: "issued" })]));
    const update = vi.fn();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = { select, update } as any;
    await expect(service.update(db, "tenant-1", "inv-1", { contact_id: null, edit_reason: "oprava" })).rejects.toBeInstanceOf(BadRequestException);
    expect(update).not.toHaveBeenCalled();
  });
});

describe("rateAfterEdit", () => {
  const issued = { currency: "EUR", exchangeRate: "24.900000", exchangeRateMode: "cnb_daily" as const, taxableSupplyDate: new Date("2026-03-14T10:00:00Z"), issueDate: new Date("2026-03-16T10:00:00Z") };
  it("a rate reloaded from ČNB on an issued document stays a ČNB rate, with its list day", async () => {
    expect(await rateAfterEdit(issued, { exchangeRate: "25.120000" })).toEqual({ exchangeRate: "25.120000", exchangeRateMode: "cnb_daily", exchangeRateDate: "2026-03-13" });
  });
  it("any other new rate is a plain rate", async () => {
    expect(await rateAfterEdit(issued, { exchangeRate: "25.500000" })).toEqual({ exchangeRateMode: "manual", exchangeRateDate: null });
  });
});

describe("rateModeAfterEdit", () => {
  it("a changed rate on an issued document becomes a plain rate", () => {
    expect(rateModeAfterEdit({ exchangeRate: "25.1200000000", exchangeRateMode: "cnb_daily" }, { exchangeRate: "25.500000" })).toEqual({
      exchangeRateMode: "manual",
      exchangeRateDate: null,
    });
  });
  it("leaves the mode alone when the rate is unchanged, not sent, or the conversion is hidden", () => {
    expect(rateModeAfterEdit({ exchangeRate: "25.1200000000", exchangeRateMode: "cnb_daily" }, { exchangeRate: "25.12" })).toEqual({});
    expect(rateModeAfterEdit({ exchangeRate: "25.1200000000", exchangeRateMode: "annual" }, {})).toEqual({});
    expect(rateModeAfterEdit({ exchangeRate: "25.1200000000", exchangeRateMode: "none" }, { exchangeRate: "26.000000" })).toEqual({});
  });
});

const liveTenant = {
  id: "tenant-1",
  companyName: "Firma",
  legalName: "Firma s.r.o.",
  ico: "12345678",
  dic: "CZ12345678",
  dicVatPayer: true,
  addressStreet: "Nová 2",
  addressCity: "Brno",
  addressPostalCode: "602 00",
  addressCountry: "CZ",
  registryNote: null,
  email: "f@firma.cz",
  phone: null,
  website: null,
  bankAccountNumber: "1000",
  bankAccountBankCode: "0100",
  bankAccountIban: null,
  bankAccountSwift: null,
  numberFormats: null,
};

describe("InvoicesService – supplier and buyer as on the issue date", () => {
  let invoicePdfService: MockInvoicePdfService;
  let service: InvoicesService;

  beforeEach(() => {
    invoicePdfService = { generate: vi.fn().mockResolvedValue(Buffer.from("%PDF-fake")) };
    service = new InvoicesService({} as EmailService, invoicePdfService as unknown as InvoicePdfService);
  });

  it("issue() stores both parties, with the bank account the document is paid to", async () => {
    const invoice = makeInvoice({ status: "draft", invoiceNumber: null, issuedAt: null, bankAccountId: null });
    const contact = makeContact({ ico: "87654321", addressStreet: "Jiná 5" });
    const account = { id: "acc-1", tenantId: "tenant-1", currency: "CZK", accountNumber: "2000", bankCode: "0800", iban: null, swift: null, sortOrder: 0 };
    const select = vi
      .fn(() => makeSelectChain([]))
      .mockReturnValueOnce(makeSelectChain([invoice]))
      .mockReturnValueOnce(makeSelectChain(lineItems))
      .mockReturnValueOnce(makeSelectChain([liveTenant]))
      .mockReturnValueOnce(makeSelectChain([contact]))
      .mockReturnValueOnce(makeSelectChain([account]))
      .mockReturnValueOnce(makeSelectChain([])) // rate settings
      .mockReturnValueOnce(makeSelectChain([{ numberFormats: null }]))
      .mockReturnValueOnce(makeSelectChain([])); // number free
    const update = vi.fn().mockReturnValue(makeUpdateChain([invoice]));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = { select, insert: vi.fn().mockReturnValue(makeSequenceInsertChain(1)), update } as any;

    await service.issue(db, "tenant-1", "inv-1", "user-1");

    const setArg = (update.mock.results[0]!.value.set as ReturnType<typeof vi.fn>).mock.calls[0]![0];
    expect(setArg.sellerSnapshot).toMatchObject({
      legalName: "Firma s.r.o.",
      dic: "CZ12345678",
      addressStreet: "Nová 2",
      bankAccountNumber: "2000",
      bankAccountBankCode: "0800",
      source: "issue",
    });
    expect(setArg.buyerSnapshot).toMatchObject({ legalName: "ACME s.r.o.", ico: "87654321", addressStreet: "Jiná 5", source: "issue" });
  });

  const pdfFor = async (invoice: ReturnType<typeof makeInvoice>) => {
    const select = vi
      .fn(() => makeSelectChain([]))
      .mockReturnValueOnce(makeSelectChain([invoice]))
      .mockReturnValueOnce(makeSelectChain([makeContact({ legalName: "ACME nově", ico: "11111111" })]))
      .mockReturnValueOnce(makeSelectChain([liveTenant]))
      .mockReturnValueOnce(makeSelectChain(lineItems));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await service.generateInvoicePdf({ select } as any, "tenant-1", "inv-1");
    const [, contact, tenant] = invoicePdfService.generate.mock.calls[0]!;
    return { contact, tenant };
  };

  it("prints the snapshot taken at issue, not today's details", async () => {
    const { contact, tenant } = await pdfFor(
      makeInvoice({
        sellerSnapshot: { legalName: "Firma v.o.s.", dic: null, addressStreet: "Stará 1", bankAccountNumber: "999" },
        buyerSnapshot: { legalName: "ACME tehdy", ico: "22222222" },
      }),
    );
    expect(tenant).toMatchObject({ legalName: "Firma v.o.s.", dic: null, addressStreet: "Stará 1", bankAccountNumber: "999", addressCity: "Brno" });
    expect(contact).toMatchObject({ legalName: "ACME tehdy", ico: "22222222" });
  });

  it("an edit of an issued document keeps its snapshot unless the customer or the account changes", async () => {
    const snap = { legalName: "Firma v.o.s.", bankAccountNumber: "999", bankAccountBankCode: "0300" };
    const invoice = makeInvoice({ sellerSnapshot: snap, buyerSnapshot: { legalName: "ACME tehdy" }, bankAccountId: null }) as never;
    const edit = (values: Record<string, unknown>, select = vi.fn(() => makeSelectChain([]))) =>
      (service as unknown as { snapshotAfterEdit: (...a: unknown[]) => Promise<unknown[]> }).snapshotAfterEdit({ select }, "tenant-1", invoice, values);

    const kept: Record<string, unknown> = { noteBelow: "díky", dueDate: new Date("2026-10-01") };
    const select = vi.fn(() => makeSelectChain([]));
    expect(await edit(kept, select)).toEqual([]);
    expect(select).not.toHaveBeenCalled();
    expect(kept).not.toHaveProperty("sellerSnapshot");
    expect(kept).not.toHaveProperty("buyerSnapshot");

    const other: Record<string, unknown> = { contactId: "contact-2" };
    await edit(other, vi.fn(() => makeSelectChain([makeContact({ id: "contact-2", legalName: "Jiný odběratel" })])));
    expect(other.buyerSnapshot).toMatchObject({ legalName: "Jiný odběratel" });
    expect(other).not.toHaveProperty("sellerSnapshot");

    const rebanked: Record<string, unknown> = { currency: "EUR" };
    await edit(rebanked, vi.fn(() => makeSelectChain([liveTenant])));
    expect(rebanked.sellerSnapshot).toEqual({ ...snap, bankAccountNumber: "1000", bankAccountBankCode: "0100", bankAccountIban: null, bankAccountSwift: null });
  });

  it("prints the live details for a document without a snapshot", async () => {
    const { contact, tenant } = await pdfFor(makeInvoice({ sellerSnapshot: null, buyerSnapshot: null }));
    expect(tenant).toMatchObject({ legalName: "Firma s.r.o.", dic: "CZ12345678", addressStreet: "Nová 2", bankAccountNumber: "1000" });
    expect(contact).toMatchObject({ legalName: "ACME nově", ico: "11111111" });
  });
});

describe("InvoicesService.duplicateTemplate", () => {
  const service = new InvoicesService({} as unknown as EmailService, {} as unknown as InvoicePdfService);

  it("returns the customer, currency, payment term and items without writing anything", async () => {
    const items = [
      { description: "Konzultace", quantity: "3.000", unitPrice: "1500.00", vatRate: "21.00", unit: "hod", discountPercent: "0.00", sortOrder: 0 },
      { description: "Cestovné", quantity: "1.000", unitPrice: "400.00", vatRate: null, unit: null, discountPercent: "10.00", sortOrder: 1 },
    ];
    const chain = vi
      .fn()
      .mockReturnValueOnce(makeSelectChain([makeInvoice({ bankAccountId: "acc-2" })]))
      .mockReturnValueOnce(makeSelectChain([makeContact()]))
      .mockReturnValueOnce({ from: () => ({ where: () => ({ orderBy: () => Promise.resolve(items) }) }) });
    const db = { select: chain, insert: vi.fn(), update: vi.fn() };

    const template = await service.duplicateTemplate(db as never, "inv-1");

    expect(template.contact?.legalName).toBe("ACME s.r.o.");
    expect(template.dueInDays).toBe(14);
    expect(template.bankAccountId).toBe("acc-2");
    expect(template.items).toEqual([
      { description: "Konzultace", quantity: 3, unit: "hod", discountPercent: 0, unitPrice: 1500, vatRate: 21 },
      { description: "Cestovné", quantity: 1, unit: null, discountPercent: 10, unitPrice: 400, vatRate: null },
    ]);
    expect(db.insert).not.toHaveBeenCalled();
    expect(db.update).not.toHaveBeenCalled();
  });

  it("404s for an invoice the tenant cannot see", async () => {
    const db = { select: vi.fn(() => makeSelectChain([])) };
    await expect(service.duplicateTemplate(db as never, "missing")).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe("InvoicesService.latestDuplicateTemplate", () => {
  const service = new InvoicesService({} as unknown as EmailService, {} as unknown as InvoicePdfService);
  const dialect = new PgDialect();

  function latestChain(rows: { id: string }[]) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const chain: any = {};
    chain.from = vi.fn(() => chain);
    chain.where = vi.fn(() => chain);
    chain.orderBy = vi.fn(() => chain);
    chain.limit = vi.fn(() => Promise.resolve(rows));
    return chain;
  }

  it("copies the newest non-credit-note document and writes nothing", async () => {
    const latest = latestChain([{ id: "inv-9" }]);
    const db = { select: vi.fn().mockReturnValueOnce(latest), insert: vi.fn(), update: vi.fn() };
    const duplicate = vi.spyOn(service, "duplicateTemplate").mockResolvedValue({ sourceNumber: "2026-0009" } as never);

    const template = await service.latestDuplicateTemplate(db as never);

    expect(duplicate).toHaveBeenCalledWith(db, "inv-9");
    expect(template.sourceNumber).toBe("2026-0009");
    const where = dialect.sqlToQuery(latest.where.mock.calls[0][0]);
    expect(where.sql).toBe('"invoices"."document_type" <> $1');
    expect(where.params).toEqual(["credit_note"]);
    const order = dialect.sqlToQuery(latest.orderBy.mock.calls[0][0]);
    expect(order.sql).toBe('"invoices"."created_at" desc');
    expect(latest.limit).toHaveBeenCalledWith(1);
    expect(db.insert).not.toHaveBeenCalled();
    expect(db.update).not.toHaveBeenCalled();
    duplicate.mockRestore();
  });

  it("404s when the company has no invoice yet", async () => {
    const db = { select: vi.fn(() => latestChain([])) };
    await expect(service.latestDuplicateTemplate(db as never)).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe("InvoicesService.setPublicSlug", () => {
  const KEY = "k3Fq9Xa2Lm7P";
  const tenant = { companyName: "Firma s.r.o.", publicProfile: {}, invoiceFormPrefs: { publicLinkPrefix: "number" } };
  const setup = (invoice: ReturnType<typeof makeInvoice>, updated: Record<string, unknown> = invoice) => {
    const audit = { record: vi.fn(async () => undefined) };
    const service = new InvoicesService({} as EmailService, {} as InvoicePdfService, undefined, undefined, audit as never);
    const select = vi.fn(() => makeSelectChain([tenant])).mockReturnValueOnce(makeSelectChain([invoice]));
    const update = vi.fn().mockReturnValue(makeUpdateChain([updated]));
    return { service, audit, update, db: { select, update } as never };
  };

  it("stores the name, logs old and new, and returns the link with it in front of the same key", async () => {
    const invoice = makeInvoice({ publicKey: KEY, publicSlug: null });
    const { service, audit, update, db } = setup(invoice, { ...invoice, publicSlug: "web-redesign" });
    const result = await service.setPublicSlug(db, "inv-1", "web-redesign");
    expect((update.mock.results[0]!.value.set as ReturnType<typeof vi.fn>).mock.calls[0]![0]).toMatchObject({ publicSlug: "web-redesign" });
    // Only the name: the key and the token are the secret and stay.
    expect(Object.keys((update.mock.results[0]!.value.set as ReturnType<typeof vi.fn>).mock.calls[0]![0])).not.toContain("publicKey");
    expect(audit.record).toHaveBeenCalledWith(db, "tenant-1", expect.objectContaining({ action: "link_renamed", changes: [{ field: "publicSlug", from: null, to: "web-redesign" }] }));
    expect(result).toEqual({ id: "inv-1", publicSlug: "web-redesign", link: `web-redesign-${KEY}`, defaultLink: `2026-0001-${KEY}` });
  });

  it("writes and logs nothing when the name is unchanged", async () => {
    const { service, audit, update, db } = setup(makeInvoice({ publicKey: KEY, publicSlug: "web" }));
    expect((await service.setPublicSlug(db, "inv-1", "web")).link).toBe(`web-${KEY}`);
    expect(update).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });
});

describe("invoiceFileBase", () => {
  it("names the file by the document's own language and kind, then its number", () => {
    expect(invoiceFileBase({ invoiceNumber: "2/11/2026", documentType: "invoice", language: "cs" })).toBe("faktura-2_11_2026");
    expect(invoiceFileBase({ invoiceNumber: "2026-7", documentType: "invoice", language: "en" })).toBe("invoice-2026-7");
    expect(invoiceFileBase({ invoiceNumber: "Z1", documentType: "proforma", language: "cs" })).toBe("zalohova-faktura-Z1");
    expect(invoiceFileBase({ invoiceNumber: "P1", documentType: "quote", language: "sk" })).toBe("cenova-ponuka-P1");
    expect(invoiceFileBase({ invoiceNumber: "D1", documentType: "credit_note", language: "en" })).toBe("credit-note-D1");
    expect(invoiceFileBase({ invoiceNumber: null, documentType: "invoice", language: "xx" })).toBe("faktura-koncept");
    expect(invoiceFileBase({ invoiceNumber: null, documentType: "invoice", language: "de" })).toBe("rechnung-entwurf");
    expect(invoiceFileBase({ invoiceNumber: "F7", documentType: "credit_note", language: "fr" })).toBe("avoir-F7");
    expect(invoiceFileBase({ invoiceNumber: "R1", documentType: "proforma", language: "bg" })).toBe("proforma-faktura-R1");
  });
});

describe("InvoicesService.sendInvoice with browser-rendered files (Důvěrný režim)", () => {
  const files = { pdf: Buffer.from("%PDF-1.3") };
  const sealedItem = { ...lineItems[0]!, description: "enc:v1:AAAAAAAAAAAAAAAA:BBBBBBBBBBBBBBBBBBBBBBBB" };
  const setup = (invoice: ReturnType<typeof makeInvoice>, items: typeof lineItems, contact = makeContact()) => {
    const emailService = { sendInvoiceEmail: vi.fn().mockResolvedValue(undefined) };
    const service = new InvoicesService(emailService as unknown as EmailService, { generate: vi.fn() } as unknown as InvoicePdfService);
    const select = vi
      .fn()
      .mockReturnValueOnce(makeSelectChain([invoice]))
      .mockReturnValueOnce(makeSelectChain([contact]))
      .mockReturnValueOnce(makeSelectChain(items));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return { emailService, service, db: { select, update: vi.fn() } as any };
  };

  it("refuses files for a plain invoice: the server renders its own", async () => {
    const { emailService, service, db } = setup(makeInvoice(), lineItems);
    await expect(service.sendInvoice(db, "inv-1", undefined, undefined, files)).rejects.toThrow("not_confidential");
    expect(emailService.sendInvoiceEmail).not.toHaveBeenCalled();
  });

  it.each([
    ["an encrypted contact", {}, { legalName: sealedItem.description }],
    ["an encrypted buyer snapshot", { buyerSnapshot: { legalName: sealedItem.description } }, {}],
    ["an encrypted contact person", { buyerContactPerson: sealedItem.description }, {}],
  ])("counts %s as sealed, with every item plain", async (_label, invoice, contact) => {
    // Past the not_confidential check; the draft then stops at its missing number.
    const { emailService, service, db } = setup(makeInvoice({ invoiceNumber: null, status: "draft", ...invoice }), lineItems, makeContact(contact));
    await expect(service.sendInvoice(db, "inv-1", undefined, undefined, files)).rejects.toThrow("invoice_not_issued");
    expect(emailService.sendInvoiceEmail).not.toHaveBeenCalled();
  });

  it("refuses files for a sealed draft that has no number yet", async () => {
    const { emailService, service, db } = setup(makeInvoice({ invoiceNumber: null, status: "draft" }), [sealedItem]);
    await expect(service.sendInvoice(db, "inv-1", undefined, undefined, files)).rejects.toThrow("invoice_not_issued");
    expect(emailService.sendInvoiceEmail).not.toHaveBeenCalled();
  });
});

describe("InvoicesService UBL export of a foreign-currency invoice", () => {
  const service = new InvoicesService({} as EmailService, {} as InvoicePdfService);
  const tenant = {
    legalName: "Nordljus Konsult AB",
    country: "SE",
    addressCountry: "SE",
    addressStreet: "Storgatan 1",
    addressCity: "Uppsala",
    addressPostalCode: "75320",
    dic: "SE556677889901",
    dicVatPayer: true,
    vatStatus: "payer",
  };
  const lineItems = [{ description: "Konsulttimmar", quantity: "10", unitPrice: "1000", vatRate: "25", discountPercent: "0", sortOrder: 0 }];

  function load(invoice: Record<string, unknown>) {
    vi.spyOn(service as never, "loadIssuedInvoiceForDocument").mockResolvedValue({
      invoice: makeInvoice({ currency: "EUR", language: "en", ...invoice }),
      contact: makeContact({ legalName: "Fjordvik AS", addressCountry: "SE", addressStreet: "Kungsgatan 2", addressCity: "Lund", addressPostalCode: "22350" }),
      tenant,
      lineItems,
      related: null,
    } as never);
  }

  it("gives the VAT in the company's home currency as well (art. 230, BT-6 / BT-111)", async () => {
    load({ exchangeRate: "11.5" });
    const xml = await service.generateInvoiceUbl({} as never, "tenant-1", "inv-1");
    expect(xml).toContain("<cbc:TaxCurrencyCode>SEK</cbc:TaxCurrencyCode>");
    expect(xml).toContain('<cbc:TaxAmount currencyID="SEK">28750.00</cbc:TaxAmount>');
  });

  it("adds nothing when the invoice is in the home currency", async () => {
    load({ currency: "SEK", exchangeRate: null });
    const xml = await service.generateInvoiceUbl({} as never, "tenant-1", "inv-1");
    expect(xml).not.toContain("TaxCurrencyCode");
  });
});
