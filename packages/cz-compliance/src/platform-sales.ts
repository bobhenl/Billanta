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
 *   not subject to Czech VAT at all. CH / LI and JP add a line about their
 *   own tax (platformInvoiceNote).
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
 * number their country pack validates. Everyone else is held back until
 * someone checks their rules.
 * - CH, LI: a foreign provider of electronic services owes Swiss VAT on
 *   sales to non-registered buyers only once its worldwide turnover reaches
 *   CHF 100,000 (ESTV, "VAT liability of foreign companies"); LI is in the
 *   same VAT area. Below that any business may buy. The admin figure
 *   GET /api/v1/admin/billing/worldwide-revenue watches the limit.
 * - JP: B2B "electronic services" from a foreign provider are taxed by
 *   reverse charge at the Japanese buyer (特定課税仕入れ, Consumption Tax Act
 *   art. 2(1)(viii-4) and art. 5(1)); see JP_REVERSE_CHARGE below.
 */
export const NON_EU_BUYER_COUNTRIES = ['GB', 'AU', 'NZ', 'CA', 'US', 'SG', 'HK', 'CH', 'LI', 'JP'] as const;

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
    case 'CH:vat':
      return { type: 'ch_vat', value: v };
    case 'CH:company':
      return { type: 'ch_uid', value: v };
    // The LI company number is the Handelsregister number, not a UID, so it has no type.
    case 'LI:vat':
      return { type: 'li_vat', value: v };
    case 'JP:vat':
      return { type: 'jp_trn', value: v };
    case 'JP:company':
      return { type: 'jp_cn', value: v };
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
 * Swiss and Liechtenstein buyers. Billanta is not registered for MWST. A
 * service from an unregistered foreign business with the place of supply in
 * CH is subject to the acquisition tax (Bezugsteuer, Art. 45 Abs. 1 lit. a
 * MWSTG; the LI MWSTG has the same article), which the buyer pays if it is
 * MWST-registered or buys more than CHF 10,000 of such services a year
 * (Art. 45 Abs. 2). Worded as "where it applies": we don't know which is
 * true for a given buyer. https://www.fedlex.admin.ch/eli/cc/2009/615/de#art_45
 */
const CH_LI_NOTE =
  'Supplier not registered for Swiss / Liechtenstein VAT. Where acquisition tax (Bezugsteuer, Art. 45 MWSTG) applies, it is accounted for by the customer.';

/**
 * Japan. A foreign provider of B2B electronic services (事業者向け電気通信利用役務の提供)
 * must tell the buyer in advance that the buyer pays the consumption tax
 * (Consumption Tax Act art. 62, Basic Circular 5-8-2). NTA, 国境を越えた役務の提供に係る
 * 消費税の課税に関するＱ＆Ａ (rev. 2026-06), 問20 gives the Japanese wording as an
 * example; 問21 says the buyer owes the tax even if the notice is missing.
 * https://www.nta.go.jp/publication/pamph/pdf/cross-QA.pdf (checked 2026-12-07).
 * It goes on the invoice and, before payment, on the Checkout page
 * (platformCheckoutNotice).
 */
export const JP_REVERSE_CHARGE = {
  en: 'Japanese consumption tax: reverse charge – the customer is liable to pay the consumption tax (Consumption Tax Act art. 62).',
  ja: '日本の消費税のリバースチャージ方式の対象取引です。日本の消費税は役務の提供を受けた貴社が納税することとなります。',
} as const;

function countryLines(country: string | null | undefined): string[] {
  const c = upper(country);
  if (c === 'CH' || c === 'LI') return [CH_LI_NOTE];
  if (c === 'JP') return [JP_REVERSE_CHARGE.en, JP_REVERSE_CHARGE.ja];
  return [];
}

/**
 * The VAT note for the footer of a platform invoice: the Czech wording the
 * law asks for, then the same in Slovak for a Slovak reader or in English for
 * everyone else, then what the buyer's own country wants said (CH / LI, JP).
 * Null for a Czech buyer, whose invoice needs no note.
 */
export function platformInvoiceNote(
  treatment: PlatformVatTreatment,
  lang: string | null | undefined,
  country?: string | null,
): string | null {
  if (treatment === 'domestic') return null;
  const note = NOTES[treatment];
  const lines = [note.cs];
  if (lang !== 'cs') lines.push(lang === 'sk' ? note.sk : note.en);
  if (treatment === 'outside_eu') lines.push(...countryLines(country));
  return lines.join('\n');
}

/** What Checkout must show before payment, or null: the Japanese reverse-charge notice ("in advance", art. 62). */
export function platformCheckoutNotice(country: string | null | undefined): string | null {
  return upper(country) === 'JP' ? `${JP_REVERSE_CHARGE.en}\n${JP_REVERSE_CHARGE.ja}` : null;
}
