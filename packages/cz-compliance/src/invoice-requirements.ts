import { taxIdFields } from './country-profile.js';
import { countryPack } from './countries/index.js';
import type { CountryPack, InvoiceField, InvoiceRequirement } from './countries/types.js';
import type { IsdocParty } from './isdoc-generator.js';
import { buyerKind, type VatStatus } from './vat-status.js';

/**
 * Mandatory content of a CZ/SK document, checked before issuing. Which law
 * applies depends on the supplier's VAT status and on the buyer:
 *
 * - Supplier, always: §435 občanského zákoníku (CZ) / §3a Obchodného zákonníka (SK).
 * - Plátce, tax document: §29 zákona o DPH (CZ) / §74 zákona o DPH (SK).
 * - Identifikovaná osoba: a tax document only for a service to a business in
 *   another EU state (§28/3 ZDPH); then the buyer's name, seat (§29/4) and
 *   VAT ID (§29/1d) are required. Private persons and buyers outside the EU:
 *   no VAT rules.
 * - Neplátce: no VAT rules at all.
 *
 * Only the data a user can forget is checked; the document layout (number,
 * dates, VAT recap, the "daň odvede zákazník" note) comes from the generator.
 *
 * Any other country with a pack (DE, AT, CH…) is checked against the pack's
 * `invoice.requirements` instead, see `checkPackRequirements`.
 */
export interface InvoiceRequirementsInput {
  supplier: IsdocParty & { registryNote?: string };
  /** `isPerson`: a private individual (contacts.is_person); unset = guessed from missing IČO and DIČ. */
  customer?: IsdocParty & { isPerson?: boolean };
  /** The supplier's VAT status; wins over `vatPayer`. */
  vatStatus?: VatStatus;
  /** Legacy: true = plátce, false = neplátce. Used only when `vatStatus` is missing. */
  vatPayer?: boolean;
  reverseCharge?: boolean;
  /** Pro forma and quotes are not tax documents; only the civil-law rules apply. */
  taxDocument: boolean;
  lines: { description: string; quantity: number }[];
  /** The supplier's tax country (tenants.country). Default: the supplier address country, else CZ. */
  country?: string;
  /** Pack tax IDs kept outside ico/dic, keyed like `taxIdFields` (DE Steuernummer under `tax`). */
  supplierTaxIds?: Record<string, string | null | undefined>;
  /** Total incl. tax, for thresholds (AT recipient UID above EUR 10,000, simplified invoices). */
  total?: { amount: number; currency: string };
}

export interface RequirementIssue {
  /** Legal basis, e.g. "§29/1c ZDPH". Missing when no law requires it (a plain practical check). */
  rule?: string;
  field: 'supplier' | 'customer' | 'lines';
  code: string;
  severity: 'error' | 'warning';
}

const blank = (v: string | undefined) => !v?.trim();
/** Street or city missing, or an e-mail typed where the street should be. */
const noAddress = (a: IsdocParty['address'] | undefined) => blank(a?.street) || blank(a?.city) || /@/.test(a?.street ?? '');

