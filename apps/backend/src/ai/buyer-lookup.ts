import { parseVatId } from "@faktur/cz-compliance";
import { eq, ilike, or } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "../../drizzle/schema";
import type { AresContactPrefill } from "../contacts/ares-mapper.util";
import { registryForCountry, type CompanyRegistry, type ContactsService } from "../contacts/contacts.service";

type TenantDb = PostgresJsDatabase<typeof schema>;

/** The buyer IDs the AI read from the request. Country = the buyer's, when said. */
export interface BuyerIds {
  companyId?: string | null;
  vatId?: string | null;
  country?: string | null;
  /** Only to find a saved contact by its exact name; registers are never searched by name. */
  name?: string | null;
}

export type BuyerLookupPlan =
  | { kind: "ares"; ico: string; country: "CZ" | "SK" }
  | { kind: "registry"; query: string; registry: CompanyRegistry }
  | { kind: "none" };

const clean = (v: string | null | undefined) => (v ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
const compact = (v: string) => v.replace(/[\s.-]/g, "").toUpperCase();

/**
 * Where to look a buyer up, by capability rather than by the seller's
 * country: an EU VAT ID goes to VIES, a CZ/SK company ID to ARES / RPO,
 * any other company ID to the register of the buyer's country when Billanta
 * can search it (Companies House, Zefix, GLEIF…). The buyer's country falls
 * back to the VAT prefix, then to the seller's. Never a name search: a
 * spoken name matches too many companies to pick one without a person.
 */
export function planBuyerLookup(ids: BuyerIds, sellerCountry: string): BuyerLookupPlan {
  const vatId = clean(ids.vatId);
  const companyId = clean(ids.companyId);
  const vat = vatId ? parseVatId(vatId) : null;
  const country = (clean(ids.country) || vat?.country || sellerCountry).toUpperCase().replace(/^EL$/, "GR");

  if (vat && vat.country !== "CZ" && vat.country !== "SK") {
    return { kind: "registry", query: compact(vatId), registry: "EU" };
  }
  if (country === "CZ" || country === "SK") {
    // A Czech company's DIČ is CZ + its IČO; a Slovak IČ DPH is not, so SK needs the IČO itself.
    const ico = /^\d{6,8}$/.test(compact(companyId)) ? compact(companyId) : vat?.country === "CZ" && /^\d{8}$/.test(vat.number) ? vat.number : null;
    return ico ? { kind: "ares", ico: ico.padStart(8, "0"), country } : { kind: "none" };
  }
  // A non-EU VAT number (GB 123 4567 89, CHE-… MWST) is the next best ID.
  const query = companyId || vatId;
  if (!query) return { kind: "none" };
  const registry = registryForCountry(country);
  // "auto" is ARES, "EU" has no ID search of its own and the LEI index ("WORLD") knows no local
  // company number: none of them finds a company of this country by its ID.
  if (registry === "auto" || registry === "EU" || registry === "WORLD" || registry === "none") return { kind: "none" };
  return { kind: "registry", query: query.replace(/\s*(MWST|TVA|IVA)$/i, ""), registry };
}

/**
 * A saved contact by company ID, VAT ID or exact name, read under the
 * tenant's RLS. Any ID format: a CRO number or an EIN is matched as stored,
 * not only an 8-digit IČO.
 */
export async function findSavedContact(db: TenantDb, ids: BuyerIds): Promise<typeof schema.contacts.$inferSelect | null> {
  const companyId = clean(ids.companyId);
  const vatId = clean(ids.vatId);
  const name = (ids.name ?? "").trim().slice(0, 200);
  const conditions = [
    companyId ? eq(schema.contacts.ico, compact(companyId)) : undefined,
    companyId && compact(companyId) !== companyId ? eq(schema.contacts.ico, companyId) : undefined,
    vatId ? eq(schema.contacts.dic, compact(vatId)) : undefined,
    name ? ilike(schema.contacts.legalName, name.replace(/[\\%_]/g, (c) => `\\${c}`)) : undefined,
  ].filter((c) => c !== undefined);
  if (conditions.length === 0) return null;
  const [own] = await db.select().from(schema.contacts).where(or(...conditions)).limit(1);
  return own ?? null;
}

export type BuyerLookupResult =
  | { status: "matched"; contact: typeof schema.contacts.$inferSelect | null; prefill: AresContactPrefill }
  | { status: "not_found" | "ambiguous" | "skipped" };

/**
 * A saved contact first (by company ID or VAT ID, read under the tenant's
 * RLS), then the register the plan picks. One register hit is a match,
 * several are left to the person. Registry outages read as not found: the
 * draft gets needs_attention either way.
 */
export async function lookupBuyer(db: TenantDb, contacts: Pick<ContactsService, "lookupById" | "registrySearch">, ids: BuyerIds, sellerCountry: string): Promise<BuyerLookupResult> {
  const own = await findSavedContact(db, ids);
  if (own) {
    return {
      status: "matched",
      contact: own,
      prefill: {
        ico: own.ico ?? "",
        dic: own.dic,
        legalName: own.legalName,
        isVatPayer: own.isVatPayer ?? null,
        addressStreet: own.addressStreet,
        addressCity: own.addressCity,
        addressPostalCode: own.addressPostalCode,
        addressCountry: own.addressCountry,
      },
    };
  }

  return lookupBuyerInRegisters(contacts, ids, sellerCountry);
}

/**
 * The register half of lookupBuyer, without saved contacts: also what the
 * public guest form uses, which has no company and no database.
 */
export async function lookupBuyerInRegisters(
  contacts: Pick<ContactsService, "lookupById" | "registrySearch">,
  ids: BuyerIds,
  sellerCountry: string,
): Promise<BuyerLookupResult> {
  const plan = planBuyerLookup(ids, sellerCountry);
  if (plan.kind === "none") return { status: "skipped" };
  if (plan.kind === "ares") {
    try {
      return { status: "matched", contact: null, prefill: await contacts.lookupById(plan.ico, plan.country) };
    } catch {
      return { status: "not_found" };
    }
  }
  const hits = await contacts.registrySearch(plan.query, plan.registry, "fast");
  if (hits.length === 1) return { status: "matched", contact: null, prefill: hits[0]! };
  return { status: hits.length > 1 ? "ambiguous" : "not_found" };
}
