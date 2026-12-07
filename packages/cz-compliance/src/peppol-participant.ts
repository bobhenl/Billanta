/**
 * Peppol participant identifiers ("0208:0123456749"): the address a business
 * is reached at on the Peppol network. The part before the colon is an ISO
 * 6523 ICD / Peppol EAS code from the Peppol code list "Participant
 * identifier schemes" (v9.8, 2026-11-26,
 * https://docs.peppol.eu/edelivery/codelists/); the part after it is the
 * number in that scheme.
 *
 * Everything here is lookup-free: format and check digits only. Whether a
 * participant is really registered is answered by the SML/SMP, which only
 * the access point queries when it sends.
 */
import { normalizeBeEnterprise, validateBeEnterprise } from './countries/be/tax-ids.js';
import { isValidOrgNumber, normalizeOrgNumber } from './countries/no/tax-ids.js';

export interface PeppolParticipant {
  scheme: string;
  id: string;
}

interface SchemeRule {
  /** ISO 3166 country the scheme belongs to, or 'international'. */
  country: string;
  name: string;
  normalize?: (value: string) => string;
  validate: (value: string) => boolean;
}

/** GS1 mod 10 (weights 3,1 from the right), used by GLN. */
function gs1Check(digits: string): boolean {
  let sum = 0;
  const body = digits.slice(0, -1);
  for (let i = 0; i < body.length; i++) sum += Number(body[body.length - 1 - i]) * (i % 2 === 0 ? 3 : 1);
  return (10 - (sum % 10)) % 10 === Number(digits.at(-1));
}

/** Luhn, used by the Swedish organisationsnummer. */
function luhn(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) d = d * 2 > 9 ? d * 2 - 9 : d * 2;
    sum += d;
  }
  return sum % 10 === 0;
}

const digitsOnly = (v: string) => v.replace(/[\s.\-]/g, '');
const upperCompact = (v: string) => v.replace(/[\s.\-]/g, '').toUpperCase();
/** A VAT number under a 99xx scheme: the country prefix and 2–13 letters or digits (BR-CO-09 shape). */
const vatScheme = (country: string, name: string): SchemeRule => ({
  country,
  name,
  normalize: (v) => {
    const c = upperCompact(v);
    return c.startsWith(country) ? c : `${country}${c}`;
  },
  validate: (v) => new RegExp(`^${country}[A-Z0-9]{2,13}$`).test(v),
});

/**
 * The schemes Billanta's countries use. The check digits follow the code
 * list's own "structure of code" column. A code that is not here is still
 * accepted when it has the right shape (see `validatePeppolParticipantId`),
 * because the list has well over a hundred entries and grows.
 */
export const PEPPOL_SCHEMES: Readonly<Record<string, SchemeRule>> = {
  // BE:EN, Kruispuntbank van Ondernemingen: [01] + 9 digits, mod 97.
  '0208': { country: 'BE', name: 'Belgian enterprise number (KBO/BCE)', normalize: normalizeBeEnterprise, validate: validateBeEnterprise },
  '9925': {
    country: 'BE',
    name: 'Belgian VAT number',
    normalize: (v) => `BE${normalizeBeEnterprise(v)}`,
    validate: (v) => /^BE[01]\d{9}$/.test(v) && validateBeEnterprise(v),
  },
  // NO:ORG, Brønnøysundregistrene: 9 digits, mod 11.
  '0192': { country: 'NO', name: 'Norwegian organisation number', normalize: normalizeOrgNumber, validate: isValidOrgNumber },
  // AE:TIN: "1" + 9 digits, the first 10 digits of the TRN. 99000000 97/98/99
  // are the reserved buyer endpoints of the UAE guidelines (deemed supply,
  // buyer outside e-invoicing, export).
  '0235': { country: 'AE', name: 'UAE Tax Identification Number (TIN)', normalize: digitsOnly, validate: (v) => /^(1\d{9}|99000000(97|98|99))$/.test(v) },
  // SK:DIC, Finančná správa SR: 10 digits.
  '0245': { country: 'SK', name: 'Slovak DIČ', normalize: digitsOnly, validate: (v) => /^\d{10}$/.test(v) },
  '0088': { country: 'international', name: 'GS1 Global Location Number', normalize: digitsOnly, validate: (v) => /^\d{13}$/.test(v) && gs1Check(v) },
  '0007': { country: 'SE', name: 'Swedish organisation number', normalize: digitsOnly, validate: (v) => /^\d{10}$/.test(v) && luhn(v) },
  '0106': { country: 'NL', name: 'Dutch KvK number', normalize: digitsOnly, validate: (v) => /^\d{8}$/.test(v) },
  '0184': { country: 'DK', name: 'Danish CVR number', normalize: digitsOnly, validate: (v) => /^[1-9]\d{7}$/.test(v) },
  '9930': vatScheme('DE', 'German VAT number'),
  '9929': vatScheme('CZ', 'Czech VAT number'),
  '9914': vatScheme('AT', 'Austrian VAT number'),
  '9944': vatScheme('NL', 'Dutch VAT number'),
  '9957': vatScheme('FR', 'French VAT number'),
};

