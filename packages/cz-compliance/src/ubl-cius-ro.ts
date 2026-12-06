/**
 * RO e-Factura: UBL 2.1 in the Romanian CIUS (CIUS-RO 1.0.1), built with the
 * same generator as the Peppol export (ubl-generator.ts) plus the national
 * rules of OMF 4092/2022 (which replaced the CIUS of OMF 1366/2021):
 *
 * - BR-RO-030: an invoice in another currency also states the VAT total in
 *   lei (BT-6 = RON, BT-111);
 * - BR-RO-110: a Romanian address carries its county as ISO 3166-2:RO
 *   (BT-39 / BT-54), derived here from the postal code;
 * - BR-RO-100: in Bucharest (RO-B) the city is the sector;
 * - BR-RO-065: a seller without a VAT number gives its CUI as the tax
 *   registration identifier (BT-32);
 * - BR-RO-120: the buyer has a legal registration identifier (BT-47) or a
 *   VAT number. A Romanian company's is its CUI; a private person without a
 *   CNP is written as thirteen zeros, the value ANAF accepts for B2C;
 * - BR-RO-L…: length limits, BR-RO-010: the number contains a digit.
 *
 * The file is submitted by the company itself in SPV (the free MF
 * applications or the API, OMF 1365/2021); Billanta only produces it.
 * See docs/country-packs.md for the sources.
 */
import { EInvoiceRefusal } from './einvoice-refusal.js';
import type { IsdocInvoiceInput, IsdocParty } from './isdoc-generator.js';
import { generateUblInvoiceXml, type UblAddressExtra, type UblOptions } from './ubl-generator.js';

export const CIUS_RO_CUSTOMIZATION_ID = 'urn:cen.eu:en16931:2017#compliant#urn:efactura.mfinante.ro:CIUS-RO:1.0.1';

/** CNP placeholder for a private buyer without one (B2C e-Factura since 2025). */
export const RO_ANONYMOUS_BUYER_ID = '0000000000000';

/**
 * County (ISO 3166-2:RO) by the first two digits of the six-digit postal
 * code (Poșta Română's postal code system, 2003). 01–06 are the Bucharest
 * sectors.
 */
const COUNTY_BY_POSTAL_PREFIX: Record<string, string> = {
  '07': 'IF', '08': 'GR', '10': 'PH', '11': 'AG', '12': 'BZ', '13': 'DB', '14': 'TR',
  '20': 'DJ', '21': 'GJ', '22': 'MH', '23': 'OT', '24': 'VL',
  '30': 'TM', '31': 'AR', '32': 'CS', '33': 'HD',
  '40': 'CJ', '41': 'BH', '42': 'BN', '43': 'MM', '44': 'SM', '45': 'SJ',
  '50': 'BV', '51': 'AB', '52': 'CV', '53': 'HR', '54': 'MS', '55': 'SB',
  '60': 'BC', '61': 'NT', '62': 'VN',
  '70': 'IS', '71': 'BT', '72': 'SV', '73': 'VS',
  '80': 'GL', '81': 'BR', '82': 'TL',
  '90': 'CT', '91': 'CL', '92': 'IL',
};

/** Where a Romanian postal code is: its county code, and the sector for Bucharest. */
export function romanianPostalArea(postalCode: string | undefined): { county: string; sector?: number } | undefined {
  const code = postalCode?.replace(/\s+/g, '') ?? '';
  if (!/^\d{6}$/.test(code)) return undefined;
  const prefix = code.slice(0, 2);
  if (prefix >= '01' && prefix <= '06') return { county: 'RO-B', sector: Number(prefix) };
  const county = COUNTY_BY_POSTAL_PREFIX[prefix];
  return county ? { county: `RO-${county}` } : undefined;
}

/**
 * BR-RO-100 names the sectors "Sector 1" … "Sector 6". The validators used in
 * SPV are reported to compare without spaces in capitals, so SECTOR1 is the
 * form both readings accept. Confirm against the schematron when it can be
 * downloaded (docs/country-packs.md).
 */
export function bucharestSectorName(sector: number): string {
  return `SECTOR${sector}`;
}

const isRomanian = (party: IsdocParty) => party.address?.countryCode?.trim().toUpperCase() === 'RO';

function addressExtra(party: IsdocParty): UblAddressExtra | undefined {
  if (!isRomanian(party)) return undefined;
  const area = romanianPostalArea(party.address.postalCode);
  if (!area) return undefined;
  return area.sector ? { subentity: area.county, city: bucharestSectorName(area.sector) } : { subentity: area.county };
}

const vatId = (party: IsdocParty) => party.dic?.replace(/\s+/g, '').toUpperCase() || undefined;
const cui = (party: IsdocParty) => party.ico?.replace(/\s+/g, '').toUpperCase().replace(/^RO/, '') || undefined;

