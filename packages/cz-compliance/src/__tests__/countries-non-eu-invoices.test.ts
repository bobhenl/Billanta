import { describe, expect, it } from 'vitest';
import { checkInvoiceRequirements, type InvoiceRequirementsInput } from '../invoice-requirements.js';
import {
  countryFeatures,
  hasNoReverseCharge,
  indirectTaxShortName,
  reverseChargeWording,
  unregisteredSellerNote,
} from '../country-profile.js';

// One complete and one incomplete invoice per non-EU pack, through the same
// check the invoice detail page runs. All parties are fictitious.

interface Sample {
  country: string;
  currency: string;
  /** The tax registration number printed as the seller's VAT / GST number. */
  dic: string;
  ico?: string;
  city: string;
}
const SAMPLES: Sample[] = [
  { country: 'GB', currency: 'GBP', dic: 'GB123456789', ico: '01234567', city: 'Leeds' },
  { country: 'AU', currency: 'AUD', dic: '', ico: '51824753556', city: 'Perth' },
  { country: 'NZ', currency: 'NZD', dic: '123-456-789', city: 'Nelson' },
  { country: 'HK', currency: 'HKD', dic: '', city: 'Kowloon' },
  { country: 'US', currency: 'USD', dic: '', city: 'Austin' },
  { country: 'CA', currency: 'CAD', dic: '123456789RT0001', city: 'Halifax' },
  { country: 'SG', currency: 'SGD', dic: 'M90312345X', city: 'Singapore' },
  { country: 'CH', currency: 'CHF', dic: 'CHE-123.456.789 MWST', city: 'Bern' },
  { country: 'LI', currency: 'CHF', dic: '12345', city: 'Vaduz' },
  { country: 'JP', currency: 'JPY', dic: 'T1234567890123', city: 'Sapporo' },
];

const input = (s: Sample, over: Partial<InvoiceRequirementsInput> = {}): InvoiceRequirementsInput => ({
  country: s.country,
  supplier: {
    legalName: 'Juniper Example Co',
    ico: s.ico,
    dic: s.dic || undefined,
    address: { street: '1 Sample Street', city: s.city, postalCode: '1000', countryCode: s.country },
  },
  customer: {
    legalName: 'Heron Test Ltd',
    isPerson: false,
    ico: '99999999',
    address: { street: '2 Demo Road', city: s.city, postalCode: '2000', countryCode: s.country },
  },
  vatStatus: 'payer',
  taxDocument: true,
  total: { amount: 5000, currency: s.currency },
  lines: [{ description: 'Consulting', quantity: 1 }],
  ...over,
});
const codes = (i: InvoiceRequirementsInput) => checkInvoiceRequirements(i).map((x) => `${x.field}:${x.code}:${x.severity}`);
const sample = (cc: string) => SAMPLES.find((s) => s.country === cc)!;

describe('a complete invoice passes in every non-EU pack', () => {
  it.each(SAMPLES.map((s) => [s.country, s] as const))('%s', (_, s) => {
    expect(codes(input(s))).toEqual([]);
  });
});

describe('an incomplete invoice is flagged', () => {
  it('GB, NZ, CA, SG, CH, LI, JP: the registered seller without its tax number', () => {
    for (const cc of ['GB', 'NZ', 'CA', 'SG', 'CH', 'LI', 'JP']) {
      const s = sample(cc);
      expect(codes(input(s, { supplier: { ...input(s).supplier, dic: undefined } })), cc).toContain('supplier:dicMissing:error');
    }
  });

  it('AU: a tax invoice without the ABN', () => {
    const s = sample('AU');
    expect(codes(input(s, { supplier: { ...input(s).supplier, ico: undefined } }))).toEqual(['supplier:companyIdMissing:warning']);
  });

  it('US: a seller collecting sales tax without the sold-to address', () => {
    const s = sample('US');
    const customer = { ...input(s).customer!, address: { ...input(s).customer!.address!, street: '' } };
    expect(codes(input(s, { customer }))).toEqual(['customer:addressIncomplete:error']);
  });

  it('HK: no law, so a missing buyer is only a warning', () => {
    expect(codes(input(sample('HK'), { customer: undefined }))).toEqual(['customer:customerMissing:warning']);
  });

  it('JP: the buyer name on every qualified invoice', () => {
    const s = sample('JP');
    expect(codes(input(s, { customer: { ...input(s).customer!, legalName: '' } }))).toEqual(['customer:nameMissing:error']);
  });
});

