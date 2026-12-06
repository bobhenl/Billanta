import { countryPack } from './countries/index.js';
import type { InvoiceRequirement } from './countries/types.js';
import type { RequirementIssue } from './invoice-requirements.js';
import type { IsdocParty } from './isdoc-generator.js';
import { isActiveCountry } from './tenant-country.js';

/**
 * Mandatory invoice content for a country-pack company (GB, US, AU, …),
 * checked against the pack's `invoice.requirements`. Like the CZ/SK check,
 * only what a user can forget is checked: parties, IDs and lines. Numbers,
 * dates, tax lines and totals are printed by the generator. Each issue
 * carries the rule the pack cites. CZ and SK return null: they keep
 * `checkInvoiceRequirements`.
 */
export interface PackInvoiceInput {
  /** Supplier's tax country. */
  country: string;
  /** The supplier's company register number is `ico`, its VAT / GST number `dic` (see taxIdFields). */
  supplier: IsdocParty;
  customer?: IsdocParty & { isPerson?: boolean };
  /** Registered for VAT / GST / sales tax. */
  taxRegistered: boolean;
  /** Pro forma and quotes are not tax documents. */
  taxDocument: boolean;
  reverseCharge?: boolean;
  /** Document total including tax, in the pack's currency when known (decides the simplified-invoice thresholds). */
  totalWithTax?: number;
  currency?: string;
  lines: { description: string; quantity: number }[];
}

const blank = (v: string | undefined | null) => !v?.trim();
const noAddress = (a: IsdocParty['address'] | undefined) => blank(a?.street) || blank(a?.city) || /@/.test(a?.street ?? '');

export function checkPackInvoiceRequirements(input: PackInvoiceInput): RequirementIssue[] | null {
  const code = input.country.trim().toUpperCase();
  if (isActiveCountry(code)) return null;
  const pack = countryPack(code);
  if (!pack) return null;
  const rules = pack.invoice;
  const c = input.customer;
  const customerCountry = c?.address?.countryCode?.toUpperCase();

  const threshold = rules.simplifiedThreshold;
  // A total in another currency cannot be compared, so the full rules apply.
  const aboveThreshold =
    !threshold || input.totalWithTax == null || (input.currency != null && input.currency.toUpperCase() !== threshold.currency)
      ? true
      : threshold.upToIncluding
        ? input.totalWithTax > threshold.amount
        : input.totalWithTax >= threshold.amount;

  const applies = (r: InvoiceRequirement): boolean => {
    switch (r.when) {
      case undefined:
        return true;
      case 'tax_registered':
        return input.taxRegistered && input.taxDocument;
      case 'b2b':
        return !!c && !c.isPerson;
      case 'cross_border':
        // A buyer's VAT number matters when the buyer accounts for the tax (reverse charge).
        return r.field === 'customer_vat_id' ? !!input.reverseCharge : !!customerCountry && customerCountry !== code;
      case 'above_simplified_threshold':
        return aboveThreshold;
    }
  };

  const issues: RequirementIssue[] = [];
  const seen = new Set<string>();
  const add = (r: InvoiceRequirement, field: RequirementIssue['field'], code: string, severity: RequirementIssue['severity']) => {
    if (seen.has(`${field}:${code}`)) return;
    seen.add(`${field}:${code}`);
    // "practice" is the pack's marker for common practice without a statute.
    const legal = !!r.rule && r.rule !== 'practice';
    issues.push(legal ? { rule: r.rule, field, code, severity } : { field, code, severity: 'warning' });
  };

  for (const r of rules.requirements) {
    if (!applies(r)) continue;
    const s = input.supplier;
    switch (r.field) {
      case 'supplier_name':
        if (blank(s.legalName)) add(r, 'supplier', 'nameMissing', 'error');
        break;
      case 'supplier_address':
        if (noAddress(s.address)) add(r, 'supplier', 'addressIncomplete', 'error');
        break;
      case 'supplier_company_id':
        // Sole traders often have no register number (GB), so this stays a warning.
        if (blank(s.ico)) add(r, 'supplier', 'companyIdMissing', 'warning');
        break;
      case 'supplier_vat_id':
        if (blank(s.dic)) add(r, 'supplier', 'dicMissing', 'error');
        break;
      case 'customer_name':
        if (!c) add(r, 'customer', 'customerMissing', 'error');
        else if (blank(c.legalName)) add(r, 'customer', 'nameMissing', 'error');
        break;
      case 'customer_address':
        if (c && noAddress(c.address)) add(r, 'customer', 'addressIncomplete', 'error');
        else if (!c) add(r, 'customer', 'customerMissing', 'error');
        break;
      case 'customer_vat_id':
        // Reverse charge cannot be shown without the buyer's number; for a plain
        // B2B sale the buyer may simply not be registered, so it stays a warning.
        if (c && blank(c.dic)) {
          if (input.reverseCharge) add(r, 'customer', 'dicMissingReverse', 'error');
          else add(r, 'customer', 'customerTaxIdMissing', 'warning');
        }
        break;
      case 'line_description':
        if (input.lines.length === 0) add(r, 'lines', 'noLines', 'error');
        else if (input.lines.some((l) => blank(l.description))) add(r, 'lines', 'lineNameMissing', 'error');
        break;
      case 'line_quantity':
        if (input.lines.some((l) => !l.quantity)) add(r, 'lines', 'zeroQuantity', 'warning');
        break;
      default:
        // Number, dates, title, tax lines and totals: printed by the generator.
        break;
    }
  }
  // An invoice without items is a mistake even where no rule names the lines.
  if (input.lines.length === 0 && !seen.has('lines:noLines')) issues.push({ field: 'lines', code: 'noLines', severity: 'error' });
  return issues;
}
