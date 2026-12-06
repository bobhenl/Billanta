import {
  countryDocumentLanguage,
  homeCurrencyForCountry,
  isDocumentLanguage,
  isLegacyCountry,
  type DocumentLanguage,
  type HomeCurrency,
} from "@faktur/cz-compliance";
import { BadRequestException } from "@nestjs/common";
import { eq } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "../../drizzle/schema";

type TaxCountryFields = { country?: string | null; homeCurrency?: string | null };

/**
 * The CZ/SK rule set a tenant row follows (`tenants.country`, 0087): the
 * Czech and Slovak VAT forms, deadlines and exports key on it. Never the
 * postal address and never the UI language. A pack country (DE, PL…) also
 * reads "CZ" here, which is why every CZ/SK-only feature checks
 * `assertLegacyCountry` / `countryFeatures` first; generic code reads
 * `tenantTaxCountry`.
 */
export function tenantCountry(tenant: TaxCountryFields | null | undefined): "CZ" | "SK" {
  return tenant?.country?.trim().toUpperCase() === "SK" ? "SK" : "CZ";
}

/** The real tax country code (CZ, SK, DE, PL…); CZ for a row that somehow lacks it. */
export function tenantTaxCountry(tenant: TaxCountryFields | null | undefined): string {
  const code = tenant?.country?.trim().toUpperCase();
  return code && /^[A-Z]{2}$/.test(code) ? code : "CZ";
}

/**
 * Refuses a CZ/SK-only feature (VAT filings, EPO files, ISDOC, the OSVČ
 * tools) for a company of another country, instead of silently running the
 * Czech rules on its data.
 */
export function assertLegacyCountry(tenant: TaxCountryFields | null | undefined): void {
  if (!isLegacyCountry(tenantTaxCountry(tenant))) throw new BadRequestException("country_not_supported");
}

/**
 * The currency the company keeps its books in: CZK, EUR for a company
 * registered in Slovakia, the pack's currency for any other country (EUR in
 * Germany, PLN in Poland). Derived from the country like the stored
 * `tenants.home_currency`, so a row is never read half-migrated.
 */
export function tenantHomeCurrencyOf(tenant: TaxCountryFields | null | undefined): HomeCurrency {
  return homeCurrencyForCountry(tenantTaxCountry(tenant));
}

/**
 * The language a new document starts in when the caller does not choose:
 * the company's own language when a PDF can speak it, else Czech for a
 * Czech company, Slovak for a Slovak one and the country's language for a
 * pack country (English where no document language fits, its customers
 * rarely read Czech). Same rule as the invoice form.
 */
export function tenantDocumentLanguage(tenant: (TaxCountryFields & { defaultLocale?: string | null }) | null | undefined): DocumentLanguage {
  const own = tenant?.defaultLocale?.trim().toLowerCase();
  if (isDocumentLanguage(own)) return own;
  const country = tenantTaxCountry(tenant);
  return isLegacyCountry(country) ? (country === "SK" ? "sk" : "cs") : countryDocumentLanguage(country);
}

/** Currency and language of a new document the caller left open. */
export async function tenantDocumentDefaults(db: PostgresJsDatabase<typeof schema>, tenantId: string): Promise<{ currency: HomeCurrency; language: DocumentLanguage }> {
  const [tenant] = await db
    .select({ country: schema.tenants.country, defaultLocale: schema.tenants.defaultLocale })
    .from(schema.tenants)
    .where(eq(schema.tenants.id, tenantId));
  return { currency: tenantHomeCurrencyOf(tenant), language: tenantDocumentLanguage(tenant) };
}

export async function tenantHomeCurrency(db: PostgresJsDatabase<typeof schema>, tenantId: string): Promise<HomeCurrency> {
  const [tenant] = await db.select({ country: schema.tenants.country }).from(schema.tenants).where(eq(schema.tenants.id, tenantId));
  return tenantHomeCurrencyOf(tenant);
}
