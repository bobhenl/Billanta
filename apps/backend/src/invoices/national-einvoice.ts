import { BadRequestException } from "@nestjs/common";
import {
  EInvoiceRefusal,
  fatturaPaFileName,
  generateCiusRoXml,
  generateFatturaPaXml,
  type IsdocInvoiceInput,
  type UblOptions,
} from "@faktur/cz-compliance";
import type * as schema from "../../drizzle/schema";
import { tenantTaxCountry } from "../tenants/home-currency";

type TenantRow = typeof schema.tenants.$inferSelect;
type ContactRow = typeof schema.contacts.$inferSelect;

/**
 * National e-invoice files a company downloads and submits itself on the
 * authority's free portal (docs/country-packs.md): Italy's FatturaPA via
 * "Fatture e Corrispettivi", Romania's e-Factura via SPV. Billanta holds no
 * credentials and submits nothing.
 */
export const NATIONAL_EINVOICE_COUNTRY = { fatturapa: "IT", "ro-efactura": "RO" } as const;
export type NationalEInvoiceFormat = keyof typeof NATIONAL_EINVOICE_COUNTRY;

export interface NationalEInvoiceSource {
  invoice: { invoiceNumber: string | null };
  tenant: Pick<TenantRow, "country" | "taxIds">;
  contact: Pick<ContactRow, "taxIds" | "isPerson">;
  input: IsdocInvoiceInput;
  options: UblOptions;
}

/**
 * ProgressivoInvio: five base-36 characters from the clock, so every
 * download gets its own file name (SdI refuses a name it has seen, 00002)
 * without keeping a counter. Repeats after about two years.
 */
export function fatturaPaProgressive(now: Date = new Date()): string {
  return (Math.floor(now.getTime() / 1000) % 36 ** 5).toString(36).toUpperCase().padStart(5, "0");
}

/**
 * The file of `format` for an issued invoice or credit note. 400
 * `country_not_supported` when the company is not from that country, and
 * the generator's refusal code (`fatturapa_…`, `ro_…`) when the data would
 * be rejected.
 */
export function buildNationalEInvoice(
  format: NationalEInvoiceFormat,
  source: NationalEInvoiceSource,
  request: { supply?: "services" | "goods"; now?: Date } = {},
): { filename: string; xml: string } {
  if (tenantTaxCountry(source.tenant) !== NATIONAL_EINVOICE_COUNTRY[format]) throw new BadRequestException("country_not_supported");
  const { input, options, tenant, contact } = source;
  const documentType: "invoice" | "credit_note" = options.documentType === "credit_note" ? "credit_note" : "invoice";
  try {
    if (format === "fatturapa") {
      const buyer = contact.taxIds ?? {};
      const fpOptions = {
        documentType,
        precedingInvoice: options.precedingInvoice,
        reverseCharge: options.reverseCharge,
        supplyKind: request.supply,
        prepaidAmount: options.prepaidAmount,
        paymentMethod: options.paymentMethod ?? undefined,
        progressive: fatturaPaProgressive(request.now),
        supplierCodiceFiscale: tenant.taxIds?.tax,
        customerCodiceFiscale: buyer.tax,
        customerSdiCode: buyer.sdi,
        customerPec: buyer.pec,
        customerIsPerson: contact.isPerson,
      };
      const xml = generateFatturaPaXml(input, fpOptions);
      return { filename: fatturaPaFileName(input, fpOptions), xml };
    }
    const xml = generateCiusRoXml(input, {
      documentType,
      precedingInvoice: options.precedingInvoice,
      reverseCharge: options.reverseCharge,
      prepaidAmount: options.prepaidAmount,
      paymentMethod: options.paymentMethod,
      paymentMethodLabel: options.paymentMethodLabel,
      customerIsPerson: contact.isPerson,
    });
    return { filename: `${input.invoiceNumber.replace(/[^A-Za-z0-9._-]+/g, "_")}.ro-efactura.xml`, xml };
  } catch (e) {
    if (e instanceof EInvoiceRefusal) throw new BadRequestException(e.code);
    throw e;
  }
}
