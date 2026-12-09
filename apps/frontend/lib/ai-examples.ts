import { countryPack, isLegacyCountry, localized, samplePrice, sampleNames, sampleTaxId } from '@faktur/cz-compliance';

/**
 * Values for the "describe the invoice" box's example text outside CZ / SK
 * (`invoiceForm.ai.hintGeneric` / `placeholderGeneric`): a customer, ID,
 * tax name and prices from the seller's own country pack, so an Irish
 * company sees a CRO number and euros and a Japanese one a 登録番号 and yen
 * instead of a German GmbH. CZ / SK keep their own hand-written texts.
 */
export interface AiPromptExample {
  customer: string;
  idLabel: string;
  idValue: string;
  /** The tax's name, or '' when the country has none (hasTax "no"). */
  tax: string;
  hasTax: 'yes' | 'no';
  /** Where the AI checks the customer: VIES (EU), the country's register, or saved contacts only. */
  check: 'vies' | 'register' | 'contacts';
  /** An hourly rate and a training price, formatted for the UI locale. */
  price: string;
  price2: string;
}

export function aiPromptExample(country: string, locale: string): AiPromptExample {
  const code = country.trim().toUpperCase();
  const pack = countryPack(code);
  const number = (n: number) => new Intl.NumberFormat(locale).format(n);
  if (!pack) {
    return { customer: 'Smith Ltd', idLabel: 'VAT ID', idValue: 'GB123456789', tax: 'VAT', hasTax: 'yes', check: 'contacts', price: number(150), price2: number(450) };
  }
  const hasTax = pack.indirectTax.kind !== 'none';
  // The VAT / GST number where there is one: it is the ID people quote on invoices.
  const spec = (hasTax && pack.taxIds.find((t) => t.kind === 'vat')) || pack.taxIds[0];
  return {
    customer: sampleNames(code).customers[0]!.name,
    idLabel: spec ? localized(spec.label, locale) : '',
    idValue: spec ? sampleTaxId(spec, pack.taxIds.indexOf(spec)) : '',
    tax: hasTax ? localized(pack.indirectTax.name, locale) : '',
    hasTax: hasTax ? 'yes' : 'no',
    check: pack.euMember ? 'vies' : pack.registry ? 'register' : 'contacts',
    price: number(samplePrice(150, pack.currency)),
    price2: number(samplePrice(450, pack.currency)),
  };
}

/** The example for a company of this country, or null for CZ / SK, which keep their hand-written Czech and Slovak texts. */
export function aiExampleFor(country: string, locale: string): AiPromptExample | null {
  return isLegacyCountry(country.trim().toUpperCase()) ? null : aiPromptExample(country, locale);
}