export interface CiusRoOptions extends Pick<UblOptions, 'reverseCharge' | 'prepaidAmount' | 'documentType' | 'precedingInvoice' | 'paymentMethod' | 'paymentMethodLabel'> {
  /** A private person: without a CNP on file the buyer gets RO_ANONYMOUS_BUYER_ID (BT-47). */
  customerIsPerson?: boolean;
}

export interface CiusRoIssue {
  /** BR-RO rule (OMF 4092/2022) or EN 16931 rule. */
  rule: string;
  code: string;
}

/**
 * What would make ANAF reject the file, checked before it is built. The
 * rules the generator fulfils by construction are not repeated here.
 */
export function checkCiusRo(input: IsdocInvoiceInput, options: CiusRoOptions = {}): CiusRoIssue[] {
  const issues: CiusRoIssue[] = [];
  const add = (rule: string, code: string) => issues.push({ rule, code });
  if (!/\d/.test(input.invoiceNumber ?? '')) add('BR-RO-010', 'ro_number_without_digit');
  if (input.invoiceNumber.length > 200) add('BR-RO-L200', 'ro_number_too_long');
  if (!input.lineItems?.length) add('BR-16', 'ro_no_lines');

  for (const [party, role] of [
    [input.supplier, 'supplier'],
    [input.customer, 'customer'],
  ] as const) {
    const a = party.address;
    const street = [a?.street, a?.houseNumber].filter(Boolean).join(' ');
    if (!street.trim()) add('BR-RO-080', `ro_${role}_street_missing`);
    else if (street.length > 150) add('BR-RO-L150', `ro_${role}_street_too_long`);
    if (!a?.city?.trim()) add('BR-RO-090', `ro_${role}_city_missing`);
    else if (a.city.length > 50) add('BR-RO-L050', `ro_${role}_city_too_long`);
    if ((a?.postalCode ?? '').length > 20) add('BR-RO-L020', `ro_${role}_postal_code_too_long`);
    if (!party.legalName?.trim()) add(role === 'supplier' ? 'BR-06' : 'BR-07', `ro_${role}_name_missing`);
    else if (party.legalName.length > 200) add('BR-RO-L200', `ro_${role}_name_too_long`);
    if (isRomanian(party) && !romanianPostalArea(a.postalCode)) add('BR-RO-110', `ro_${role}_county_unknown`);
  }

  const vatPayer = input.supplier.isVatPayer ?? input.lineItems?.some((l) => l.vatRatePercent > 0);
  if (!vatId(input.supplier) && !cui(input.supplier)) add('BR-RO-065', 'ro_supplier_tax_id_missing');
  else if (vatPayer && !vatId(input.supplier)) add(options.reverseCharge ? 'BR-AE-02' : 'BR-S-02', 'ro_supplier_vat_missing');
  if (vatPayer && options.reverseCharge && !vatId(input.customer)) add('BR-AE-02', 'ro_customer_vat_missing');
  if (!vatId(input.customer) && !cui(input.customer) && !options.customerIsPerson) add('BR-RO-120', 'ro_customer_id_missing');

  if (input.currency !== 'RON' && !(input.localCurrency === 'RON' && (input.exchangeRate ?? 0) > 0)) {
    add('BR-RO-030', 'ro_exchange_rate_missing');
  }
  if ((input.note ?? '').length > 300) add('BR-RO-L300', 'ro_note_too_long');
  return issues;
}

/**
 * The CIUS-RO XML of an invoice or credit note. Throws an EInvoiceRefusal
 * with the first issue `checkCiusRo` finds.
 */
export function generateCiusRoXml(input: IsdocInvoiceInput, options: CiusRoOptions = {}): string {
  const [issue] = checkCiusRo(input, options);
  if (issue) throw new EInvoiceRefusal(issue.code, issue.rule);
  const vatPayer = input.supplier.isVatPayer ?? input.lineItems.some((l) => l.vatRatePercent > 0);
  const { customerIsPerson, ...ubl } = options;
  return generateUblInvoiceXml(
    // A Peppol-only habit, the variable symbol in the note, means nothing in Romania.
    { ...input, variableSymbol: undefined },
    {
      ...ubl,
      customizationId: CIUS_RO_CUSTOMIZATION_ID,
      profileId: null,
      taxCurrency: input.currency !== 'RON' ? { code: 'RON', rate: input.exchangeRate! } : undefined,
      addresses: { supplier: addressExtra(input.supplier), customer: addressExtra(input.customer) },
      // BR-O-02 forbids the VAT number of a seller outside VAT, BR-RO-065 still wants an identifier.
      supplierTaxRegistrationId: !vatPayer || !vatId(input.supplier) ? cui(input.supplier) : undefined,
      customerLegalId: customerIsPerson && !cui(input.customer) && !vatId(input.customer) ? RO_ANONYMOUS_BUYER_ID : undefined,
      itemNameMaxLength: 100,
    },
  );
}
