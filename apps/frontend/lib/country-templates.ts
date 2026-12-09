import {
  countryInvoiceSample,
  countryPack,
  isActiveCountry,
  localized,
  reverseChargeWording,
  sampleNames,
  smallBusinessNote,
  type CountryInvoiceSample
} from '@faktur/cz-compliance';

/**
 * The invoice templates a visitor from a pack country gets on
 * /invoice-templates, in place of the Czech and Slovak set (non-VAT payer,
 * VAT payer, proforma, credit note, domestic reverse charge, identified
 * person). Each one reuses the URL of the Czech template it stands for, so
 * the page, its metadata and the editor preset (`?template=`) stay the same;
 * which ones exist and what they are called comes from the country's pack.
 * CZ and SK keep their own set (null here).
 */

export type TemplateSlug = 'non-vat-payer' | 'vat-payer' | 'proforma-invoice' | 'credit-note' | 'reverse-charge' | 'identified-person';

/**
 * registered: invoice with the country's tax; unregistered: without it (small
 * business, below the registration threshold, US seller with no sales tax to
 * collect); plain: a country without a general consumption tax; euReverseCharge:
 * a service to a business in another EU member state.
 */
export type CountryTemplateKind = 'registered' | 'unregistered' | 'plain' | 'proforma' | 'creditNote' | 'euReverseCharge';
export type CountryTemplate = { slug: TemplateSlug; kind: CountryTemplateKind };

/** The pack countries' templates, null for CZ and SK, empty for a code without a pack. */
export function countryTemplates(country: string): readonly CountryTemplate[] | null {
  const code = country.trim().toUpperCase();
  if (isActiveCountry(code)) return null;
  const pack = countryPack(code);
  if (!pack) return [];
  const tax = pack.indirectTax;
  const list: CountryTemplate[] = [];
  if (tax.kind === 'none') list.push({ slug: 'non-vat-payer', kind: 'plain' });
  else {
    list.push({ slug: 'vat-payer', kind: 'registered' });
    // Only where the pack says a business can trade without the tax; US sales tax is owed only where a state's rules say so.
    if (tax.smallBusiness || tax.registrationThreshold || tax.kind === 'sales_tax') list.push({ slug: 'non-vat-payer', kind: 'unregistered' });
  }
  list.push({ slug: 'proforma-invoice', kind: 'proforma' }, { slug: 'credit-note', kind: 'creditNote' });
  if (pack.euMember) list.push({ slug: 'reverse-charge', kind: 'euReverseCharge' });
  // Registered first, the order the Czech set uses.
  const order: TemplateSlug[] = ['non-vat-payer', 'vat-payer', 'proforma-invoice', 'credit-note', 'reverse-charge'];
  return list.sort((a, b) => order.indexOf(a.slug) - order.indexOf(b.slug));
}

/** The country's template behind one URL, or null when the Czech template has no counterpart there. */
export function countryTemplateFor(country: string, slug: string): CountryTemplate | null {
  return countryTemplates(country)?.find((x) => x.slug === slug) ?? null;
}

/**
 * The pack's tax name as it reads inside a sentence ("Invoice with sales
 * tax"): a capital that only starts a sentence goes, an acronym (VAT, GST)
 * stays. Empty for a country without the tax.
 */
export function templateTaxName(country: string, lang: string): string {
  const pack = countryPack(country);
  if (!pack || pack.indirectTax.kind === 'none') return '';
  const name = localized(pack.indirectTax.name, lang);
  return /^\p{Lu}\p{Ll}/u.test(name) ? name[0]!.toLowerCase() + name.slice(1) : name;
}

/**
 * Message key (in `countryTemplates.names`) and values for a template's name:
 * the title the law prescribes where it is not just "Invoice" (AU "Tax
 * invoice", LT "VAT invoice"), else a name built from the pack's tax name.
 */
export function countryTemplateName(country: string, kind: CountryTemplateKind, lang: string): { key: string; values: Record<string, string> } {
  const pack = countryPack(country);
  const tax = templateTaxName(country, lang);
  if (kind === 'registered') {
    const title = pack?.invoice.title?.standard;
    if (title && title.en.trim().toLowerCase() !== 'invoice') return { key: 'titled', values: { title: localized(title, lang) } };
  }
  return { key: kind, values: { tax } };
}

export type CountryTemplateSample = CountryInvoiceSample & {
  kind: CountryTemplateKind;
  /** Lines printed under the totals, in the pack's own wording where it has one. */
  notes: string[];
  /** The document charges no tax on purpose (not registered, reverse charge), so "no national rate" does not apply. */
  noTax: boolean;
  /** The customer's country when it is not the supplier's (EU reverse charge). */
  customerCountry: string | null;
};

/** The pack sample (country-samples.ts) shaped as one template. Null for CZ, SK and codes without a pack. */
export function countryTemplateSample(country: string, kind: CountryTemplateKind, today: string, lang: string): CountryTemplateSample | null {
  const base = countryInvoiceSample(country, today, lang);
  if (!base) return null;
  const untaxed = (s: CountryInvoiceSample): CountryInvoiceSample => ({ ...s, standardRate: null, rates: [], lines: s.lines.map((l) => ({ ...l, taxRate: null })) });
  const out: CountryTemplateSample = { ...base, kind, notes: [], noTax: false, customerCountry: null };
  switch (kind) {
    case 'registered':
      return out;
    case 'plain':
      return { ...out, title: null };
    case 'unregistered': {
      const note = smallBusinessNote(base.country, lang);
      return { ...out, ...untaxed(base), kind, title: null, noTax: true, notes: note ? [note] : [], taxIds: base.taxIds.filter((x) => x.kind !== 'vat') };
    }
    case 'proforma':
      return { ...out, title: null };
    case 'creditNote':
      // One line taken back: the credit note reverses part of an earlier invoice.
      return { ...out, title: null, lines: base.lines.slice(1, 2).map((l) => ({ ...l, quantity: -2 })) };
    case 'euReverseCharge': {
      const other = base.country === 'DE' ? 'AT' : 'DE';
      const buyer = sampleNames(other).company;
      return {
        ...out,
        ...untaxed(base),
        kind,
        title: null,
        noTax: true,
        customer: buyer,
        customerCountry: other,
        notes: reverseChargeWording(base.country, lang) ?? []
      };
    }
  }
}
