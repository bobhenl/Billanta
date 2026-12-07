import { z } from "zod/v4";
import type { AiCountryContext } from "./ai-country-context";
import { languageName } from "./ai-pack-prompt";

/**
 * Reading a received invoice or receipt (photo or PDF) into expense fields.
 * CZ / SK keep the original Czech-oriented prompt word for word; any other
 * country gets the same output shape with neutral wording from the country
 * context the invoice drafts use. The currency list is the company's: home
 * currency first, then the shared INVOICE_CURRENCIES (`aiDraftCurrencies`).
 */

type ReceiptContext = Pick<AiCountryContext, "legacy" | "countryName" | "currencies" | "documentLanguage" | "taxName" | "taxKind" | "taxIdKinds">;

const CATEGORIES = ["material", "services", "software", "travel", "fuel", "office", "telecom", "rent", "marketing", "other"] as const;

const LEGACY_WORDING = {
  ico: "Supplier's 8-digit IČO if printed, else null",
  dic: "Supplier's DIČ / VAT ID if printed (e.g. CZ12345678), else null",
  variableSymbol: "Variabilní symbol (digits only) if printed, else null",
  issueDate: "Issue date or DUZP as YYYY-MM-DD, else null",
  total: "Total amount to pay INCLUDING VAT, else null",
  vatRate: "The main VAT percent (21, 12, 0); when several rates appear, the one covering most of the total; else null",
  description: "A short Czech description of what was bought (max ~80 chars)",
  alreadyPaid: 'True for a till receipt or a document marked as paid ("uhrazeno", card payment)',
};

function taxLabel(ctx: ReceiptContext): string {
  return ctx.taxName ?? (ctx.taxKind === "gst" ? "GST" : ctx.taxKind === "sales_tax" ? "sales tax" : "VAT");
}

function packWording(ctx: ReceiptContext): typeof LEGACY_WORDING {
  const tax = taxLabel(ctx);
  const companyIds = ctx.taxIdKinds.filter((t) => t.kind === "company").map((t) => `${t.label}, e.g. ${t.example}`).join("; ");
  return {
    ico: `Supplier's company registration number if printed (${companyIds || "any official company number"}), else null`,
    dic: "Supplier's VAT / tax number as printed, with its country prefix if shown, else null",
    variableSymbol: "A numeric payment reference if printed (digits only), else null",
    issueDate: "Issue date (or the date of supply when no issue date is printed) as YYYY-MM-DD, else null",
    total: `Total amount to pay INCLUDING ${tax} or any other sales tax, else null`,
    vatRate: `The main ${tax} / VAT percent printed; when several rates appear, the one covering most of the total; else null`,
    description: `A short ${languageName(ctx.documentLanguage)} description of what was bought (max ~80 chars)`,
    alreadyPaid: "True for a till receipt or a document marked as paid (paid, card payment, or the same in the document's language)",
  };
}

export function receiptSchema(ctx: ReceiptContext) {
  const w = ctx.legacy ? LEGACY_WORDING : packWording(ctx);
  return z.object({
    supplier: z.object({
      name: z.string().nullable().describe("Supplier (seller) company or person name, else null"),
      ico: z.string().nullable().describe(w.ico),
      dic: z.string().nullable().describe(w.dic),
    }),
    document_number: z.string().nullable().describe("The supplier's invoice / receipt number, else null"),
    variable_symbol: z.string().nullable().describe(w.variableSymbol),
    issue_date: z.string().nullable().describe(w.issueDate),
    due_date: z.string().nullable().describe("Due date as YYYY-MM-DD if printed, else null"),
    total_amount: z.number().nullable().describe(w.total),
    vat_rate: z.number().nullable().describe(w.vatRate),
    currency: z.enum(ctx.currencies),
    description: z.string().nullable().describe(w.description),
    category: z.enum(CATEGORIES).nullable().describe("Best-fitting expense category, else null"),
    already_paid: z.boolean().describe(w.alreadyPaid),
  });
}
export type ReceiptSuggestion = z.infer<ReturnType<typeof receiptSchema>>;

const LEGACY_RECEIPT_PROMPT = `You read a received invoice or receipt (Czech, Slovak or other) from a photo or PDF and extract fields for an expense record in a Czech/Slovak invoicing app.
The SUPPLIER is the business that issued the document (dodavatel / prodávající), not the customer (odběratel).
Only extract what is printed. When a field is missing or illegible, return null; never invent IDs, amounts or dates.
Amounts: numbers only, no currency symbols. The person reviews every field before anything is saved.`;

export function receiptSystemPrompt(ctx: ReceiptContext): string {
  if (ctx.legacy) return LEGACY_RECEIPT_PROMPT;
  return `You read a received invoice or receipt from a photo or PDF and extract fields for an expense record of a business registered in ${ctx.countryName}. The document may be in any language and from any country.
The SUPPLIER is the business that issued the document (seller), not the customer (buyer).
Only extract what is printed. When a field is missing or illegible, return null; never invent IDs, amounts or dates.
Read numbers and dates the way the document's own language and country write them, and return plain JSON numbers and dates as YYYY-MM-DD.
Amounts: numbers only, no currency symbols. Currency is the one printed on the document; when none is printed, ${ctx.currencies[0]}.
The person reviews every field before anything is saved, so leaving a field empty is always better than guessing.`;
}
