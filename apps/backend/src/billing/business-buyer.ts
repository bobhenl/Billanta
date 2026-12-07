import { BadRequestException } from "@nestjs/common";
import {
  checkVatPayer,
  isValidIco,
  nonEuBusinessIds,
  platformVatTreatment,
  type BusinessIdProof,
  type PlatformVatTreatment,
  type VatPayerCheck,
} from "@faktur/cz-compliance";

/**
 * Paid plans and add-ons are sold to businesses only: the price is without
 * VAT and the platform invoice goes to a company, so a consumer (and the
 * consumer-protection and foreign VAT registration rules that come with one)
 * is kept out at the till. Free stays open to everyone.
 * - CZ and SK: a valid IČO.
 * - Other EU: a VAT ID that VIES confirms (art. 18 Implementing Regulation
 *   282/2011: the seller may treat the buyer as a business on that basis).
 * - GB, AU, NZ, CA, US, SG, HK, CH, LI, JP: a company or VAT / GST number
 *   that passes its country's checksum. Supplies to them are outside Czech
 *   VAT (§ 9 odst. 1 ZDPH), see docs/legal/selling-abroad.md.
 * - Not Québec: our terms are a contract of adhesion, which a Québec customer
 *   must first get in French (Charter of the French Language, s. 55). Until
 *   French terms exist, see isQuebec.
 * Everyone else is refused until their rules are checked.
 */
export interface BuyerTenant {
  country: string | null;
  ico: string | null;
  dic: string | null;
  taxIds?: Record<string, string> | null;
  addressCountry?: string | null;
  addressPostalCode?: string | null;
  holidayRegion?: string | null;
}

export type BusinessBuyerCode =
  | "business_ico_required"
  | "business_vat_id_required"
  | "business_tax_id_required"
  | "business_country_unsupported"
  | "business_region_unsupported";

export type BusinessBuyerGap =
  | { ok: true; treatment: PlatformVatTreatment; proof: BuyerProof; vatId: string | null }
  | { ok: false; code: BusinessBuyerCode }
  | { ok: false; code: "needs_vies"; vatId: string };

/** What the decision rests on, as it goes into platform_buyer_checks. */
export interface BuyerProof {
  /** `ico` (CZ/SK), `vat_id` (EU, VIES), or a pack ID kind (`company` / `vat`). */
  kind: "ico" | "vat_id" | BusinessIdProof["kind"];
  /** Where it is stored on the tenant (`ico`, `dic`, a tax_ids key). */
  key: string;
  value: string;
  label: string;
  /** `format`: our own checksum; `vies`: confirmed by VIES. */
  source: "format" | "vies";
}

/** The evidence of one passed check, stored with the Checkout session or proforma. */
export interface BuyerEvidence {
  country: string;
  treatment: PlatformVatTreatment;
  proof: BuyerProof;
  /** The VAT ID that goes on the invoice (EU buyers, a SK IČ DPH, a non-EU VAT / GST number), if any. */
  vatId: string | null;
  /** The other proven numbers (non-EU), for the invoice custom fields. */
  otherIds: BusinessIdProof[];
  vies: { state: string; consultationNumber: string | null; requestDate: string | null; name: string | null } | null;
}

function euCountry(country: string | null | undefined): string {
  const c = (country ?? "").trim().toUpperCase();
  return c === "GR" ? "EL" : c;
}

function cleanVat(raw: string | null | undefined): string {
  return (raw ?? "").replace(/[\s.-]/g, "").toUpperCase();
}

/** A Slovak IČ DPH, if the company entered one (in DIČ or tax_ids). Never required: the IČO is the proof. */
function skVatId(t: BuyerTenant): string | null {
  for (const raw of [t.dic, t.taxIds?.ic_dph, t.taxIds?.vat]) {
    const v = cleanVat(raw);
    if (/^SK\d{10}$/.test(v)) return v;
  }
  return null;
}

/**
 * A company in Québec. There is no province field: the holiday region says
 * CA-QC when the company picked it, and otherwise a Canadian postal code
 * starting with G, H or J (Canada Post's Québec letters) does.
 */
export function isQuebec(t: Pick<BuyerTenant, "country" | "addressCountry" | "addressPostalCode" | "holidayRegion">): boolean {
  if ((t.holidayRegion ?? "").trim().toUpperCase() === "CA-QC") return true;
  const addressCountry = (t.addressCountry ?? t.country ?? "").trim().toUpperCase();
  if (addressCountry !== "CA") return false;
  return /^[GHJ]\d[A-Z]/.test((t.addressPostalCode ?? "").replace(/\s/g, "").toUpperCase());
}

