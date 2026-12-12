import { describe, expect, it } from "vitest";
import { invoiceFormPrefsSchema, MAX_DEFAULT_ITEMS, PDF_ACCENTS, pdfAccentOf, pdfStyleFromPrefs, paymentDraftDescriptionAlwaysOf, paymentDraftDescriptionOf, pdfQrModeOf, tintOf } from "./invoice-form-prefs";

describe("invoice form prefs", () => {
  it("defaults to net prices and the first accent", () => {
    const prefs = invoiceFormPrefsSchema.parse({});
    expect(prefs.pricesIncludeVat).toBe(false);
    expect(prefs.pdfAccent).toBe(PDF_ACCENTS[0]);
  });

  it("keeps the customer-link prefix, defaulting to the number", () => {
    expect(invoiceFormPrefsSchema.parse({}).publicLinkPrefix).toBe("number");
    expect(invoiceFormPrefsSchema.parse({ public_link_prefix: "none" }).publicLinkPrefix).toBe("none");
    expect(invoiceFormPrefsSchema.safeParse({ public_link_prefix: "uuid" }).success).toBe(false);
  });

  it("takes a custom accent colour, but only a #rrggbb one", () => {
    expect(invoiceFormPrefsSchema.parse({ pdf_accent: "#FF00FF" }).pdfAccent).toBe("#ff00ff");
    for (const pdf_accent of ["red", "#fff", "#ff00ffaa", "url(x)"]) expect(invoiceFormPrefsSchema.safeParse({ pdf_accent }).success, pdf_accent).toBe(false);
  });

  it("keeps the PDF template and font, defaulting to today's look", () => {
    const prefs = invoiceFormPrefsSchema.parse({});
    expect([prefs.pdfTemplate, prefs.pdfFont]).toEqual(["classic", "sans"]);
    const chosen = invoiceFormPrefsSchema.parse({ pdf_template: "bold", pdf_font: "mono" });
    expect(pdfStyleFromPrefs(chosen)).toEqual({ template: "bold", font: "mono" });
    expect(pdfStyleFromPrefs(prefs)).toBeNull();
    expect(pdfStyleFromPrefs(null)).toBeNull();
    expect(invoiceFormPrefsSchema.safeParse({ pdf_template: "fancy" }).success).toBe(false);
    expect(invoiceFormPrefsSchema.safeParse({ pdf_font: "comic" }).success).toBe(false);
  });

  it("falls back to the default accent for old or unknown stored values", () => {
    expect(pdfAccentOf(null)).toBe(PDF_ACCENTS[0]);
    expect(pdfAccentOf({ pdfAccent: "red" })).toBe(PDF_ACCENTS[0]);
    expect(pdfAccentOf({ pdfAccent: "#0d9488" })).toBe("#0d9488");
    // A custom colour too pale for white paper comes back darker.
    expect(pdfAccentOf({ pdfAccent: "#fde68a" })).not.toBe("#fde68a");
    expect(pdfAccentOf({ pdfAccent: "#7c3aed" })).toBe("#7c3aed");
  });

  it("tints towards white", () => {
    expect(tintOf("#000000", 0.1)).toBe("#e6e6e6");
    expect(tintOf("#ffffff")).toBe("#ffffff");
  });
  it("stores the blank-invoice defaults in the shape the form reads", () => {
    const prefs = invoiceFormPrefsSchema.parse({
      default_currency: "EUR",
      default_bank_account_id: "11111111-1111-4111-8111-111111111111",
      default_contact_id: "22222222-2222-4222-8222-222222222222",
      default_note_above: "  Fakturujeme Vám  ",
      default_items: [
        { description: " Hosting ", quantity: 2, unit: "měs", unit_price: 450, vat_rate: 21 },
        { description: "Doprava" },
      ],
    });
    expect(prefs.defaultCurrency).toBe("EUR");
    expect(prefs.defaultBankAccountId).toBe("11111111-1111-4111-8111-111111111111");
    expect(prefs.defaultContactId).toBe("22222222-2222-4222-8222-222222222222");
    expect(prefs.defaultNoteAbove).toBe("Fakturujeme Vám");
    expect(prefs.defaultItems).toEqual([
      { description: "Hosting", quantity: 2, unit: "měs", unitPrice: 450, vatRate: 21 },
      { description: "Doprava", quantity: 1, unit: null, unitPrice: 0, vatRate: null },
    ]);
  });

  it("leaves the blank-invoice defaults empty when not set", () => {
    const prefs = invoiceFormPrefsSchema.parse({ default_currency: null, default_note_above: "" });
    expect(prefs.defaultCurrency).toBeNull();
    expect(prefs.defaultBankAccountId).toBeNull();
    expect(prefs.defaultContactId).toBeNull();
    expect(prefs.defaultNoteAbove).toBeNull();
    expect(prefs.defaultItems).toEqual([]);
  });

  it("rejects malformed blank-invoice defaults", () => {
    const bad = [
      { default_currency: "XYZ" },
      { default_contact_id: "not-a-uuid" },
      { default_bank_account_id: "acc-1" },
      { default_items: [{ description: "" }] },
      { default_items: [{ description: "X", vat_rate: 120 }] },
      { default_items: Array.from({ length: MAX_DEFAULT_ITEMS + 1 }, () => ({ description: "X" })) },
    ];
    for (const input of bad) expect(invoiceFormPrefsSchema.safeParse(input).success, JSON.stringify(input).slice(0, 60)).toBe(false);
    expect(invoiceFormPrefsSchema.safeParse({ default_items: Array.from({ length: MAX_DEFAULT_ITEMS }, () => ({ description: "X" })) }).success).toBe(true);
  });
});

