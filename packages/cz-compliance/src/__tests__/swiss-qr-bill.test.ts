import { describe, expect, it } from 'vitest';
import {
  creditorReferenceFrom,
  formatSwissQrAccount,
  formatSwissQrAmount,
  formatSwissQrReference,
  hasSwissQrBill,
  isQrIban,
  isValidCreditorReference,
  isValidQrReference,
  qrReferenceCheckDigit,
  qrReferenceFrom,
  splitSwissStreet,
  swissQrAddressLines,
  swissQrBillPayload,
  swissQrSlipTexts,
  swissQrLanguage,
  swissQrText,
  validateSwissQrBill,
  type SwissQrAddress,
  type SwissQrBillInput,
} from '../index.js';

// The examples of Annex A, SIX Swiss Implementation Guidelines for the QR-bill v2.4.
const maxMuster: SwissQrAddress = {
  name: 'Max Muster & Söhne', street: 'Musterstrasse', buildingNumber: '123', postalCode: '8000', town: 'Seldwyla', country: 'CH',
};
const simonMuster: SwissQrAddress = {
  name: 'Simon Muster', street: 'Musterstrasse', buildingNumber: '1', postalCode: '8000', town: 'Seldwyla', country: 'CH',
};
const sarahBeispiel: SwissQrAddress = {
  name: 'Sarah Beispiel', street: 'Musterstrasse', buildingNumber: '1', postalCode: '8000', town: 'Seldwyla', country: 'CH',
};
const empty7 = ['', '', '', '', '', '', ''];
const lines = (...parts: (string | string[])[]) => parts.flat().join('\n');
const addr = (a: SwissQrAddress) => ['S', a.name, a.street ?? '', a.buildingNumber ?? '', a.postalCode, a.town, a.country];

describe('swissQrBillPayload, Annex A examples', () => {
  it('example 1: QR-IBAN with a QR reference and a message', () => {
    expect(
      swissQrBillPayload({
        account: 'CH64 3196 1000 0044 2155 7', creditor: maxMuster, amount: 50, currency: 'CHF', debtor: simonMuster,
        reference: '00 00082 07791 22585 74212 86694', message: 'Payment of travel',
      })
    ).toBe(lines('SPC', '0200', '1', 'CH6431961000004421557', addr(maxMuster), empty7, '50.00', 'CHF', addr(simonMuster),
      'QRR', '000008207791225857421286694', 'Payment of travel', 'EPD'));
  });

  it('example 2: billing information and an alternative procedure follow the trailer', () => {
    expect(
      swissQrBillPayload({
        account: 'CH4431999123000889012', creditor: maxMuster, amount: 1949.75, currency: 'CHF', debtor: simonMuster,
        reference: '210000000003139471430009017', message: 'Order from 15.10.2020',
        billingInformation: '//S1/10/1234/11/201021/30/102673386/32/7.7/40/0:30',
        alternativeSchemes: ['eBill/B/simon.muster@example.com'],
      })
    ).toBe(lines('SPC', '0200', '1', 'CH4431999123000889012', addr(maxMuster), empty7, '1949.75', 'CHF', addr(simonMuster),
      'QRR', '210000000003139471430009017', 'Order from 15.10.2020', 'EPD',
      '//S1/10/1234/11/201021/30/102673386/32/7.7/40/0:30', 'eBill/B/simon.muster@example.com'));
  });

  it('example 3: no amount, no debtor, no reference', () => {
    const foundation: SwissQrAddress = { name: 'Muster Stiftung', street: 'P.O. box', postalCode: '3001', town: 'Bern', country: 'CH' };
    expect(swissQrBillPayload({ account: 'CH5204835012345671000', creditor: foundation, currency: 'CHF' })).toBe(
      lines('SPC', '0200', '1', 'CH5204835012345671000', addr(foundation), empty7, '', 'CHF', empty7, 'NON', '', '', 'EPD')
    );
  });

  // The v2.4 PDF prints this reference as RF72 0191 2301 0040 5JSH 0438,
  // which fails the mod 97-10 check it requires itself; RF24 is the check
  // digit pair that passes. Everything else is the example as printed.
  it('example 4: IBAN with a creditor reference', () => {
    const insurer: SwissQrAddress = { name: 'Muster Krankenkasse', street: 'Musterstrasse', buildingNumber: '12', postalCode: '8000', town: 'Seldwyla', country: 'CH' };
    const example4 = { account: 'CH5800791123000889012', creditor: insurer, amount: 211, currency: 'CHF', debtor: sarahBeispiel } as const;
    expect(validateSwissQrBill({ ...example4, reference: 'RF72 0191 2301 0040 5JSH 0438' }).map((e) => e.code)).toEqual(['reference_invalid']);
    expect(swissQrBillPayload({ ...example4, reference: 'RF24 0191 2301 0040 5JSH 0438' })).toBe(
      lines('SPC', '0200', '1', 'CH5800791123000889012', addr(insurer), empty7, '211.00', 'CHF', addr(sarahBeispiel),
        'SCOR', 'RF240191230100405JSH0438', '', 'EPD')
    );
  });

  it('example 5: creditor in Liechtenstein', () => {
    const vaduz = { ...maxMuster, postalCode: '9490', town: 'Vaduz', country: 'LI' };
    expect(
      swissQrBillPayload({ account: 'CH5800791123000889012', creditor: vaduz, amount: 199.95, currency: 'CHF', debtor: sarahBeispiel, reference: 'RF18539007547034' })
    ).toBe(lines('SPC', '0200', '1', 'CH5800791123000889012', addr(vaduz), empty7, '199.95', 'CHF', addr(sarahBeispiel),
      'SCOR', 'RF18539007547034', '', 'EPD'));
  });

  it('example 6: debtor in Germany', () => {
    const konstanz = { ...sarahBeispiel, postalCode: '78462', town: 'Konstanz', country: 'DE' };
    expect(
      swissQrBillPayload({ account: 'CH5800791123000889012', creditor: maxMuster, amount: 199.95, currency: 'CHF', debtor: konstanz, reference: 'RF18539007547034' })
    ).toBe(lines('SPC', '0200', '1', 'CH5800791123000889012', addr(maxMuster), empty7, '199.95', 'CHF', addr(konstanz),
      'SCOR', 'RF18539007547034', '', 'EPD'));
  });
});

