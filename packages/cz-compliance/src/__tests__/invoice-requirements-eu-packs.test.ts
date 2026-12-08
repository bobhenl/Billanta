import { describe, expect, it } from 'vitest';
import { checkInvoiceRequirements, type InvoiceRequirementsInput } from '../invoice-requirements.js';
import type { IsdocParty } from '../isdoc-generator.js';

// One sample invoice per EU pack a customer can register in, checked against
// VAT Directive art. 226 as each country wrote it into its law. A complete
// invoice must pass; a missing mandatory item must be an error, which blocks
// issuing (InvoicesService.issue).

interface Country {
  cc: string;
  currency: string;
  /** Fictitious VAT number and register number of the supplier. */
  vat: string;
  ico: string;
  /** The rule cited when the supplier's VAT number is missing. */
  vatRule: string;
  /** A total below the simplified-invoice threshold (art. 220a / 226b), if the country has one. */
  simplifiedBelow?: number;
}

const COUNTRIES: Country[] = [
  { cc: 'AT', currency: 'EUR', vat: 'ATU99999999', ico: 'FN 999999x', vatRule: '§ 11 Abs. 1 Z 3 lit. i UStG', simplifiedBelow: 300 },
  { cc: 'CY', currency: 'EUR', vat: 'CY99999999X', ico: 'HE999999', vatRule: 'VAT Law, Tenth Schedule / VAT Regulations (VAT registration number)' },
  { cc: 'DE', currency: 'EUR', vat: 'DE999999999', ico: 'HRB 99999', vatRule: '§ 14 Abs. 4 Nr. 2 UStG', simplifiedBelow: 200 },
  { cc: 'DK', currency: 'DKK', vat: 'DK99999999', ico: '99999999', vatRule: 'Momsbek. § 58 stk. 1 nr. 3', simplifiedBelow: 2000 },
  { cc: 'EE', currency: 'EUR', vat: 'EE999999999', ico: '19999999', vatRule: 'KMS § 37 lg 7 p 3', simplifiedBelow: 150 },
  { cc: 'FI', currency: 'EUR', vat: 'FI99999999', ico: '9999999-9', vatRule: 'AVL 209 e § 3 kohta', simplifiedBelow: 300 },
  { cc: 'IE', currency: 'EUR', vat: 'IE9999999W', ico: '999999', vatRule: 'Reg. 20(1)(c)' },
  { cc: 'LT', currency: 'EUR', vat: 'LT999999999', ico: '399999999', vatRule: 'PVM įstatymo 80 str. 1 d. 4 p.' },
  { cc: 'LU', currency: 'EUR', vat: 'LU99999999', ico: 'B999999', vatRule: 'Loi TVA art. 63, 3°', simplifiedBelow: 90 },
  { cc: 'LV', currency: 'EUR', vat: 'LV49999999999', ico: '49999999999', vatRule: 'PVN likums 125. p. 1. d. 4. pkt.' },
  { cc: 'MT', currency: 'EUR', vat: 'MT99999999', ico: 'C 99999', vatRule: 'Cap. 406 Sch. 12 item 3', simplifiedBelow: 90 },
  { cc: 'NL', currency: 'EUR', vat: 'NL999999999B01', ico: '99999999', vatRule: 'Wet OB art. 35a lid 1 onder c', simplifiedBelow: 90 },
  { cc: 'SE', currency: 'SEK', vat: 'SE999999999901', ico: '559999-9999', vatRule: 'ML 17 kap. 24 § p. 3', simplifiedBelow: 3000 },
];

type Party = IsdocParty & { isPerson?: boolean };

function sample(c: Country, overrides: Partial<InvoiceRequirementsInput> = {}): InvoiceRequirementsInput {
  const supplier: IsdocParty = {
    legalName: `Example Trading ${c.cc}`,
    ico: c.ico,
    dic: c.vat,
    address: { street: 'Sample Street 1', city: 'Sample City', postalCode: '10000', countryCode: c.cc },
  };
  const customer: Party = {
    legalName: `Fictional Buyer ${c.cc}`,
    isPerson: false,
    ico: '12345678',
    dic: `${c.cc}11111111`,
    address: { street: 'Test Road 2', city: 'Test Town', postalCode: '20000', countryCode: c.cc },
  };
  return {
    country: c.cc,
    supplier,
    customer,
    vatStatus: 'payer',
    taxDocument: true,
    total: { amount: 50_000, currency: c.currency },
    lines: [{ description: 'Consulting', quantity: 4 }],
    ...overrides,
  };
}

const all = (input: InvoiceRequirementsInput) =>
  checkInvoiceRequirements(input).map((i) => `${i.field}:${i.code}:${i.severity}:${i.rule ?? ''}`);
const errors = (input: InvoiceRequirementsInput) =>
  checkInvoiceRequirements(input)
    .filter((i) => i.severity === 'error')
    .map((i) => `${i.field}:${i.code}`);

/** A business in another member state, e.g. for a reverse-charge service (art. 196). */
const euBuyer = (c: Country, dic = 'CZ99999999'): Party => ({
  legalName: 'Fiktivní odběratel s.r.o.',
  isPerson: false,
  ico: '99999999',
  dic,
  address: { street: 'Vzorová 1', city: 'Brno', postalCode: '60200', countryCode: c.cc === 'CZ' ? 'SK' : 'CZ' },
});

