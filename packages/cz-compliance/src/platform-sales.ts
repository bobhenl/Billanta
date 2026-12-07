/**
 * Billanta's own sales (plans and add-ons), not the users' invoices: who may
 * buy, how the sale is treated for Czech VAT, and what the platform invoice
 * says about it. Shared by the backend checkout gate and the /pricing page,
 * so the price list never offers what the till refuses.
 *
 * The seller is a Czech business that is not a VAT payer but an identified
 * person (§ 6i ZDPH). Every sale is B2B:
 * - CZ buyer: a domestic supply, no VAT (not a payer).
 * - Other EU buyer: place of supply at the buyer (§ 9 odst. 1 ZDPH,
 *   art. 44 Directive 2006/112/EC), the buyer accounts for the VAT
 *   (art. 196), the invoice says "daň odvede zákazník" (§ 29 odst. 2
 *   písm. c) ZDPH) and the sale goes into the souhrnné hlášení.
 * - Buyer outside the EU: place of supply outside the EU (§ 9 odst. 1), so
 *   not subject to Czech VAT at all.
 * Consumers are refused everywhere: the UK has no registration threshold for
 * a foreign seller of digital services to consumers, and AU, NZ, SG and CA
 * have thresholds that would have to be watched. See docs/legal/selling-abroad.md.
 */
import type { TaxIdField } from './country-profile.js';
import { taxIdFields } from './country-profile.js';
import { isEuCountry } from './vat-status.js';

export type PlatformVatTreatment = 'domestic' | 'eu_reverse_charge' | 'outside_eu';

/**
 * Countries outside the EU whose companies may buy, with a business or tax
 * number their country pack validates. CH and LI are held back (the Swiss
 * VAT registration duty counts worldwide turnover), as is everyone else
 * until someone checks their rules.
 */
export const NON_EU_BUYER_COUNTRIES = ['GB', 'AU', 'NZ', 'CA', 'US', 'SG', 'HK'] as const;

const upper = (c: string | null | undefined) => (c ?? '').trim().toUpperCase();

/** How a sale to a company in `country` is treated, or null when we don't sell there yet. */
export function platformVatTreatment(country: string | null | undefined): PlatformVatTreatment | null {
  const c = upper(country);
  if (c === 'CZ') return 'domestic';
  if (isEuCountry(c)) return 'eu_reverse_charge';
  return (NON_EU_BUYER_COUNTRIES as readonly string[]).includes(c) ? 'outside_eu' : null;
}

/** A business or tax number that passed its pack's format and checksum test. */
export interface BusinessIdProof {
  /** `company` (ABN, EIN, UEN, BR…) or `vat` (GB VAT, NZ GST, CA GST/HST…). */
  kind: 'company' | 'vat';
  /** Where it is stored on the tenant: `ico`, `dic` or a `tax_ids` key. */
  key: string;
  /** English label of the pack (ABN, EIN…), for the evidence row and the invoice. */
  label: string;
  /** Normalised value. */
  value: string;
}

/**
 * The valid business numbers of a company outside the EU, VAT / GST number
 * first. Only `company` and `vat` kinds count: a US SSN or ITIN identifies a
 * person, not a business, and is never proof of one.
 */
export function nonEuBusinessIds(
  country: string | null | undefined,
  t: { ico: string | null; dic: string | null; taxIds?: Record<string, string> | null },
): BusinessIdProof[] {
  const fields = taxIdFields(upper(country)).filter((f): f is TaxIdField & { kind: 'company' | 'vat' } => f.kind === 'company' || f.kind === 'vat');
  const raw = (f: TaxIdField) => (f.column === 'ico' ? t.ico : f.column === 'dic' ? t.dic : t.taxIds?.[f.key]) ?? '';
  const out: BusinessIdProof[] = [];
  for (const f of fields) {
    const input = raw(f).trim();
    if (!input) continue;
    const value = f.normalize(input);
    if (f.validate(value)) out.push({ kind: f.kind, key: f.key, label: f.label.en, value });
  }
  return out.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'vat' ? -1 : 1));
}

/**
 * The Stripe customer tax ID type for a proven number, so it prints in the
 * invoice header. Null where Stripe has no type (UK company number, odd UK
 * VAT forms); those go on the invoice as a custom field instead.
 * Types: https://docs.stripe.com/billing/customer/tax-ids (checked 2026-12-07).
 */
export function stripeTaxIdFor(country: string, id: Pick<BusinessIdProof, 'kind' | 'key' | 'value'>): { type: string; value: string } | null {
  const c = upper(country);
  const v = id.value;
  if (isEuCountry(c)) return id.kind === 'vat' ? { type: 'eu_vat', value: v } : null;
  // Only the main company / VAT number; a second one in tax_ids (CA QST, a US state ID) has its own type or none.
  if (id.key !== 'ico' && id.key !== 'dic') return null;
  switch (`${c}:${id.kind}`) {
    case 'GB:vat':
      return /^\d{9}$/.test(v) ? { type: 'gb_vat', value: `GB${v}` } : null;
    case 'AU:company':
      return { type: 'au_abn', value: v };
    case 'NZ:vat':
      return { type: 'nz_gst', value: v };
    case 'NZ:company':
      return { type: 'nz_bn', value: v };
    case 'CA:company':
      return { type: 'ca_bn', value: v };
    case 'CA:vat':
      return { type: 'ca_gst_hst', value: v };
    case 'SG:company':
      return { type: 'sg_uen', value: v };
    case 'SG:vat':
      return { type: 'sg_gst', value: v };
    case 'HK:company':
      return { type: 'hk_br', value: v.slice(0, 8) };
    case 'US:company':
      return { type: 'us_ein', value: v };
    default:
      return null;
  }
}

const NOTES: Record<Exclude<PlatformVatTreatment, 'domestic'>, { cs: string; sk: string; en: string }> = {
  // § 29 odst. 2 písm. c) ZDPH wants the Czech words; art. 226(11a) Directive 2006/112/EC the "Reverse charge" mention.
  eu_reverse_charge: {
    cs: 'Daň odvede zákazník. Místo plnění v jiném členském státě EU (§ 9 odst. 1 ZDPH).',
    sk: 'Prenesenie daňovej povinnosti – daň odvedie zákazník (čl. 196 smernice 2006/112/ES).',
    en: 'Reverse charge – VAT to be accounted for by the customer (Article 196 of Directive 2006/112/EC).',
  },
  outside_eu: {
    cs: 'Plnění nepodléhá DPH v ČR – místo plnění mimo EU (§ 9 odst. 1 ZDPH).',
    sk: 'Plnenie nepodlieha DPH v Českej republike – miesto plnenia mimo EÚ.',
    en: 'Outside the scope of Czech VAT – place of supply outside the EU (Section 9(1) of the Czech VAT Act).',
  },
};

/**
 * The VAT note for the footer of a platform invoice: the Czech wording the
 * law asks for, then the same in Slovak for a Slovak reader or in English for
 * everyone else. Null for a Czech buyer, whose invoice needs no note.
 */
export function platformInvoiceNote(treatment: PlatformVatTreatment, lang: string | null | undefined): string | null {
  if (treatment === 'domestic') return null;
  const note = NOTES[treatment];
  if (lang === 'cs') return note.cs;
  return `${note.cs}\n${lang === 'sk' ? note.sk : note.en}`;
}