/** What the company's own details settle without a network call. */
export function businessBuyerGap(t: BuyerTenant): BusinessBuyerGap {
  const country = euCountry(t.country);
  const treatment = platformVatTreatment(country);
  if (!treatment) return { ok: false, code: "business_country_unsupported" };
  if (isQuebec(t)) return { ok: false, code: "business_region_unsupported" };
  if (country === "CZ" || country === "SK") {
    if (!t.ico || !isValidIco(t.ico)) return { ok: false, code: "business_ico_required" };
    const ico = t.ico.replace(/\s/g, "");
    return {
      ok: true,
      treatment,
      proof: { kind: "ico", key: "ico", value: ico, label: "IČO", source: "format" },
      vatId: country === "SK" ? skVatId(t) : null,
    };
  }
  if (treatment === "outside_eu") {
    const ids = nonEuBusinessIds(country, t);
    const [first] = ids;
    if (!first) return { ok: false, code: "business_tax_id_required" };
    const vat = ids.find((id) => id.kind === "vat");
    return {
      ok: true,
      treatment,
      proof: { kind: first.kind, key: first.key, value: first.value, label: first.label, source: "format" },
      vatId: vat?.value ?? null,
    };
  }
  const raw = cleanVat(t.dic);
  if (!raw) return { ok: false, code: "business_vat_id_required" };
  // A bare number is read with the tax country in front, as people often type it.
  const vatId = /^[A-Z]{2}/.test(raw) ? raw : `${country}${raw}`;
  if (euCountry(vatId.slice(0, 2)) !== country) return { ok: false, code: "business_vat_id_required" };
  return { ok: false, code: "needs_vies", vatId };
}

/** For the billing page: "ok", "needs_vies" (asked at purchase) or the code of what is missing. */
export function businessBuyerStatus(t: BuyerTenant): "ok" | Extract<BusinessBuyerGap, { ok: false }>["code"] {
  const gap = businessBuyerGap(t);
  return gap.ok ? "ok" : gap.code;
}

/** Our own VAT ID, sent to VIES so the answer carries a consultation number. */
function requester(): string | null {
  const dic = cleanVat(process.env.PLATFORM_BILLING_DIC);
  if (!dic) return null;
  return /^[A-Z]{2}/.test(dic) ? dic : `CZ${dic}`;
}

type VatCheck = (vatId: string) => Promise<VatPayerCheck | null>;

const defaultCheck: VatCheck = (vatId) => checkVatPayer(vatId, { timeoutMs: 6000, requester: requester() });

function viesEvidence(r: VatPayerCheck | null): BuyerEvidence["vies"] {
  if (!r) return null;
  return { state: r.state, consultationNumber: r.consultationNumber ?? null, requestDate: r.checkedAt ?? null, name: r.name ?? null };
}

/**
 * Refuses a purchase by a company that isn't shown to be a business, with a
 * 400 the billing page turns into "fill in your IČO / VAT ID". When VIES
 * can't be reached the purchase is refused too (`business_vat_check_unavailable`),
 * to be tried again: letting it through would sell to anyone during an outage.
 * Returns what the decision rests on, to be stored as evidence.
 */
export async function assertBusinessBuyer(t: BuyerTenant, check: VatCheck = defaultCheck): Promise<BuyerEvidence> {
  const gap = businessBuyerGap(t);
  const country = euCountry(t.country);
  if (gap.ok) {
    const otherIds = gap.treatment === "outside_eu" ? nonEuBusinessIds(country, t) : [];
    // A Slovak IČ DPH is asked about for the record only; the IČO already decided.
    const vies = country === "SK" && gap.vatId ? viesEvidence(await check(gap.vatId).catch(() => null)) : null;
    return { country, treatment: gap.treatment, proof: gap.proof, vatId: gap.vatId, otherIds, vies };
  }
  if (gap.code !== "needs_vies") throw new BadRequestException({ error: gap.code, message: gap.code });
  const result = await check(gap.vatId).catch(() => null);
  const state = result?.state ?? "unknown";
  if (state === "valid" || state === "payer" || state === "unreliable") {
    return {
      country,
      treatment: "eu_reverse_charge",
      proof: { kind: "vat_id", key: "dic", value: gap.vatId, label: "VAT ID", source: "vies" },
      vatId: gap.vatId,
      otherIds: [],
      vies: viesEvidence(result),
    };
  }
  const code = state === "unknown" ? "business_vat_check_unavailable" : "business_vat_id_invalid";
  throw new BadRequestException({ error: code, message: code });
}