describe('QR reference', () => {
  it('computes the Annex B check digit', () => {
    expect(qrReferenceCheckDigit('21000000000313947143000901')).toBe(7);
    expect(isValidQrReference('21 00000 00003 13947 14300 09017')).toBe(true);
    expect(isValidQrReference('000008207791225857421286694')).toBe(true);
  });

  it('rejects a wrong check digit, a wrong length and all zeros', () => {
    expect(isValidQrReference('210000000003139471430009018')).toBe(false);
    expect(isValidQrReference('21000000000313947143000901')).toBe(false);
    expect(isValidQrReference('000000000000000000000000000')).toBe(false);
  });

  it('builds one from an invoice number', () => {
    expect(qrReferenceFrom('2026-0042')).toBe(`${'20260042'.padStart(26, '0')}${qrReferenceCheckDigit('20260042'.padStart(26, '0'))}`);
    expect(isValidQrReference(qrReferenceFrom('FV 2026/0042')!)).toBe(true);
    expect(qrReferenceFrom('ABC-000')).toBeNull();
  });
});

describe('creditorReferenceFrom', () => {
  it('builds valid ISO 11649 references', () => {
    expect(creditorReferenceFrom('539007547034')).toBe('RF18539007547034');
    expect(creditorReferenceFrom('0191 2301 0040 5JSH 0438')).toBe('RF240191230100405JSH0438');
    const long = creditorReferenceFrom('INV-2026-ABCDEFGHIJKLMNOPQRSTUV')!;
    expect(long).toHaveLength(25);
    expect(isValidCreditorReference(long)).toBe(true);
    expect(creditorReferenceFrom('---')).toBeNull();
  });
});

describe('isQrIban', () => {
  it('recognises the QR-IID range 30000–31999', () => {
    expect(isQrIban('CH4431999123000889012')).toBe(true);
    expect(isQrIban('CH64 3196 1000 0044 2155 7')).toBe(true);
    expect(isQrIban('CH5800791123000889012')).toBe(false);
    expect(isQrIban('DE89370400440532013000')).toBe(false);
    // The bounds of the range; the IID is read from positions 5–9, the check digits are not part of it.
    expect(isQrIban('CH0030000000000000000')).toBe(true);
    expect(isQrIban('CH0029999000000000000')).toBe(false);
    expect(isQrIban('CH0032000000000000000')).toBe(false);
  });
});