describe.each(COUNTRIES)('$cc: art. 226 on a sample invoice', (c) => {
  it('passes a complete domestic VAT invoice', () => {
    expect(all(sample(c))).toEqual([]);
  });

  it('passes a complete reverse-charge invoice to an EU business', () => {
    expect(all(sample(c, { customer: euBuyer(c), reverseCharge: true }))).toEqual([]);
  });

  it("blocks a VAT invoice without the supplier's VAT number (art. 226(3))", () => {
    const s = sample(c);
    const noVat = { ...s.supplier, dic: '' };
    if (c.cc === 'DK') {
      // The CVR number is the momsnummer without "DK".
      expect(errors({ ...s, supplier: noVat })).toEqual([]);
      expect(all({ ...s, supplier: { ...noVat, ico: '' } })).toEqual([`supplier:dicMissing:error:${c.vatRule}`]);
    } else if (c.cc === 'DE') {
      // The Steuernummer will do instead.
      expect(all({ ...s, supplier: noVat })).toEqual([`supplier:vatIdOrTaxNumberMissing:error:${c.vatRule}`]);
      expect(all({ ...s, supplier: noVat, supplierTaxIds: { tax: '21/815/08150' } })).toEqual([]);
    } else {
      expect(all({ ...s, supplier: noVat })).toEqual([`supplier:dicMissing:error:${c.vatRule}`]);
    }
  });

  it("blocks a missing supplier name or address (art. 226(5))", () => {
    const s = sample(c);
    expect(errors({ ...s, supplier: { ...s.supplier, legalName: ' ' } })).toEqual(['supplier:nameMissing']);
    expect(errors({ ...s, supplier: { ...s.supplier, address: { ...s.supplier.address, city: '' } } })).toEqual([
      'supplier:addressIncomplete',
    ]);
  });

  it("blocks a full invoice without the customer's name and address (art. 226(5))", () => {
    const s = sample(c);
    expect(errors({ ...s, customer: undefined })).toEqual(['customer:customerMissing']);
    expect(errors({ ...s, customer: { ...s.customer!, address: { ...s.customer!.address, street: '' } } })).toEqual([
      'customer:addressIncomplete',
    ]);
  });

  it("blocks a reverse-charge invoice without the buyer's VAT number (art. 226(4))", () => {
    expect(errors(sample(c, { customer: euBuyer(c, ''), reverseCharge: true }))).toEqual(['customer:dicMissingReverse']);
  });

  it('blocks an invoice without lines (art. 226(6))', () => {
    expect(errors(sample(c, { lines: [] }))).toEqual(['lines:noLines']);
    expect(errors(sample(c, { lines: [{ description: '', quantity: 1 }] }))).toEqual(['lines:lineNameMissing']);
  });

  it('leaves a small business (art. 284 ff.) with the practical checks only', () => {
    const s = sample(c, { vatStatus: 'non_payer' });
    expect(all({ ...s, supplier: { ...s.supplier, dic: '' } })).toEqual([]);
  });

  it.runIf(c.simplifiedBelow !== undefined)('allows a simplified invoice without the buyer below the threshold (art. 226b)', () => {
    const small = sample(c, { customer: undefined, total: { amount: c.simplifiedBelow!, currency: c.currency } });
    expect(errors(small)).toEqual([]);
    // An amount in another currency cannot prove the invoice is small.
    const foreign = c.currency === 'EUR' ? 'USD' : 'EUR';
    expect(errors({ ...small, total: { amount: c.simplifiedBelow!, currency: foreign } })).toEqual(['customer:customerMissing']);
  });
});

describe('pack-specific rules', () => {
  const byCode = (cc: string) => COUNTRIES.find((c) => c.cc === cc)!;

  it('LU and NL: a missing trade-register number only warns', () => {
    for (const cc of ['LU', 'NL']) {
      const s = sample(byCode(cc));
      const issues = checkInvoiceRequirements({ ...s, supplier: { ...s.supplier, ico: '' } });
      expect(issues.map((i) => `${i.code}:${i.severity}`)).toEqual(['companyIdMissing:warning']);
    }
  });

  it('EE, LT, LV: a domestic business buyer without a VAT number only warns', () => {
    for (const cc of ['EE', 'LT', 'LV']) {
      const s = sample(byCode(cc));
      const issues = checkInvoiceRequirements({ ...s, customer: { ...s.customer!, dic: '' } });
      expect(issues.map((i) => `${i.field}:${i.code}:${i.severity}`)).toEqual(['customer:dicMissing:warning']);
    }
  });

  it('an identified person invoicing an EU business needs its VAT number and the buyer one', () => {
    for (const c of COUNTRIES) {
      const s = sample(c, { vatStatus: 'identified', customer: euBuyer(c, ''), reverseCharge: true });
      const errs = errors({ ...s, supplier: { ...s.supplier, dic: '' } });
      expect(errs).toContain('customer:dicMissingReverse');
      if (c.cc !== 'DK') expect(errs.some((e) => e.startsWith('supplier:'))).toBe(true);
    }
  });
});
