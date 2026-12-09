import { countryPrefsOf, einvoiceFormatOf, type EInvoiceFormat } from "@faktur/cz-compliance";

/** File name suffix of each e-invoice attached to an e-mail. */
export const EINVOICE_EXTENSION: Record<EInvoiceFormat, string> = {
  isdoc: ".isdoc",
  ubl: ".ubl.xml",
  xrechnung: ".xrechnung.xml",
};

/**
 * The e-invoice an invoice e-mail carries, or null. "Attach the e-invoice"
 * (emailPrefs.attachIsdoc, named so before other formats existed) must be on;
 * the format is the company's choice in Settings → Country and documents,
 * else its country's default (ISDOC in CZ / SK, XRechnung in DE, UBL where
 * Peppol BIS is in use). UBL and XRechnung exist for invoices and credit
 * notes only, so a proforma or a receipt goes without one.
 */
export function emailEinvoiceFormat(
  country: string | null | undefined,
  storedPrefs: unknown,
  attach: boolean,
  documentType: string,
): EInvoiceFormat | null {
  if (!attach) return null;
  const format = einvoiceFormatOf(country, countryPrefsOf(storedPrefs));
  if (format && format !== "isdoc" && documentType !== "invoice" && documentType !== "credit_note") return null;
  return format;
}
