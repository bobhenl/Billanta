import { countryPack, skDic } from "@faktur/cz-compliance";
import { tenantTaxCountry } from "../tenants/home-currency";

export interface TenantPeppolProfile {
  country: string;
  document: "bis_billing_3" | "pint_ae";
  scheme: string;
  /** `scheme:id` from the company's IDs, null when they are missing or invalid. */
  participantId: string | null;
  /** Billanta can generate a document this country's network accepts. */
  sendable: boolean;
}

/**
 * Where the company sits on Peppol. Slovakia (not a country pack) uses 0245
 * with the DIČ for its 2027 mandate; a pack country uses the scheme of its
 * `peppol` capability. Anything else has no profile and sees no Peppol UI.
 */
export function tenantPeppolProfile(tenant: { country?: string | null; ico?: string | null; dic?: string | null }): TenantPeppolProfile | null {
  const country = tenantTaxCountry(tenant);
  if (country === "SK") {
    const dic = skDic({ dic: tenant.dic ?? undefined });
    return { country, document: "bis_billing_3", scheme: "0245", participantId: dic ? `0245:${dic}` : null, sendable: true };
  }
  const peppol = countryPack(country)?.peppol;
  if (!peppol) return null;
  const id = peppol.participantId({ companyId: tenant.ico, vatId: tenant.dic });
  return { country, document: peppol.document, scheme: peppol.scheme, participantId: id ? `${peppol.scheme}:${id}` : null, sendable: peppol.sendable };
}
