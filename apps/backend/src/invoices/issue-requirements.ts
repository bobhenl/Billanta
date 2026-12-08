import { BadRequestException } from "@nestjs/common";
import { checkInvoiceRequirements, countryPack, type InvoiceRequirementsInput, type RequirementIssue } from "@faktur/cz-compliance";
import * as schema from "../../drizzle/schema";
import { computeInvoiceTotal, computeVatBreakdown, round2 } from "./invoice-total.util";
import { contactToIsdocParty, tenantToIsdocParty } from "./isdoc-input.builder";
import { tenantHomeCurrencyOf, tenantTaxCountry } from "../tenants/home-currency";
import { amountsSealed } from "../vault/sealed-amounts";

type InvoiceRow = typeof schema.invoices.$inferSelect;
type ContactRow = typeof schema.contacts.$inferSelect;
type TenantRow = typeof schema.tenants.$inferSelect;
type LineItemRow = typeof schema.invoiceLineItems.$inferSelect;

type CheckedInvoice = Pick<InvoiceRow, "documentType" | "reverseCharge" | "currency" | "encAmounts">;

const isTaxDocument = (invoice: Pick<InvoiceRow, "documentType">) =>
  invoice.documentType === "invoice" || invoice.documentType === "credit_note";

/** The requirements check's input for a document and the parties it shows. */
export function requirementsInput(
  invoice: CheckedInvoice,
  tenant: TenantRow,
  contact: ContactRow | null | undefined,
  lineItems: LineItemRow[],
): InvoiceRequirementsInput {
  // Sealed amounts give no total, so a pack's threshold rules apply in full.
  // A credit note's total is negative; the thresholds compare its size.
  const total = amountsSealed(invoice)
    ? undefined
    : { amount: round2(Math.abs(computeInvoiceTotal(lineItems, { reverseCharge: invoice.reverseCharge }))), currency: invoice.currency };
  return {
    country: tenantTaxCountry(tenant),
    supplierTaxIds: tenant.taxIds ?? undefined,
    total,
    supplier: { ...tenantToIsdocParty(tenant), registryNote: tenant.registryNote ?? undefined },
    customer: contact ? { ...contactToIsdocParty(contact), isPerson: contact.isPerson } : undefined,
    vatStatus: tenant.vatStatus,
    reverseCharge: invoice.reverseCharge,
    taxDocument: isTaxDocument(invoice),
    lines: lineItems.map((l) => ({ description: l.description, quantity: Number(l.quantity) })),
  };
}

/**
 * Why a country-pack company's document cannot be issued yet, or null.
 *
 * - A mandatory item its law names is missing (VAT Directive art. 226 as the
 *   country wrote it, see the pack's `invoice.requirements`). Only issues
 *   with a legal basis block; the practical reminders stay warnings.
 * - A VAT invoice in a foreign currency has no rate, so the VAT cannot be
 *   stated in the home currency (art. 230). The user can type one.
 *
 * Runs before the number is taken, so a refusal leaves no gap in the series.
 * CZ and SK keep the advisory banner (GET /invoices/:id/check): their check
 * predates this and blocking there is the owner's call.
 */
export function issueRefusal(
  invoice: CheckedInvoice,
  tenant: TenantRow | null | undefined,
  contact: ContactRow | null | undefined,
  lineItems: LineItemRow[],
  exchangeRate: string | null,
): BadRequestException | null {
  if (!tenant) return null;
  const country = tenantTaxCountry(tenant);
  if (country === "CZ" || country === "SK") return null;

  const missing: RequirementIssue[] = checkInvoiceRequirements(requirementsInput(invoice, tenant, contact, lineItems)).filter(
    (i) => i.severity === "error" && !!i.rule,
  );
  if (missing.length) {
    return new BadRequestException({
      error: "invoice_requirements_missing",
      message: `The document lacks items the law requires: ${missing.map((i) => `${i.field} ${i.code} (${i.rule})`).join(", ")}`,
      issues: missing,
    });
  }

  const foreign = invoice.currency.toUpperCase() !== tenantHomeCurrencyOf(tenant);
  if (exchangeRate == null && foreign && isTaxDocument(invoice) && tenant.vatStatus === "payer" && countryPack(country)?.invoice.homeCurrencyTaxRequired) {
    // Sealed amounts hide the VAT, so the rate is needed just in case.
    const vat = amountsSealed(invoice) ? 1 : computeVatBreakdown(lineItems, { reverseCharge: invoice.reverseCharge }).totalVat;
    if (vat !== 0) {
      return new BadRequestException({
        error: "exchange_rate_unavailable",
        message: "No exchange rate to state the VAT in the home currency – type the rate on the document and issue it again",
      });
    }
  }
  return null;
}