describe("PDF QR mode and payment draft line", () => {
  it("stores the QR mode, defaulting to auto, and reads old or unknown values as auto", () => {
    expect(invoiceFormPrefsSchema.parse({}).pdfQr).toBe("auto");
    expect(invoiceFormPrefsSchema.parse({ pdf_qr: "link" }).pdfQr).toBe("link");
    expect(invoiceFormPrefsSchema.safeParse({ pdf_qr: "bitcoin" }).success).toBe(false);
    expect(pdfQrModeOf({ pdfQr: "off" })).toBe("off");
    expect(pdfQrModeOf({ pdfQr: "bitcoin" })).toBe("auto");
    expect(pdfQrModeOf(null)).toBe("auto");
  });

  it("keeps the company's own payment draft line, and treats a blank one as none", () => {
    expect(invoiceFormPrefsSchema.parse({ payment_draft_description: "  Software services " }).paymentDraftDescription).toBe("Software services");
    expect(invoiceFormPrefsSchema.parse({ payment_draft_description: "   " }).paymentDraftDescription).toBeNull();
    expect(invoiceFormPrefsSchema.parse({}).paymentDraftDescription).toBeNull();
    expect(paymentDraftDescriptionOf({ paymentDraftDescription: " Software services" })).toBe("Software services");
    expect(paymentDraftDescriptionOf({ paymentDraftDescription: "" })).toBeNull();
    expect(paymentDraftDescriptionOf(undefined)).toBeNull();
  });

  it("lets the payment draft line win over item names only when there is a line", () => {
    expect(invoiceFormPrefsSchema.parse({ payment_draft_description: "Software services", payment_draft_description_always: true }).paymentDraftDescriptionAlways).toBe(true);
    expect(invoiceFormPrefsSchema.parse({ payment_draft_description: " ", payment_draft_description_always: true }).paymentDraftDescriptionAlways).toBe(false);
    expect(invoiceFormPrefsSchema.parse({ payment_draft_description: "Software services" }).paymentDraftDescriptionAlways).toBe(false);
    expect(paymentDraftDescriptionAlwaysOf({ paymentDraftDescription: "Software services", paymentDraftDescriptionAlways: true })).toBe(true);
    expect(paymentDraftDescriptionAlwaysOf({ paymentDraftDescription: "", paymentDraftDescriptionAlways: true })).toBe(false);
    expect(paymentDraftDescriptionAlwaysOf({ paymentDraftDescription: "Software services" })).toBe(false);
  });
});
