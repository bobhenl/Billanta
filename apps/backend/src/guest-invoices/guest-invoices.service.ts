import { homeCurrencyForCountry, isEnabledCountry, isLegacyCountry, PDF_FONT_FAMILIES, PDF_TEMPLATES, type InvoicePdfModel } from "@faktur/cz-compliance";
import { Injectable } from "@nestjs/common";
import { z } from "zod";
import * as schema from "../../drizzle/schema";
import { InvoicePdfService } from "../invoices/invoice-pdf.service";
import { computeVatBreakdown } from "../invoices/invoice-total.util";
import { extraCountries } from "../tenants/country-change";

type InvoiceRow = typeof schema.invoices.$inferSelect;
type ContactRow = typeof schema.contacts.$inferSelect;
type TenantRow = typeof schema.tenants.$inferSelect;
type LineItemRow = typeof schema.invoiceLineItems.$inferSelect;

const text = (max: number) => z.string().trim().max(max);
const optionalText = (max: number) =>
  text(max)
    .optional()
    .transform((v) => (v ? v : null));
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .transform((v) => new Date(`${v}T00:00:00Z`));

const partySchema = z.object({
  name: text(200).min(1),
  street: optionalText(200),
  city: optionalText(120),
  postalCode: optionalText(20),
  ico: optionalText(20),
  dic: optionalText(20),
});

/** A payment reminder letter from the public generator: its title and the text the visitor sees and may edit. */
export const guestLetterSchema = z.object({
  language: z.enum(["cs", "sk", "en"]).default("cs"),
  title: text(200).min(1),
  body: text(8000).min(1),
});
export type GuestLetterInput = z.infer<typeof guestLetterSchema>;

