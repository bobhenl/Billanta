import { BadRequestException } from "@nestjs/common";
import {
  isEuCountry,
  isLegacyCountry,
  isValidLeitwegId,
  normalizeFatturaPaRecipient,
  normalizeLeitwegId,
  normalizeTaxIds,
  taxIdFields,
  validatePeppolParticipantId,
  type FatturaPaRecipient,
} from "@faktur/cz-compliance";

type Ids = { ico?: string | null; dic?: string | null };

/**
 * Checks a customer's IDs against the customer's own country: the Czech and
 * Slovak IČO is 8 digits, a pack country's register number and VAT ID
 * follow that pack (a German HRB number, a Polish NIP…), and a country
 * without a pack is taken as typed. Returns the normalised IDs, or the
 * column that is not valid.
 */
export function checkContactIds(country: string | null | undefined, ids: Ids): ({ ok: true } & Ids) | { ok: false; invalid: string } {
  const upper = (country ?? "").trim().toUpperCase() || "CZ";
  if (isLegacyCountry(upper)) {
    const ico = ids.ico === undefined ? undefined : ids.ico?.trim() || null;
    if (ico && !/^\d{8}$/.test(ico)) return { ok: false, invalid: "ico" };
    return { ok: true, ico, dic: ids.dic };
  }
  const result = normalizeTaxIds(upper, ids);
  if (!result.ok) return result;
  return { ok: true, ico: result.ico, dic: withEuPrefix(upper, result.dic) };
}

/**
 * A pack normalises a VAT ID to its national form (PL NIP without "PL"), but
 * the VAT returns read the customer's state from the prefix: the souhrnné
 * hlášení k_stat and the KH rows need it. An EU customer's DIČ is therefore
 * stored with the prefix, the way VIES knows it (Greece is EL).
 */
function withEuPrefix(country: string, dic: string | null | undefined): string | null | undefined {
  if (!dic || !isEuCountry(country)) return dic;
  const prefix = country === "GR" ? "EL" : country;
  return dic.toUpperCase().startsWith(prefix) ? dic : `${prefix}${dic}`;
}

export type EinvoiceIds = FatturaPaRecipient & {
  /** The buyer's Peppol address (`0208:0403199702`), when it differs from what its IDs give. */
  peppol?: string;
  /** A German public buyer's Leitweg-ID (XRechnung / ZUGFeRD BT-10). */
  leitweg?: string;
  /** A Thai buyer's head office (00000) or branch number. */
  branch?: string;
};

/**
 * The contact's `tax_ids` after an edit of its e-invoice details (Italian
 * codice fiscale, SDI code, PEC; any buyer's Peppol ID; the Leitweg-ID of a
 * German public buyer; a Thai buyer's branch, checked against `country`'s
 * pack): the sent keys replace the stored ones, an empty
 * value removes its key, other keys stay. 400 `invalid_tax_id` naming the
 * first invalid key.
 */
export function mergeEinvoiceIds(
  stored: Record<string, string> | null | undefined,
  sent: EinvoiceIds,
  country?: string | null,
): Record<string, string> {
  const { peppol, leitweg, branch, ...italian } = sent;
  const checked = normalizeFatturaPaRecipient(italian);
  if (!checked.ok) throw new BadRequestException({ error: "invalid_tax_id", field: checked.invalid });
  const value: Record<string, string> = { ...(checked.value as Record<string, string>) };
  if (peppol?.trim()) {
    const id = validatePeppolParticipantId(peppol);
    if (!id.ok) throw new BadRequestException({ error: "invalid_tax_id", field: "peppol" });
    value.peppol = id.value;
  }
  if (leitweg !== undefined) {
    const id = normalizeLeitwegId(leitweg);
    // KoSIT Leitweg-ID format 2.0 with its MOD 97-10 check digits, so a typo never reaches BT-10.
    if (id && !isValidLeitwegId(id)) throw new BadRequestException({ error: "invalid_tax_id", field: "leitweg" });
    if (id) value.leitweg = id;
  }
  if (branch?.trim()) {
    // The head office or branch number the buyer's pack prints on a tax
    // invoice (TH, DG Notification No. 199); refused where no pack asks for it.
    const field = taxIdFields(country).find((f) => f.column === "tax_ids" && f.key === "branch");
    const id = field?.normalize(branch);
    if (!field || !id || !field.validate(id)) throw new BadRequestException({ error: "invalid_tax_id", field: "branch" });
    value.branch = id;
  }
  const out: Record<string, string> = { ...(stored ?? {}) };
  for (const key of Object.keys(sent)) delete out[key];
  return { ...out, ...value };
}