describe('validateSwissQrBill', () => {
  const base: SwissQrBillInput = { account: 'CH5800791123000889012', creditor: maxMuster, amount: 10, currency: 'CHF' };
  const codes = (input: SwissQrBillInput) => validateSwissQrBill(input).map((e) => e.code);

  it('accepts a minimal bill', () => {
    expect(codes(base)).toEqual([]);
  });

  it('requires a QR reference with a QR-IBAN', () => {
    expect(codes({ ...base, account: 'CH4431999123000889012' })).toContain('qr_iban_needs_qrr');
    expect(codes({ ...base, account: 'CH4431999123000889012', reference: 'RF18539007547034' })).toContain('reference_invalid');
  });

  it('refuses a QR reference with a normal IBAN', () => {
    expect(codes({ ...base, reference: '210000000003139471430009017' })).toEqual(['qrr_needs_qr_iban']);
  });

  it('allows a QR-IBAN only in CHF (v2.4)', () => {
    expect(codes({ ...base, account: 'CH4431999123000889012', reference: '210000000003139471430009017', currency: 'EUR' })).toEqual(['qrr_needs_chf']);
    expect(codes({ ...base, currency: 'EUR', reference: 'RF18539007547034' })).toEqual([]);
  });

  it('allows only CH and LI accounts with valid check digits', () => {
    expect(codes({ ...base, account: 'DE89370400440532013000' })).toEqual(['account_country']);
    expect(codes({ ...base, account: 'CH5800791123000889013' })).toEqual(['account_invalid']);
    expect(codes({ ...base, account: 'LI21088100002324013AA' })).toEqual([]);
  });

  it('allows only CHF and EUR', () => {
    expect(codes({ ...base, currency: 'USD' as 'CHF' })).toEqual(['currency']);
  });

  it('keeps the amount between 0.01 and 999 999 999.99', () => {
    expect(codes({ ...base, amount: 0 })).toEqual(['amount_range']);
    expect(codes({ ...base, amount: 1_000_000_000 })).toEqual(['amount_range']);
    expect(codes({ ...base, amount: 999_999_999.99 })).toEqual([]);
    expect(codes({ ...base, amount: 0.01 })).toEqual([]);
  });

  it('needs name, postal code, town and country in a structured address', () => {
    expect(codes({ ...base, creditor: { ...maxMuster, town: '' } })).toEqual(['address_incomplete']);
    expect(codes({ ...base, debtor: { ...simonMuster, postalCode: ' ' } })).toEqual(['address_incomplete']);
    expect(codes({ ...base, debtor: { ...simonMuster, country: 'Schweiz' } })).toEqual(['country_invalid']);
  });

  it('enforces the length limits', () => {
    expect(codes({ ...base, creditor: { ...maxMuster, name: 'x'.repeat(71) } })).toEqual(['field_too_long']);
    expect(codes({ ...base, creditor: { ...maxMuster, buildingNumber: '1'.repeat(17) } })).toEqual(['field_too_long']);
    expect(codes({ ...base, creditor: { ...maxMuster, town: 'x'.repeat(36) } })).toEqual(['field_too_long']);
    expect(codes({ ...base, message: 'x'.repeat(100), billingInformation: '//S1/' + 'x'.repeat(36) })).toEqual(['additional_information_too_long']);
    expect(codes({ ...base, message: 'x'.repeat(140) })).toEqual([]);
  });

  it('refuses characters outside the permitted set and line breaks', () => {
    expect(codes({ ...base, message: 'Faktura → zaplaťte' })).toEqual(['invalid_characters']);
    expect(codes({ ...base, creditor: { ...maxMuster, name: 'Max\nMuster' } })).toEqual(['invalid_characters']);
    expect(codes({ ...base, message: 'Zaplaťte, děkujeme – €' })).toEqual(['invalid_characters']);
    expect(codes({ ...base, message: 'Zaplaťte, děkujeme €' })).toEqual([]);
  });

  it('returns null instead of a payload for an invalid bill', () => {
    expect(swissQrBillPayload({ ...base, reference: '210000000003139471430009017' })).toBeNull();
  });
});