export function checkInvoiceRequirements(input: InvoiceRequirementsInput): RequirementIssue[] {
  const issues: RequirementIssue[] = [];
  const status: VatStatus = input.vatStatus ?? (input.vatPayer ? 'payer' : 'non_payer');
  const supplierCountry = (input.country || input.supplier.address?.countryCode)?.toUpperCase() || 'CZ';
  const pack = supplierCountry === 'CZ' || supplierCountry === 'SK' ? undefined : countryPack(supplierCountry);
  if (pack) return checkPackRequirements(pack, input, status);
  const sk = supplierCountry === 'SK';
  const civil = sk ? '§3a ObZ' : '§435 OZ';
  const add = (rule: string | undefined, field: RequirementIssue['field'], code: string, severity: RequirementIssue['severity'] = 'error') =>
    issues.push(rule ? { rule, field, code, severity } : { field, code, severity });

  const c = input.customer;
  const payer = status === 'payer';
  const tax = input.taxDocument && payer;
  // An identified person's only tax document: a service to a business in another EU state.
  const euService = status === 'identified' && input.taxDocument && !!c && buyerKind(supplierCountry, c) === 'eu_business';
  const vatLaw = sk ? '§74/1 ZoDPH' : '§29/1 ZDPH';
  // Slovak §7a registrants: the paragraph is cited without the letter (less specific rather than wrong).
  const eu = sk
    ? { dic: '§74 ZoDPH', name: '§74 ZoDPH', seat: '§74 ZoDPH', buyerDic: '§74 ZoDPH', lines: '§74 ZoDPH' }
    : { dic: '§29/1b ZDPH', name: '§29/1c ZDPH', seat: '§29/4 ZDPH', buyerDic: '§29/1d ZDPH', lines: '§29/1f ZDPH' };

  const s = input.supplier;
  if (blank(s.legalName)) add(civil, 'supplier', 'nameMissing');
  if (blank(s.address?.street) || blank(s.address?.city)) add(civil, 'supplier', 'addressIncomplete');
  if (blank(s.ico)) add(civil, 'supplier', 'icoMissing', 'warning');
  if (tax && blank(s.dic)) add(vatLaw, 'supplier', 'dicMissing');
  if (euService && blank(s.dic)) add(eu.dic, 'supplier', 'dicMissing');
  if (!sk && !payer && blank(s.registryNote)) add(civil, 'supplier', 'registryMissing', 'warning');

  if (payer) {
    // Plátce: §29 ZDPH / §74 ZoDPH, unchanged.
    if (!c) add(vatLaw, 'customer', 'customerMissing');
    else {
      if (blank(c.legalName)) add(vatLaw, 'customer', 'nameMissing');
      if (noAddress(c.address)) add(vatLaw, 'customer', 'addressIncomplete', tax ? 'error' : 'warning');
      // Reverse charge needs the buyer's VAT number (§92a ZDPH, §69 ZoDPH; EU supplies §64 ZDPH).
      if (tax && input.reverseCharge && blank(c.dic)) add(vatLaw, 'customer', 'dicMissingReverse');
      else if (tax && c.isVatPayer && blank(c.dic)) add(vatLaw, 'customer', 'dicMissing', 'warning');
    }
    if (input.lines.length === 0) add(vatLaw, 'lines', 'noLines');
    if (input.lines.some((l) => blank(l.description))) add(vatLaw, 'lines', 'lineNameMissing');
    if (input.lines.some((l) => !l.quantity)) add(vatLaw, 'lines', 'zeroQuantity', 'warning');
    return issues;
  }

  if (euService && c) {
    if (blank(c.legalName)) add(eu.name, 'customer', 'nameMissing');
    if (noAddress(c.address)) add(eu.seat, 'customer', 'addressIncomplete');
    if (blank(c.dic)) add(eu.buyerDic, 'customer', 'dicMissingReverse');
  } else if (!c) {
    // No law asks a non-payer for the buyer; a document without one is still most likely a mistake.
    add(undefined, 'customer', 'customerMissing', 'warning');
  }

  const linesRule = euService ? eu.lines : undefined;
  if (input.lines.length === 0) add(linesRule, 'lines', 'noLines');
  if (input.lines.some((l) => blank(l.description))) add(linesRule, 'lines', 'lineNameMissing', euService ? 'error' : 'warning');
  if (input.lines.some((l) => !l.quantity)) add(linesRule, 'lines', 'zeroQuantity', 'warning');
  return issues;
}

/** Fields the invoice generator always prints (number, dates, rates, totals); a user cannot leave them out. */
const CHECKED_FIELDS = new Set<InvoiceField>([
  'supplier_name',
  'supplier_address',
  'supplier_company_id',
  'supplier_vat_id',
  'supplier_tax_id',
  'customer_name',
  'customer_address',
  'customer_vat_id',
  'line_description',
  'line_quantity',
]);

/**
 * The pack's mandatory invoice content (§ 14 Abs. 4 UStG, § 11 UStG AT,
 * Art. 26 MWSTG…). A VAT-registered supplier's tax invoice gets every rule
 * whose `when` and `minTotal` apply. An identified person issuing to a
 * business in another EU state gets the cross-border rules and its own VAT
 * number. Everyone else gets the practical checks only, without a rule.
 * A rule cited as 'practice' (HK has no invoice law) gives a warning
 * without a rule.
 */
