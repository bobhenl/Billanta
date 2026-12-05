import { createZodDto } from "nestjs-zod";
import { z } from "zod";
import { invoiceFieldsSchema } from "../../invoices/dto/create-invoice.dto";

/** The buyer as a shop knows them; matched to an existing contact by IČO, DIČ or e-mail. */
export const orderCustomerSchema = z.object({
  name: z.string().trim().min(1).max(255),
  email: z.string().trim().email().max(320).nullish(),
  ico: z.string().trim().regex(/^\d{8}$/, "IČO must be 8 digits").nullish(),
  dic: z.string().trim().max(20).nullish(),
  street: z.string().trim().max(255).nullish(),
  city: z.string().trim().max(255).nullish(),
  postal_code: z.string().trim().max(10).nullish(),
  country: z.string().trim().length(2).toUpperCase().default("CZ"),
});

/**
 * POST /v1/invoices/from-order. An ordinary invoice body (always a plain
 * invoice, never a credit note or proforma, and no sealed amounts: the
 * caller is a server that knows the price) plus the order it belongs to.
 */
export const fromOrderSchema = invoiceFieldsSchema
  .omit({ document_type: true, related_invoice_id: true, enc_amounts: true, amount_paid: true, contact_id: true })
  .extend({
    order: z.object({
      // The platform's own order id; a repeated call with it returns the first invoice.
      id: z.string().trim().min(1).max(100),
      // Paid orders get "paid" at issue (amount_paid = total).
      paid: z.boolean().default(true),
    }),
    contact_id: z.string().uuid().nullish(),
    customer: orderCustomerSchema.nullish(),
    // Ask for an issued invoice. Stays a draft unless the token has
    // `invoices:issue_orders` and the company switched order issuing on.
    issue: z.boolean().default(false),
  })
  .refine((body) => body.contact_id || body.customer, { message: "contact_id or customer is required", path: ["customer"] });

export class FromOrderDto extends createZodDto(fromOrderSchema) {}
export type FromOrderBody = z.infer<typeof fromOrderSchema>;