describe('GB seller and an EU business buyer', () => {
  const s = sample('GB');
  const deBuyer = { legalName: 'Beispiel GmbH', isPerson: false, ico: 'HRB 1234', address: { street: 'Musterweg 1', city: 'Köln', postalCode: '50667', countryCode: 'DE' } };

  it('a buyer without a VAT number is only a warning: most services to the EU are outside the scope of UK VAT', () => {
    expect(codes(input(s, { customer: deBuyer }))).toEqual(['customer:dicMissing:warning']);
  });

  it('reverse charge still needs the buyer VAT number', () => {
    expect(codes(input(s, { customer: deBuyer, reverseCharge: true }))).toEqual(['customer:dicMissingReverse:error']);
  });

  it('an EU seller still cannot invoice an EU business without its VAT number', () => {
    const de = { ...s, country: 'DE', currency: 'EUR', dic: 'DE123456789' };
    const frBuyer = { ...deBuyer, address: { ...deBuyer.address, countryCode: 'FR', city: 'Lyon' } };
    expect(codes(input(de, { customer: frBuyer }))).toContain('customer:dicMissingReverse:error');
  });
});

describe('unregisteredSellerNote', () => {
  it('says plainly which tax is not charged where the pack has no note of its own', () => {
    expect(unregisteredSellerNote('GB', 'en')).toBe('Not registered for VAT.');
    expect(unregisteredSellerNote('AU', 'en')).toBe('Not registered for GST.');
    expect(unregisteredSellerNote('NZ', 'en')).toBe('Not registered for GST.');
    expect(unregisteredSellerNote('SG', 'en')).toBe('Not registered for GST.');
  });

  it('uses the pack note in its languages', () => {
    expect(unregisteredSellerNote('CH', 'de')).toBe('Nicht mehrwertsteuerpflichtig.');
    expect(unregisteredSellerNote('LI', 'it')).toBe('Non assoggettato all’IVA.');
    expect(unregisteredSellerNote('JP', 'ja')).toMatch(/[぀-ヿ一-鿿]/);
    expect(unregisteredSellerNote('CA', 'fr')).toBeTruthy();
  });

  it('prints nothing where there is no registration to speak of (US sales tax, HK)', () => {
    expect(unregisteredSellerNote('US', 'en')).toBe(false);
    expect(unregisteredSellerNote('HK', 'en')).toBe(false);
  });

  it('leaves CZ / SK and an unknown language to the caller', () => {
    expect(unregisteredSellerNote('CZ', 'cs')).toBeNull();
    expect(unregisteredSellerNote('AU', 'de')).toBeNull();
  });
});

describe('reverse charge where the tax has none', () => {
  it('US and HK get no wording and no option on the form', () => {
    for (const cc of ['US', 'HK']) {
      expect(hasNoReverseCharge(cc)).toBe(true);
      expect(reverseChargeWording(cc, 'en')).toBeNull();
      expect(reverseChargeWording(cc, 'en', 'domestic')).toBeNull();
      expect(countryFeatures(cc).reverseCharge).toBe(false);
    }
  });

  it('VAT and GST countries keep it', () => {
    for (const cc of ['GB', 'AU', 'CA', 'CH', 'JP', 'CZ', 'DE']) expect(countryFeatures(cc).reverseCharge, cc).toBe(true);
    expect(reverseChargeWording('GB', 'en')).not.toBeNull();
  });

  it('CH and LI: the Italian note for a supply taxed abroad, with the English line', () => {
    for (const cc of ['CH', 'LI']) {
      expect(reverseChargeWording(cc, 'it')).toEqual([
        'Prestazione imponibile all’estero (luogo del destinatario).',
        'Supply taxable abroad (place of the recipient).',
      ]);
    }
  });
});

describe('indirectTaxShortName', () => {
  it('names the tax in the languages the pack sets', () => {
    expect(indirectTaxShortName('CH', 'de')).toBe('MWST');
    expect(indirectTaxShortName('LI', 'de')).toBe('MWST');
    expect(indirectTaxShortName('CA', 'fr')).toBe('TPS/TVH');
    expect(indirectTaxShortName('AU', 'en')).toBe('GST');
    expect(indirectTaxShortName('US', 'en')).toBe('Sales tax');
  });

  it('keeps the language word otherwise, EU packs included', () => {
    expect(indirectTaxShortName('AU', 'fr')).toBeNull();
    expect(indirectTaxShortName('DE', 'de')).toBeNull();
    expect(indirectTaxShortName('BE', 'de')).toBeNull();
    expect(indirectTaxShortName('HK', 'en')).toBeNull();
    expect(indirectTaxShortName('CZ', 'cs')).toBeNull();
  });
});