export function checkPackRequirements(pack: CountryPack, input: InvoiceRequirementsInput, status: VatStatus): RequirementIssue[] {
  const issues: RequirementIssue[] = [];
  const seen = new Set<string>();
  const add = (rule: string | undefined, field: RequirementIssue['field'], code: string, severity: RequirementIssue['severity'] = 'error') => {
    const key = `${field}:${code}`;
    if (seen.has(key)) return;
    seen.add(key);
    if (rule === 'practice') issues.push({ field, code, severity: 'warning' });
    else issues.push(rule ? { rule, field, code, severity } : { field, code, severity });
  };
  const c = input.customer;
  const s = input.supplier;
  const kind = c ? buyerKind(pack.code, c) : undefined;
  const business = kind === 'domestic_business' || kind === 'eu_business' || kind === 'foreign_business';
  const crossBorder = kind === 'eu_business';
  const taxNumberKey = taxIdFields(pack.code).find((f) => f.kind === 'tax' && f.column === 'tax_ids')?.key;
  const taxNumber = taxNumberKey ? input.supplierTaxIds?.[taxNumberKey] ?? undefined : undefined;
  const filled = (field: InvoiceField): boolean => {
    if (field === 'supplier_vat_id') return !blank(s.dic);
    if (field === 'supplier_tax_id') return !blank(taxNumber);
    if (field === 'supplier_company_id') return !blank(s.ico);
    return false;
  };

  const total = input.total;
  const threshold = pack.invoice.simplifiedThreshold;
  // An unknown total or another currency cannot prove the invoice is below a threshold, so the rule applies.
  const above = (limit: number, currency: string, atLimit = false) =>
    !total || total.currency.toUpperCase() !== currency || total.amount > limit || (atLimit && total.amount === limit);
  const applies = (r: InvoiceRequirement): boolean => {
    if (r.minTotal !== undefined && !above(r.minTotal, pack.currency)) return false;
    switch (r.when) {
      case 'tax_registered':
        return status === 'payer';
      case 'b2b':
        return business;
      case 'cross_border':
        // The buyer's VAT number also matters whenever the buyer accounts for the tax (reverse charge).
        return crossBorder || (r.field === 'customer_vat_id' && !!input.reverseCharge);
      case 'above_simplified_threshold':
        return !threshold || above(threshold.amount, threshold.currency, threshold.fullRulesAtAmount);
      default:
        return true;
    }
  };

  const vatInvoice = input.taxDocument && status === 'payer';
  const euService = input.taxDocument && status === 'identified' && crossBorder;
  const rules = vatInvoice
    ? pack.invoice.requirements.filter(applies)
    : euService
      ? // Art. 226(3)-(4): the identified person's VAT number and the buyer's, even
        // where the pack asks for them only from registered suppliers or any business buyer.
        pack.invoice.requirements.filter(
          (r) =>
            (r.field === 'supplier_vat_id' && r.when === 'tax_registered') ||
            (applies(r) && (r.when === 'cross_border' || r.field === 'supplier_vat_id' || r.field === 'customer_vat_id'))
        )
      : [];

  for (const r of rules) {
    if (!CHECKED_FIELDS.has(r.field)) continue;
    switch (r.field) {
      case 'supplier_name':
        if (blank(s.legalName)) add(r.rule, 'supplier', 'nameMissing');
        break;
      case 'supplier_address':
        if (blank(s.address?.street) || blank(s.address?.city)) add(r.rule, 'supplier', 'addressIncomplete');
        break;
      case 'supplier_company_id':
        // Sole traders often have no register number (GB, DK…), so this stays a warning.
        if (blank(s.ico)) add(r.rule, 'supplier', 'companyIdMissing', 'warning');
        break;
      case 'supplier_vat_id':
      case 'supplier_tax_id':
        if (filled(r.field) || (r.or && filled(r.or))) break;
        // DK: the CVR number stands in for the VAT number, so the issue is still "VAT number missing".
        if (r.or) add(r.rule, 'supplier', r.or === 'supplier_company_id' ? 'dicMissing' : 'vatIdOrTaxNumberMissing');
        else add(r.rule, 'supplier', r.field === 'supplier_vat_id' ? 'dicMissing' : 'taxNumberMissing');
        break;
      case 'customer_name':
        if (!c) add(r.rule, 'customer', 'customerMissing');
        else if (blank(c.legalName)) add(r.rule, 'customer', 'nameMissing');
        break;
      case 'customer_address':
        if (!c) add(r.rule, 'customer', 'customerMissing');
        else if (noAddress(c.address)) add(r.rule, 'customer', 'addressIncomplete');
        break;
      case 'customer_vat_id':
        if (!c || !blank(c.dic)) break;
        // Reverse charge and intra-EU supplies cannot go out without it; elsewhere the buyer may simply have none.
        // A seller outside the EU (GB) needs it only for some supplies to an EU buyer (NI goods), which
        // the form cannot tell from a service outside the scope of its VAT, so that stays a warning.
        if (input.reverseCharge || (r.when === 'cross_border' && pack.euMember)) add(r.rule, 'customer', 'dicMissingReverse');
        else add(r.rule, 'customer', 'dicMissing', 'warning');
        break;
      case 'line_description':
        if (input.lines.length === 0) add(r.rule, 'lines', 'noLines');
        else if (input.lines.some((l) => blank(l.description))) add(r.rule, 'lines', 'lineNameMissing');
        break;
      case 'line_quantity':
        if (input.lines.some((l) => !l.quantity)) add(r.rule, 'lines', 'zeroQuantity', 'warning');
        break;
    }
  }

  // The practical checks every document gets, with or without a law behind them.
  if (blank(s.legalName)) add(undefined, 'supplier', 'nameMissing');
  if (blank(s.address?.street) || blank(s.address?.city)) add(undefined, 'supplier', 'addressIncomplete', 'warning');
  if (!c) add(undefined, 'customer', 'customerMissing', 'warning');
  if (input.lines.length === 0) add(undefined, 'lines', 'noLines');
  if (input.lines.some((l) => blank(l.description))) add(undefined, 'lines', 'lineNameMissing', 'warning');
  if (input.lines.some((l) => !l.quantity)) add(undefined, 'lines', 'zeroQuantity', 'warning');
  return issues;
}
