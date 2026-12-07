import { describe, expect, it } from 'vitest';
import { COUNTRY_PACKS, countryPack } from '../countries/index.js';
import {
  parsePeppolParticipantId,
  peppolBisDocumentTypeId,
  PEPPOL_SCHEMES,
  validatePeppolParticipantId,
} from '../peppol-participant.js';

describe('validatePeppolParticipantId', () => {
  it('normalises a Belgian enterprise number and checks mod 97', () => {
    expect(validatePeppolParticipantId('0208:0202.239.951')).toEqual({
      ok: true,
      participant: { scheme: '0208', id: '0202239951' },
      value: '0208:0202239951',
      known: true,
    });
    // An old 9-digit number gets its leading 0.
    expect(parsePeppolParticipantId('0208:202239951')).toEqual({ scheme: '0208', id: '0202239951' });
    expect(validatePeppolParticipantId('0208:0202239952')).toEqual({ ok: false, problem: 'checksum' });
    expect(validatePeppolParticipantId('0208:2202239951')).toEqual({ ok: false, problem: 'checksum' });
  });

  it('checks the Belgian VAT scheme 9925 with the BE prefix', () => {
    expect(parsePeppolParticipantId('9925:0202239951')).toEqual({ scheme: '9925', id: 'BE0202239951' });
    expect(validatePeppolParticipantId('9925:BE0202239952').ok).toBe(false);
  });

  it('checks the Norwegian org number (mod 11) and strips NO / MVA', () => {
    expect(parsePeppolParticipantId('0192:923 609 016')).toEqual({ scheme: '0192', id: '923609016' });
    expect(parsePeppolParticipantId('0192:NO923609016MVA')).toEqual({ scheme: '0192', id: '923609016' });
    expect(validatePeppolParticipantId('0192:923609017')).toEqual({ ok: false, problem: 'checksum' });
  });

  it('accepts a UAE TIN and the reserved buyer endpoints, nothing else', () => {
    expect(parsePeppolParticipantId('0235:1001234567')).toEqual({ scheme: '0235', id: '1001234567' });
    expect(parsePeppolParticipantId('0235:9900000098')).toEqual({ scheme: '0235', id: '9900000098' });
    expect(validatePeppolParticipantId('0235:2001234567').ok).toBe(false);
    expect(validatePeppolParticipantId('0235:9900000096').ok).toBe(false);
    // A full 15-digit TRN is not the endpoint.
    expect(validatePeppolParticipantId('0235:100123456700003').ok).toBe(false);
  });

  it('checks GLN and Swedish numbers by their check digits', () => {
    expect(validatePeppolParticipantId('0088:5790000435968').ok).toBe(true);
    expect(validatePeppolParticipantId('0088:5790000435969')).toEqual({ ok: false, problem: 'checksum' });
    expect(validatePeppolParticipantId('0007:5560360793').ok).toBe(true);
    expect(validatePeppolParticipantId('0007:5560360794')).toEqual({ ok: false, problem: 'checksum' });
  });

  it('strips the identifier scheme prefix and spaces around the colon', () => {
    expect(parsePeppolParticipantId('iso6523-actorid-upis::0208:0202239951')).toEqual({ scheme: '0208', id: '0202239951' });
    expect(parsePeppolParticipantId(' 0245 : 2020123456 ')).toEqual({ scheme: '0245', id: '2020123456' });
  });

  it('accepts an unknown scheme on shape alone and says so', () => {
    expect(validatePeppolParticipantId('0151:51824753556')).toEqual({
      ok: true,
      participant: { scheme: '0151', id: '51824753556' },
      value: '0151:51824753556',
      known: false,
    });
  });

  it('rejects text that is not scheme:id', () => {
    for (const bad of ['', '0208', '208:0202239951', 'BE0202239951', '0208:', '0208:é', `0151:${'1'.repeat(51)}`]) {
      expect(validatePeppolParticipantId(bad)).toEqual({ ok: false, problem: 'format' });
    }
    expect(parsePeppolParticipantId(null)).toBeUndefined();
  });

  it('builds the BIS 3.0 document type identifiers', () => {
    expect(peppolBisDocumentTypeId('invoice')).toBe(
      'urn:oasis:names:specification:ubl:schema:xsd:Invoice-2::Invoice##urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0::2.1',
    );
    expect(peppolBisDocumentTypeId('credit_note')).toMatch(/^urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2::CreditNote##/);
  });
});

describe('country pack Peppol profiles', () => {
  it('derives the participant ID from the company or VAT number', () => {
    expect(countryPack('BE')!.peppol!.participantId({ companyId: '0202.239.951' })).toBe('0202239951');
    expect(countryPack('BE')!.peppol!.participantId({ vatId: 'BE 0202 239 951' })).toBe('0202239951');
    expect(countryPack('BE')!.peppol!.participantId({ companyId: '0202239952' })).toBeNull();
    expect(countryPack('NO')!.peppol!.participantId({ vatId: 'NO 923 609 016 MVA' })).toBe('923609016');
    expect(countryPack('NO')!.peppol!.participantId({ companyId: '123' })).toBeNull();
    expect(countryPack('AE')!.peppol!.participantId({ vatId: '100123456700003' })).toBe('1001234567');
    expect(countryPack('AE')!.peppol!.participantId({ vatId: '1001234567' })).toBeNull();
  });

  it('only marks BIS 3.0 countries as sendable', () => {
    const sendable = Object.values(COUNTRY_PACKS)
      .filter((p) => p.peppol?.sendable)
      .map((p) => p.code)
      .sort();
    expect(sendable).toEqual(['BE', 'NO']);
    expect(countryPack('AE')!.peppol).toMatchObject({ document: 'pint_ae', scheme: '0235', sendable: false });
  });

  it('uses a scheme of its own country from the table', () => {
    for (const pack of Object.values(COUNTRY_PACKS)) {
      if (!pack.peppol) continue;
      expect(PEPPOL_SCHEMES[pack.peppol.scheme]?.country).toBe(pack.code);
    }
  });
});
