import { BadRequestException } from "@nestjs/common";
import {
  countryFeatures,
  reverseChargeWording,
  smallBusinessNote,
  type CiiOptions,
  type CiiProfile,
  type HybridFlavor,
  type IsdocInvoiceInput,
  type UblOptions,
  type XRechnungOptions,
} from "@faktur/cz-compliance";
import type * as schema from "../../drizzle/schema";
import { tenantTaxCountry } from "../tenants/home-currency";

type TenantRow = typeof schema.tenants.$inferSelect;
type ContactRow = typeof schema.contacts.$inferSelect;

/**
 * XRechnung is the German format, so only a company whose country pack lists
 * it gets it (today Germany). Anyone else sends the plain Peppol UBL
 * (`/ubl`), which German receivers accept as EN 16931 as well.
 */
export function assertXRechnungCountry(tenant: TenantRow): void {
  if (!countryFeatures(tenantTaxCountry(tenant)).xrechnung) throw new BadRequestException("xrechnung_de_only");
}

/**
 * The hybrid PDF (ZUGFeRD in Germany, Factur-X in France) is offered where
 * the seller's pack lists the format. Returns the flavour, which decides the
 * AFRelationship of the embedded XML.
 */
export function assertHybridPdfCountry(tenant: TenantRow): HybridFlavor {
  const flavor = countryFeatures(tenantTaxCountry(tenant)).hybridPdf;
  if (!flavor) throw new BadRequestException("hybrid_pdf_unsupported");
  return flavor;
}

/** The CII profile of the hybrid PDF: the one asked for, else XRECHNUNG for a public buyer. */
export function ciiProfileOf(requested: string | null | undefined, leitwegId: string | null): CiiProfile {
  if (requested === "xrechnung" || requested === "en16931") return requested;
  if (requested) throw new BadRequestException("invalid_cii_profile");
  // A Leitweg-ID means a German public buyer, whose portals check the KoSIT rules.
  return leitwegId ? "xrechnung" : "en16931";
}

/**
 * The CII options of the hybrid PDF. ZUGFeRD keeps the German exemption
 * texts of the XRechnung generator; Factur-X (France) gets its pack's own
 * wording in the document language, e.g. CGI art. 293 B for franchise en base.
 */
export function hybridCiiOptions(
  input: IsdocInvoiceInput,
  options: XRechnungOptions,
  flavor: HybridFlavor,
  profile: CiiProfile,
  lang: string,
): CiiOptions {
  if (flavor === "zugferd") return { ...options, profile };
  const seller = input.supplier.address?.countryCode;
  const buyer = input.customer.address?.countryCode;
  const domestic = !!seller && !!buyer && seller.toUpperCase() === buyer.toUpperCase();
  const wording = reverseChargeWording(seller, lang, domestic ? "domestic" : "cross_border");
  return {
    ...options,
    profile,
    smallBusinessReason: smallBusinessNote(seller, lang),
    // The English line is for a buyer in another member state; a domestic one reads the local text.
    reverseChargeReason: (domestic ? wording?.[0] : wording?.join(" / ")) ?? null,
  };
}

/**
 * The Leitweg-ID for BT-10: one passed with the request wins (a buyer may
 * use a different one per order), otherwise the one stored on the contact.
 */
export function leitwegIdFor(contact: Pick<ContactRow, "taxIds"> | null | undefined, requested?: string | null): string | null {
  return requested?.trim() || contact?.taxIds?.leitweg?.trim() || null;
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
