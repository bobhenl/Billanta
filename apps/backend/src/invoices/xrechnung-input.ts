import { BadRequestException } from "@nestjs/common";
import { countryFeatures, type IsdocInvoiceInput, type UblOptions, type XRechnungOptions } from "@faktur/cz-compliance";
import type * as schema from "../../drizzle/schema";
import { tenantTaxCountry } from "../tenants/home-currency";

type TenantRow = typeof schema.tenants.$inferSelect;

/**
 * XRechnung is the German format, so only a company taxed in Germany gets
 * it. Anyone else sends the plain Peppol UBL (`/ubl`), which German
 * receivers accept as EN 16931 as well.
 */
export function assertXRechnungCountry(tenant: TenantRow): void {
  if (!countryFeatures(tenantTaxCountry(tenant)).xrechnung) throw new BadRequestException("xrechnung_de_only");
}

/**
 * The UBL input plus what XRechnung asks for on top: the seller's phone and
 * e-mail (BR-DE-6/7, the company's own, as printed on its invoices), its
 * Steuernummer (BT-32, `tax_ids.tax` for a German company, 0087) and the
 * buyer's Leitweg-ID when a public buyer gave one.
 */
export function xrechnungInput(
  tenant: TenantRow,
  input: IsdocInvoiceInput,
  options: UblOptions,
  leitwegId?: string | null,
): { input: IsdocInvoiceInput; options: XRechnungOptions } {
  return {
    input: {
      ...input,
      supplier: {
        ...input.supplier,
        email: input.supplier.email ?? tenant.email ?? undefined,
        phone: input.supplier.phone ?? tenant.phone ?? undefined,
      },
    },
    options: { ...options, sellerTaxNumber: tenant.taxIds?.tax ?? null, leitwegId: leitwegId?.trim() || null },
  };
}