export const guestInvoiceSchema = z.object({
  language: z.enum(["cs", "sk", "en"]).default("cs"),
  invoiceNumber: text(40).min(1),
  issueDate: date,
  taxableSupplyDate: date.optional(),
  dueDate: date.optional(),
  /**
   * The supplier's tax country; missing = SK for a Slovak document, else CZ.
   * A pack country only when this deployment opened it (EXTRA_COUNTRIES), so
   * the public form cannot print the rules of a country the app does not serve.
   */
  country: z
    .string()
    .trim()
    .toUpperCase()
    .refine((c) => isEnabledCountry(c, extraCountries()), "country_not_available")
    .optional(),
  /** Missing = the supplier country's home currency. */
  currency: z.string().regex(/^[A-Z]{3}$/).optional(),
  paymentMethod: z.enum(["bank_transfer", "cash", "card", "cash_on_delivery", "other"]).default("bank_transfer"),
  /** Printed instead of the method's own name, e.g. "PayPal" on top of "other" (same as a tenant's custom method). */
  paymentMethodLabel: optionalText(60),
  /** Where to pay for a method without a bank account, e.g. a PayPal address or link. */
  paymentInstructions: optionalText(300),
  variableSymbol: z
    .string()
    .regex(/^\d{0,10}$/)
    .optional()
    .transform((v) => v || null),
  vatPayer: z.boolean().default(false),
  // The public invoice templates (/invoice-templates) open the form with one of these preset.
  documentType: z.enum(["invoice", "proforma", "credit_note"]).default("invoice"),
  /** Domestic reverse charge (§92a ZDPH, §69/12 ZoDPH); only a VAT payer can use it. */
  reverseCharge: z.boolean().default(false),
  /** Number of the invoice a credit note corrects ("K dokladu" on the PDF). */
  relatedInvoiceNumber: optionalText(40),
  supplier: partySchema.extend({
    email: optionalText(200),
    phone: optionalText(40),
    bankAccountNumber: optionalText(40),
    bankCode: optionalText(10),
    iban: optionalText(40),
    /** BIC of the bank, printed next to the IBAN for payments from abroad. */
    swift: optionalText(14),
    /** Account details in the local form for a country without IBAN (US routing number, AU BSB…), printed as typed. */
    localAccount: optionalText(120),
    /** The pack's other IDs (DE Steuernummer, AU ACN…), keyed as taxIdFields() keys them. */
    taxIds: z.record(z.string().regex(/^[a-z0-9_]{1,20}$/), text(40)).optional(),
  }),
  customer: partySchema,
  /** The invoice look (template, font, accent), the same choice a tenant makes in Settings → Invoices. */
  style: z
    .object({
      template: z.enum(PDF_TEMPLATES).default("classic"),
      font: z.enum(PDF_FONT_FAMILIES).default("sans"),
      accent: z
        .string()
        .regex(/^#[0-9a-fA-F]{6}$/)
        .optional(),
    })
    .optional(),
  note: optionalText(2000),
  items: z
    .array(
      z.object({
        description: text(500).min(1),
        quantity: z.number().positive().max(1e6),
        unit: optionalText(20),
        unitPrice: z.number().min(-1e9).max(1e9),
        vatRate: z.number().min(0).max(100).default(0),
      }),
    )
    .min(1)
    .max(50),
});

export type GuestInvoiceInput = z.infer<typeof guestInvoiceSchema>;

/**
 * Builds a one-off invoice PDF from a visitor's form input without storing
 * anything. The input is mapped onto in-memory stand-ins for the DB rows
 * `InvoicePdfService.generate` expects, so the guest gets exactly the same
 * layout (incl. QR Platba) as a signed-in user. Only the fields the PDF
 * reads are filled; everything else stays null/default.
 */
@Injectable()
export class GuestInvoicesService {
  constructor(private readonly pdf: InvoicePdfService) {}

  generateLetterPdf(input: GuestLetterInput): Promise<Buffer> {
    return this.pdf.generateLetter(input);
  }

  async generatePdf(input: GuestInvoiceInput): Promise<Buffer> {
    const r = this.rows(input);
    return this.pdf.generate(r.invoice, r.contact, r.tenant, r.lineItems, r.totals, r.related);
  }

  /** What the PDF shows, for the browser preview that draws it with the same renderer. */
  buildModel(input: GuestInvoiceInput): Promise<InvoicePdfModel> {
    const r = this.rows(input);
    return this.pdf.buildModel(r.invoice, r.contact, r.tenant, r.lineItems, r.totals, r.related);
  }

  private rows(input: GuestInvoiceInput) {
    const s = input.supplier;
    const c = input.customer;
    const country = input.country ?? (input.language === "sk" ? "SK" : "CZ");
    const tenant = {
      country,
      legalName: s.name,
      addressStreet: s.street,
      addressCity: s.city,
      addressPostalCode: s.postalCode,
      ico: s.ico,
      dic: s.dic,
      dicVatPayer: input.vatPayer,
      vatStatus: input.vatPayer ? "payer" : "non_payer",
      email: s.email,
      phone: s.phone,
      bankAccountNumber: s.bankAccountNumber,
      bankAccountBankCode: s.bankCode,
      bankAccountIban: s.iban,
      bankAccountSwift: s.swift?.toUpperCase().replace(/\s/g, "") || null,
      taxIds: Object.fromEntries(Object.entries(s.taxIds ?? {}).filter(([, v]) => v)),
      logoData: null,
      invoiceFormPrefs: input.style ? { pdfTemplate: input.style.template, pdfFont: input.style.font, pdfAccent: input.style.accent } : {},
      templateVars: [],
    } as unknown as TenantRow;

    const contact = {
      legalName: c.name,
      addressStreet: c.street,
      addressCity: c.city,
      addressPostalCode: c.postalCode,
      ico: c.ico,
      dic: c.dic,
      // The buyer sits in the seller's country, so a pack country's ID labels apply to it too.
      addressCountry: isLegacyCountry(country) ? null : country,
    } as unknown as ContactRow;

    const reverseCharge = input.vatPayer && input.reverseCharge;
    const invoice = {
      documentType: input.documentType,
      status: "issued",
      language: input.language,
      invoiceNumber: input.invoiceNumber,
      issueDate: input.issueDate,
      taxableSupplyDate: input.vatPayer ? (input.taxableSupplyDate ?? input.issueDate) : null,
      dueDate: input.dueDate ?? null,
      currency: input.currency ?? homeCurrencyForCountry(country),
      paymentMethod: input.paymentMethod,
      paymentMethodLabel: input.paymentMethodLabel,
      paymentInstructions: input.paymentInstructions,
      // Variable symbols are a Czech and Slovak payment reference; other countries pay by invoice number.
      variableSymbol: isLegacyCountry(country) ? (input.variableSymbol ?? (input.invoiceNumber.replace(/\D/g, "").slice(-10) || null)) : null,
      constantSymbol: null,
      specificSymbol: null,
      orderNumber: null,
      issuePlace: null,
      reverseCharge,
      exchangeRate: null,
      amountPaid: "0",
      customFields: [],
      noteAbove: null,
      noteBelow: [s.localAccount, input.note].filter(Boolean).join("\n\n") || null,
      issuedByName: null,
    } as unknown as InvoiceRow;

    const lineItems = input.items.map(
      (item, i) =>
        ({
          description: item.description,
          code: null,
          quantity: String(item.quantity),
          unit: item.unit,
          unitPrice: String(item.unitPrice),
          vatRate: String(input.vatPayer ? item.vatRate : 0),
          discountPercent: null,
          sortOrder: i,
        }) as unknown as LineItemRow,
    );

    const totals = computeVatBreakdown(lineItems, { reverseCharge });
    const related = input.documentType === "credit_note" && input.relatedInvoiceNumber ? { invoiceNumber: input.relatedInvoiceNumber, documentType: "invoice" as const } : null;
    return { invoice, contact, tenant, lineItems, totals, related };
  }
}
