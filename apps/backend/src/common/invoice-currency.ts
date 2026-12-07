import { z } from "zod";
import { isInvoiceCurrency } from "@faktur/cz-compliance";

/**
 * A document currency from the shared list (`INVOICE_CURRENCIES`): the same
 * set the frontend picker offers, so the form and the API cannot disagree.
 * Codes outside it have no exchange rate we can look up.
 */
export const invoiceCurrency = () =>
  z
    .string()
    .trim()
    .toUpperCase()
    // A plain boolean, so the output stays `string`: stored rows may hold legacy codes.
    .refine((code): boolean => isInvoiceCurrency(code), "unsupported_currency");

/**
 * PATCH of an existing document: any ISO-shaped code passes here, because an
 * imported document may keep a currency outside the list (e.g. BGN).
 * `unsupportedCurrencyChange` then refuses only a switch to such a code.
 */
export const anyCurrencyCode = () => z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/);

/** True when a PATCH switches the document to a code outside the list. */
export function unsupportedCurrencyChange(current: string | null | undefined, next: string | undefined): boolean {
  if (next === undefined) return false;
  const code = next.trim().toUpperCase();
  return code !== (current ?? "").toUpperCase() && !isInvoiceCurrency(code);
}
