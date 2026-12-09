import { DIRECTORY_TRADES, SLUG_PATTERN, TOWN_SLUG_PATTERN, type DirectoryTrade } from "../tenants/public-profile";

// `type`, not `interface` – see the note in public-invoices.service.ts.
export type DirectoryRow = {
  slug: string | null;
  company_name: string;
  tagline: string | null;
  trade: string | null;
  town: string | null;
  city: string | null;
  country: string;
  has_logo: boolean;
};

/** One listed profile, as the directory and town pages show it. Nothing the profile page doesn't show already. */
export interface DirectoryListing {
  slug: string;
  name: string;
  tagline: string | null;
  trade: DirectoryTrade;
  /** Czech or Slovak municipality slug (the town pages); null for a company elsewhere (0158). */
  town: string | null;
  /** The address city, only when the owner shows the address on the profile. */
  city: string | null;
  country: string;
  hasLogo: boolean;
}

const isTrade = (v: string | null | undefined): v is DirectoryTrade => (DIRECTORY_TRADES as readonly string[]).includes(v ?? "");

/** Drops rows a hand-edited jsonb could still slip past the SQL (bad slug, town or trade). */
export function toDirectoryListing(row: DirectoryRow): DirectoryListing | null {
  const slug = row.slug?.toLowerCase() ?? "";
  const town = row.town?.toLowerCase() || null;
  if (!SLUG_PATTERN.test(slug) || (town !== null && !TOWN_SLUG_PATTERN.test(town)) || !isTrade(row.trade)) return null;
  return {
    slug,
    name: row.company_name,
    tagline: row.tagline?.trim() || null,
    trade: row.trade,
    town,
    city: row.city?.trim() || null,
    country: (row.country ?? "").trim().toUpperCase(),
    hasLogo: row.has_logo,
  };
}

/**
 * `?trade=`, `?town=` and `?country=`. Unlike the accountant filters, an
 * unknown value matches nothing: a directory page for a trade, town or
 * country that doesn't exist must come out empty (and noindex), not list everyone.
 */
export function filterDirectory(
  listings: DirectoryListing[],
  filter: { trade?: string; town?: string; country?: string },
): DirectoryListing[] {
  const trade = filter.trade?.trim().toLowerCase();
  const town = filter.town?.trim().toLowerCase();
  const country = filter.country?.trim().toUpperCase();
  if (trade && !isTrade(trade)) return [];
  if (town && !TOWN_SLUG_PATTERN.test(town)) return [];
  if (country && !/^[A-Z]{2}$/.test(country)) return [];
  return listings.filter((l) => (!trade || l.trade === trade) && (!town || l.town === town) && (!country || l.country === country));
}
