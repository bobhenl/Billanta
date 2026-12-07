import { createZodDto } from "nestjs-zod";
import { z } from "zod";
import { isSealed, sealableText } from "../../vault/sealed";

/** Colour label palette (Invoice Ninja / Fakturoid style tagging of customers). */
export const CONTACT_COLORS = ["red", "orange", "amber", "green", "teal", "sky", "indigo", "violet", "pink", "slate"] as const;

/**
 * A plain e-mail, or an `enc:v1:` envelope when the user chose to encrypt it
 * too (Důvěrný režim, "contacts"). The server never sends to a sealed one.
 */
export const contactEmail = z.string().refine((v) => (isSealed(v) ? sealableText(320).safeParse(v).success : z.string().email().safeParse(v).success), {
  message: "Invalid email",
});

export const createContactSchema = z.object({
  // Name, address, contact person, phone and note may arrive as envelopes
  // (src/vault/sealed-contacts.ts decides whether that is allowed).
  legalName: sealableText(1000).pipe(z.string().min(1)),
  // Checked against the customer's country in the service (contact-ids.ts):
  // 8 digits for CZ / SK, the pack's own format elsewhere.
  ico: z.string().trim().max(20).optional(),
  dic: z.string().optional(),
  // Optional: without it, this contact simply can't be emailed yet (see the
  // long comment on `contacts.email` in drizzle/schema.ts) — invoice-sending
  // and overdue-reminder emails check for this explicitly rather than
  // assuming it's set.
  email: contactEmail.optional(),
  phone: sealableText(40).nullish(),
  // "Kontaktní osoba": prefilled on new invoices for this customer and printed there.
  contactPerson: sealableText(255).nullish(),
  // Filled in when the contact is created from an ARES hit (invoice form's
  // customer search), so the invoice has a full address from the start.
  addressStreet: sealableText(1000).nullish(),
  addressCity: sealableText(1000).nullish(),
  addressPostalCode: sealableText(10).nullish(),
  addressCountry: z.string().length(2).optional(),
  // How an Italian buyer receives FatturaPA (codice fiscale, SDI code, PEC)
  // any buyer's Peppol ID and a German public buyer's Leitweg-ID (XRechnung
  // BT-10, at most 46 characters), normalised and checked in the service. An
  // empty string clears a value. `branch`: a Thai buyer's head office (00000)
  // or branch number.
  taxIds: z
    .object({
      tax: z.string().max(32).optional(),
      sdi: z.string().max(16).optional(),
      pec: z.string().max(256).optional(),
      peppol: z.string().max(80).optional(),
      leitweg: z.string().max(60).optional(),
      branch: z.string().max(16).optional(),
    })
    .strict()
    .optional(),
  isVatPayer: z.boolean().nullish(),
  // Private individual — no IČO/DIČ expected.
  isPerson: z.boolean().optional(),
  aresVerified: z.boolean().optional(),
  color: z.enum(CONTACT_COLORS).nullish(),
  // Private, never printed on documents.
  internalNote: sealableText(4000).nullish(),
  // An IČO that is already saved: "return" hands back that contact (picking
  // the same ARES hit twice), "conflict" answers 409 so the caller can let
  // the user decide (offline drafts syncing later).
  onDuplicateIco: z.enum(["return", "conflict"]).optional(),
});

export class CreateContactDto extends createZodDto(createContactSchema) {}