describe('slip formatting', () => {
  it('groups the account, references and amount as chapter 3.5 asks', () => {
    expect(formatSwissQrAccount('CH4431999123000889012')).toBe('CH44 3199 9123 0008 8901 2');
    expect(formatSwissQrReference('210000000003139471430009017')).toBe('21 00000 00003 13947 14300 09017');
    expect(formatSwissQrReference('RF720191230100405JSH0438')).toBe('RF72 0191 2301 0040 5JSH 0438');
    expect(formatSwissQrAmount(1949.75)).toBe('1 949.75');
    expect(formatSwissQrAmount(1234567.5)).toBe('1 234 567.50');
    expect(formatSwissQrAmount(50)).toBe('50.00');
  });

  it('reduces text to what both the code and Helvetica can carry', () => {
    expect(swissQrText('Řemeslník – Jiří Novák\n“Brno”')).toBe('Remeslník - Jirí Novák "Brno"');
    expect(swissQrText('Zürich Genève €')).toBe('Zürich Genève €');
    expect(swissQrText(null)).toBe('');
  });

  it('picks the slip language from the document language', () => {
    expect(swissQrLanguage('de')).toBe('de');
    expect(swissQrLanguage('fr-CH')).toBe('fr');
    expect(swissQrLanguage('cs')).toBe('en');
  });
});

describe('slip addresses', () => {
  it('splits a one-line street into street and building number', () => {
    expect(splitSwissStreet('Musterstrasse 123')).toEqual({ street: 'Musterstrasse', buildingNumber: '123' });
    expect(splitSwissStreet('Talweg 14a')).toEqual({ street: 'Talweg', buildingNumber: '14a' });
    expect(splitSwissStreet('Rue du Lac 12/3')).toEqual({ street: 'Rue du Lac', buildingNumber: '12/3' });
    expect(splitSwissStreet('Postfach')).toEqual({ street: 'Postfach', buildingNumber: '' });
    expect(splitSwissStreet(null)).toEqual({ street: '', buildingNumber: '' });
  });

  it('prints the country code only outside Switzerland, Liechtenstein included', () => {
    expect(swissQrAddressLines(maxMuster)).toEqual(['Max Muster & Söhne', 'Musterstrasse 123', '8000 Seldwyla']);
    expect(swissQrAddressLines({ ...maxMuster, postalCode: '9490', town: 'Vaduz', country: 'LI' })[2]).toBe('LI-9490 Vaduz');
    expect(swissQrAddressLines({ name: 'Muster Stiftung', postalCode: '3001', town: 'Bern', country: 'CH' })).toEqual(['Muster Stiftung', '3001 Bern']);
  });

  it('gives the slip the same values the code holds', () => {
    const texts = swissQrSlipTexts(
      { account: 'CH4431999123000889012', creditor: maxMuster, amount: 1949.75, currency: 'CHF', debtor: simonMuster, reference: '210000000003139471430009017', message: 'Order from 15.10.2020' },
      'it'
    );
    expect(texts).toMatchObject({
      account: 'CH44 3199 9123 0008 8901 2',
      reference: '21 00000 00003 13947 14300 09017',
      amount: '1 949.75',
      message: 'Order from 15.10.2020',
      debtor: ['Simon Muster', 'Musterstrasse 1', '8000 Seldwyla'],
    });
    expect(texts.labels.paymentPart).toBe('Sezione pagamento');
    const blank = swissQrSlipTexts({ account: 'CH5204835012345671000', creditor: maxMuster, currency: 'EUR' }, 'en');
    expect(blank).toMatchObject({ reference: null, amount: null, debtor: null, message: null, currency: 'EUR' });
  });
});

describe('hasSwissQrBill', () => {
  it('is on for the CH and LI packs only', () => {
    expect(hasSwissQrBill('CH')).toBe(true);
    expect(hasSwissQrBill('li')).toBe(true);
    expect(hasSwissQrBill('AT')).toBe(false);
    expect(hasSwissQrBill('CZ')).toBe(false);
  });
});