/** The longest identifier value Peppol allows after the scheme (Policy for use of identifiers 4.0, POLICY 1). */
const MAX_VALUE_LENGTH = 50;

export type PeppolIdProblem = 'format' | 'checksum';

export type PeppolIdCheck =
  | { ok: true; participant: PeppolParticipant; value: string; known: boolean }
  | { ok: false; problem: PeppolIdProblem };

/**
 * Parses and checks a participant identifier typed by a person:
 * "0208:0123.456.749", "iso6523-actorid-upis::0208:0123456749", spaces
 * around the colon. Returns the normalised `scheme:id`. An unknown scheme
 * code passes on shape alone (`known: false`); a known one must also pass
 * its check digits.
 */
export function validatePeppolParticipantId(raw: string): PeppolIdCheck {
  const text = raw.trim().replace(/^iso6523-actorid-upis::/i, '');
  const match = /^(\d{4})\s*:\s*(\S(?:.*\S)?)$/.exec(text);
  if (!match) return { ok: false, problem: 'format' };
  const scheme = match[1]!;
  const rule = PEPPOL_SCHEMES[scheme];
  const id = rule?.normalize ? rule.normalize(match[2]!) : match[2]!.replace(/\s+/g, '');
  if (!id || id.length > MAX_VALUE_LENGTH || !/^[\x21-\x7e]+$/.test(id)) return { ok: false, problem: 'format' };
  if (rule && !rule.validate(id)) return { ok: false, problem: 'checksum' };
  return { ok: true, participant: { scheme, id }, value: `${scheme}:${id}`, known: !!rule };
}

export const formatPeppolParticipant = (p: PeppolParticipant): string => `${p.scheme}:${p.id}`;

/** `{ scheme, id }` of a valid identifier, undefined otherwise. */
export function parsePeppolParticipantId(raw: string | null | undefined): PeppolParticipant | undefined {
  if (!raw) return undefined;
  const check = validatePeppolParticipantId(raw);
  return check.ok ? check.participant : undefined;
}

/**
 * Peppol document type and process identifiers of BIS Billing 3.0, as the
 * SMP publishes them (Peppol BIS Billing 3.0, section 3 "Identifiers").
 * Providers use them to route; Recommand takes them as `doctypeId` /
 * `processId`.
 */
export const PEPPOL_BIS_PROCESS_ID = 'urn:fdc:peppol.eu:2017:poacc:billing:01:1.0';
export function peppolBisDocumentTypeId(documentType: 'invoice' | 'credit_note'): string {
  const root = documentType === 'credit_note' ? 'CreditNote' : 'Invoice';
  return `urn:oasis:names:specification:ubl:schema:xsd:${root}-2::${root}##urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0::2.1`;
}
