import { countryFeatures, type CountryPrefs } from "@faktur/cz-compliance";

/**
 * Who a creator platform is in the books. The research behind each entry,
 * with sources, is in docs/payout-imports.md; the model decides which drafts
 * an import creates (payout-plan.ts).
 *
 * - `mor`: the platform buys the content and resells it (merchant of
 *   record). The creator's income is the net amount, a supply to the
 *   platform; the platform's fees are its margin, not an expense.
 * - `direct`: the creator sells to fans; the platform takes a commission,
 *   which is an expense from the platform.
 * - `unclear`: the terms don't say who the seller is. Drafts follow the
 *   `direct` reading, with a note that explains the other one.
 */
export const PAYOUT_PLATFORMS = ["tebex", "builtbybit", "voxel", "herohero", "forendors", "paddle", "gumroad", "polar", "fastspring", "googleplay", "appstore"] as const;
export type PayoutPlatform = (typeof PAYOUT_PLATFORMS)[number];

export const isPayoutPlatform = (v: unknown): v is PayoutPlatform => typeof v === "string" && (PAYOUT_PLATFORMS as readonly string[]).includes(v);

/** Czech platforms that pay out to Czech and Slovak creators only (countryFeatures().czSkPayoutPlatforms). */
const CZ_SK_PAYOUT_PLATFORMS: ReadonlySet<PayoutPlatform> = new Set(["herohero", "forendors"]);

/**
 * Whether a company of this tax country can import the platform's payouts.
 * The company may show or hide the Czech ones itself (Settings → Country and
 * documents, e.g. a Czech creator who moved abroad); the pack decides otherwise.
 */
export function payoutPlatformOffered(platform: PayoutPlatform, country: string, prefs?: CountryPrefs | null): boolean {
  return !CZ_SK_PAYOUT_PLATFORMS.has(platform) || (prefs?.czSkApps ?? countryFeatures(country).czSkPayoutPlatforms);
}

export interface PlatformParty {
  legalName: string;
  country: string;
  ico?: string;
}

export interface PlatformInfo {
  label: string;
  model: "mor" | "direct" | "unclear";
  /** The platform issues the invoice for the creator's supply itself: never issue a second one. */
  selfBilled: boolean;
  /** The merchant of record (mor) or the party that charges the fees (direct, unclear). */
  party: PlatformParty;
  /** VAT rate already included in the platform's commission, for a domestic platform. */
  commissionVatIncluded?: number;
  /** Currency when the export has no currency column. */
  defaultCurrency?: string;
}

const TEBEX: PlatformParty = { legalName: "Tebex Limited", country: "GB" };

export const PLATFORMS: Record<PayoutPlatform, PlatformInfo> = {
  tebex: { label: "Tebex", model: "mor", selfBilled: true, party: TEBEX },
  // Checkout and wallet run on Tebex, which is the merchant of record for BuiltByBit sales.
  builtbybit: { label: "BuiltByBit", model: "mor", selfBilled: true, party: TEBEX },
  voxel: { label: "voxel.shop", model: "unclear", selfBilled: false, party: { legalName: "Voxel Game Services LLC", country: "US" } },
  herohero: { label: "Herohero", model: "direct", selfBilled: false, party: { legalName: "Herohero a.s.", country: "CZ" }, commissionVatIncluded: 21 },
  // Payouts go only to a Czech account, in CZK.
  forendors: {
    label: "Forendors",
    model: "direct",
    selfBilled: false,
    party: { legalName: "NEBUDE s.r.o.", country: "CZ", ico: "09650504" },
    commissionVatIncluded: 21,
    defaultCurrency: "CZK",
  },
  // Paddle resells as Paddle.com Inc. to US buyers and as Paddle.com Market Limited to everyone else;
  // its reverse invoice for the payout says which one the creator supplied (see the review note).
  paddle: { label: "Paddle", model: "mor", selfBilled: true, party: { legalName: "Paddle.com Market Limited", country: "GB" } },
  // Merchant of record (reseller) since 1 January 2025. The payout report is in USD.
  gumroad: { label: "Gumroad", model: "mor", selfBilled: false, party: { legalName: "Gumroad, Inc.", country: "US" }, defaultCurrency: "USD" },
  // Merchant of record; it prepares a reverse invoice for each payout in the dashboard.
  polar: { label: "Polar", model: "mor", selfBilled: true, party: { legalName: "Polar Software, Inc.", country: "US" } },
  // Reseller; the seller invoices FastSpring for the period from its statements.
  fastspring: { label: "FastSpring", model: "mor", selfBilled: false, party: { legalName: "Bright Market, LLC (FastSpring)", country: "US" } },
  // Google sells apps to EU buyers as merchant of record through Google Commerce Limited (Ireland).
  googleplay: { label: "Google Play", model: "mor", selfBilled: false, party: { legalName: "Google Commerce Limited", country: "IE" } },
  // Apple is the commissionaire (merchant of record) for EU App Store sales through its Irish company.
  appstore: { label: "App Store", model: "mor", selfBilled: false, party: { legalName: "Apple Distribution International Ltd", country: "IE" } },
};
