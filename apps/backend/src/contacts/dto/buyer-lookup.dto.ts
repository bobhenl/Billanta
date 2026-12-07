import { createZodDto } from "nestjs-zod";
import { z } from "zod";

/**
 * Body for `POST /api/v1/contacts/buyer-lookup`: the buyer IDs the AI
 * service read from a voice note of a company outside CZ/SK. `tenant_id`
 * is read by the tenant middleware (the service JWT carries none).
 */
export const buyerLookupSchema = z
  .object({
    tenant_id: z.string().uuid().optional(),
    company_id: z.string().trim().max(40).nullish(),
    vat_id: z.string().trim().max(40).nullish(),
    country: z.string().regex(/^[A-Za-z]{2}$/).nullish(),
    name: z.string().trim().max(200).nullish(),
  })
  .refine((b) => !!(b.company_id || b.vat_id), { message: "company_id or vat_id is required" });

export class BuyerLookupDto extends createZodDto(buyerLookupSchema) {}
