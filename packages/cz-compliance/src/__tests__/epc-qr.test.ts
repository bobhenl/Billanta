import { describe, expect, it } from 'vitest';
import { epcQrPayload, isValidCreditorReference } from '../index.js';

describe('EPC QR (EPC069-12)', () => {
  it('builds the example from the guidelines', () => {
    // Annex example of EPC069-12: Red Cross Belgium, EUR 1.00, free text.
    expect(epcQrPayload({ name: 'Red Cross of Belgium', iban: 'BE72 0000 0000 1616', bic: 'BPOTBEB1', amount: 1, text: 'Urgency fund' })).toBe(
      ['BCD', '002', '1', 'SCT', 'BPOTBEB1', 'Red Cross of Belgium', 'BE72000000001616', 'EUR1.00', '', '', 'Urgency fund'].join('\n')
    );
  });

  it('prefers a valid creditor reference over text and drops trailing blanks', () => {
    expect(epcQrPayload({ name: 'Muster GmbH', iban: 'DE89370400440532013000', amount: 1234.5, reference: 'RF18 5390 0754 7034', text: 'ignored' })).toBe(
      ['BCD', '002', '1', 'SCT', '', 'Muster GmbH', 'DE89370400440532013000', 'EUR1234.50', '', 'RF18539007547034'].join('\n')
    );
    expect(epcQrPayload({ name: 'Muster GmbH', iban: 'DE89370400440532013000' })).toBe(
      ['BCD', '002', '1', 'SCT', '', 'Muster GmbH', 'DE89370400440532013000'].join('\n')
    );
  });

  it('refuses what a bank app would reject', () => {
    expect(epcQrPayload({ name: 'X', iban: 'DE89370400440532013001' })).toBeNull();
    expect(epcQrPayload({ name: ' ', iban: 'DE89370400440532013000' })).toBeNull();
    expect(epcQrPayload({ name: 'X', iban: 'DE89370400440532013000', amount: 0 })).toBeNull();
    expect(epcQrPayload({ name: 'X', iban: 'DE89370400440532013000', amount: 1e9 })).toBeNull();
    expect(epcQrPayload({ name: 'X', iban: 'DE89370400440532013000', bic: 'NOPE' })).toBeNull();
  });

  it('cuts the name to 70 and the text to 140 characters', () => {
    const payload = epcQrPayload({ name: 'N'.repeat(90), iban: 'DE89370400440532013000', text: 'T'.repeat(200) })!;
    const lines = payload.split('\n');
    expect(lines[5]).toHaveLength(70);
    expect(lines[10]).toHaveLength(140);
  });

  it('checks ISO 11649 references', () => {
    expect(isValidCreditorReference('RF18 5390 0754 7034')).toBe(true);
    expect(isValidCreditorReference('RF19 5390 0754 7034')).toBe(false);
    expect(isValidCreditorReference('539007547034')).toBe(false);
  });
});
