import { BadRequestException } from "@nestjs/common";
import { generateKsefFa3Xml, KsefFa3Error, type IsdocInvoiceInput, type KsefFa3Options } from "@faktur/cz-compliance";
import * as schema from "../../drizzle/schema";
import { tenantTaxCountry } from "../tenants/home-currency";

type InvoiceRow = typeof schema.invoices.$inferSelect;
type TenantRow = typeof schema.tenants.$inferSelect;

type RelatedRow = { invoiceNumber: string | null; issueDate: Date | null } | null;

/**
 * Only a company whose tax country is Poland issues into KSeF; the FA(3)
 * file of a Czech or German invoice would claim a Polish NIP it does not
 * have. Proformas and quotes are not VAT invoices.
 */
export function assertKsefDocument(
  tenant: Pick<TenantRow, "country">,
  invoice: Pick<InvoiceRow, "documentType">,
): void {
  if (tenantTaxCountry(tenant) !== "PL") throw new BadRequestException("ksef_poland_only");
  if (invoice.documentType !== "invoice" && invoice.documentType !== "credit_note") {
    throw new BadRequestException("ksef_invoice_only");
  }
}

/**
 * Maps the invoice row to the generator's options. Billanta does not store
 * KSeF numbers (the company uploads the file itself), so a credit note gets
 * the corrected invoice's KSeF number from the caller, if it has it.
 */
export function ksefOptions(
  invoice: Pick<InvoiceRow, "documentType" | "reverseCharge" | "paymentMethod" | "paymentMethodLabel" | "status" | "paidAt">,
  tenant: Pick<TenantRow, "vatStatus">,
  related: RelatedRow,
  ksefNumber: string | undefined,
  now: Date,
): KsefFa3Options {
  const credit = invoice.documentType === "credit_note";
  return {
    documentType: credit ? "credit_note" : "invoice",
    correctedInvoice:
      credit && related?.invoiceNumber && related.issueDate
        ? { number: related.invoiceNumber, issueDate: related.issueDate.toISOString().slice(0, 10), ksefNumber: ksefNumber || undefined }
        : undefined,
    reverseCharge: invoice.reverseCharge,
    // Art. 113: a seller that is not a VAT payer charges no VAT on any line.
    smallBusinessExempt: tenant.vatStatus === "non_payer",
    paymentMethod: invoice.paymentMethod,
    paymentMethodLabel: invoice.paymentMethodLabel,
    paidAt: invoice.status === "paid" && invoice.paidAt ? warsawDate(invoice.paidAt) : null,
    createdAt: now,
  };
}

/** The calendar day in Poland: a payment at 00:30 Warsaw time is still the previous day in UTC. */
const warsawDate = (at: Date) => at.toLocaleDateString("sv-SE", { timeZone: "Europe/Warsaw" });

/** The generator's refusals become the usual snake_case 400 codes. */
export function generateKsefXml(input: IsdocInvoiceInput, options: KsefFa3Options): string {
  try {
    return generateKsefFa3Xml(input, options);
  } catch (e) {
    if (e instanceof KsefFa3Error) throw new BadRequestException(e.code);
    throw e;
  }
}
