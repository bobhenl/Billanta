import { createZodDto } from "nestjs-zod";
import { invoiceCurrency } from "../../common/invoice-currency";
import { z } from "zod";
import { sealedEnvelope } from "../../vault/sealed";

/**
 * Line-item shape mirrors `src/invoices/dto/create-invoice-draft.dto.ts`'s
 * `lineItemSchema` (camelCase here rather than that DTO's snake_case, since
 * this endpoint has no external non-TS caller to match — unlike the AI
 * microservice contract that DTO documents). Persisted verbatim as
 * `recurringInvoiceTemplates.lineItemsSnapshot` jsonb (drizzle/schema.ts);
 * copied into real `invoice_line_items` rows by
 * `RecurringInvoiceGenerationService` when a template comes due.
 */
const lineItemSchema = z.object({
  description: z.string().min(1),
  quantity: z.coerce.number().positive().default(1),
  unitPrice: z.coerce.number().nonnegative(),
  // null/undefined = no VAT rate captured yet — same "never silently
  // defaulted" convention as the AI-draft line items.
  vatRate: z.coerce.number().min(0).max(100).nullish(),
  unit: z.string().trim().max(16).nullish(),
  discountPercent: z.coerce.number().min(0).max(100).nullish(),
  // Confidential mode "amounts": the item's envelope; the plain fields then hold the placeholder.
  encAmounts: sealedEnvelope(400).nullish(),
});

// Kept as a literal tuple (not `schema.recurringFrequencyEnum.enumValues`)
// so this DTO has no import-time dependency on drizzle/schema.ts; must stay
// in sync with the `recurring_frequency` Postgres enum there.
export const createRecurringInvoiceSchema = z.object({
  contactId: z.string().uuid(),
  frequency: z.enum(["weekly", "monthly", "quarterly", "yearly"]),
  // "Every N months" is monthly with intervalCount N.
  intervalCount: z.coerce.number().int().min(1).max(36).default(1),
  // The first run. Missing = today (Prague). Its day of the month is the
  // schedule's anchor: started on the 31st, it runs on the last day of
  // shorter months.
  startDate: z.coerce.date().optional(),
  /** Older name of `startDate`, still accepted. */
  nextRunDate: z.coerce.date().optional(),
  // Optional end: no run after this day, or after this many invoices.
  endDate: z.coerce.date().nullish(),
  maxRuns: z.coerce.number().int().min(1).max(1000).nullish(),
  // Days from the run to the due date; null = the company's default.
  dueInDays: z.coerce.number().int().min(0).max(365).nullish(),
  // "draft": every run makes a draft to review. "auto": every run issues the
  // invoice and e-mails it to the customer (needs issue and send rights).
  mode: z.enum(["draft", "auto"]).default("draft"),
  // Missing = the company's home currency (CZK, EUR in SK, the pack's own), filled in by the service.
  currency: invoiceCurrency().optional(),
  lineItems: z.array(lineItemSchema).min(1).max(200),
  // The totals envelope that goes with sealed item amounts (copied into every draft).
  encAmounts: sealedEnvelope(4000).nullish(),
});

export class CreateRecurringInvoiceDto extends createZodDto(createRecurringInvoiceSchema) {}
