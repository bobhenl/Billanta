import { BadRequestException } from "@nestjs/common";
import { checkVatPayer, EU_COUNTRIES, isValidIco, type VatPayerCheck } from "@faktur/cz-compliance";

/**
 * Paid plans and add-ons are sold to businesses only: the price is without
 * VAT and the platform invoice goes to a company, so a consumer (and the
 * consumer-protection rules that come with one) is kept out at the till.
 * Free stays open to everyone. A CZ or SK company proves it with a valid
 * IČO; elsewhere in the EU, with a VAT ID that VIES confirms.
 */
export type BusinessBuyerGap =
  | { ok: true }
  | { ok: false; code: "business_ico_required" | "business_vat_id_required" | "business_country_unsupported" }
  | { ok: false; code: "needs_vies"; vatId: string };

const EU = new Set<string>(EU_COUNTRIES);

function euCountry(country: string | null | undefined): string {
  const c = (country ?? "").trim().toUpperCase();
  return c === "GR" ? "EL" : c;
}

/** What the company's own details settle without a network call. */
export function businessBuyerGap(t: { country: string | null; ico: string | null; dic: string | null }): BusinessBuyerGap {
  const country = euCountry(t.country);
  if (country === "CZ" || country === "SK") return t.ico && isValidIco(t.ico) ? { ok: true } : { ok: false, code: "business_ico_required" };
  if (!EU.has(country)) return { ok: false, code: "business_country_unsupported" };
  const raw = (t.dic ?? "").replace(/[\s.-]/g, "").toUpperCase();
  if (!raw) return { ok: false, code: "business_vat_id_required" };
  // A bare number is read with the tax country in front, as people often type it.
  const vatId = /^[A-Z]{2}/.test(raw) ? raw : `${country}${raw}`;
  if (euCountry(vatId.slice(0, 2)) !== country) return { ok: false, code: "business_vat_id_required" };
  return { ok: false, code: "needs_vies", vatId };
}

/** For the billing page: "ok", "needs_vies" (asked at purchase) or the code of what is missing. */
export function businessBuyerStatus(t: { country: string | null; ico: string | null; dic: string | null }): "ok" | Extract<BusinessBuyerGap, { ok: false }>["code"] {
  const gap = businessBuyerGap(t);
  return gap.ok ? "ok" : gap.code;
}

/**
 * Refuses a purchase by a company that isn't shown to be a business, with a
 * 400 the billing page turns into "fill in your IČO / VAT ID". When VIES
 * can't be reached the purchase is refused too (`business_vat_check_unavailable`),
 * to be tried again: letting it through would sell to anyone during an outage.
 */
export async function assertBusinessBuyer(
  t: { country: string | null; ico: string | null; dic: string | null },
  check: (vatId: string) => Promise<VatPayerCheck | null> = (vatId) => checkVatPayer(vatId, { timeoutMs: 6000 }),
): Promise<void> {
  const gap = businessBuyerGap(t);
  if (gap.ok) return;
  if (gap.code !== "needs_vies") throw new BadRequestException({ error: gap.code, message: gap.code });
  const result = await check(gap.vatId).catch(() => null);
  const state = result?.state ?? "unknown";
  if (state === "valid" || state === "payer" || state === "unreliable") return;
  const code = state === "unknown" ? "business_vat_check_unavailable" : "business_vat_id_invalid";
  throw new BadRequestException({ error: code, message: code });
}
