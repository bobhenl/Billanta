import { createZodDto } from "nestjs-zod";
import { createRecurringInvoiceSchema } from "./create-recurring-invoice.dto";

/**
 * `PATCH /api/v1/recurring-invoices/:id` — every field optional, same shape
 * as create otherwise. Does NOT include `isActive`: pausing, resuming and
 * deleting go through their own routes (`/:id/pause`, `/:id/resume`,
 * `DELETE /:id`), so they stay explicit, auditable actions rather than
 * something that can happen inside an unrelated field update.
 */
export const updateRecurringInvoiceSchema = createRecurringInvoiceSchema.partial();

export class UpdateRecurringInvoiceDto extends createZodDto(updateRecurringInvoiceSchema) {}
