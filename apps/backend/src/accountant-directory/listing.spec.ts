import { describe, expect, it } from "vitest";
import { filterListings, listingEligible, listingForCountry, saveListingSchema, type PublicListing } from "./listing";

const base = {
  displayName: "  Účetnictví   Novák ",
  regions: ["CZ-64"],
  services: ["vat", "bookkeeping", "vat"],
  languages: ["cs"],
  contactEmail: "Info@Novak.cz",
};

describe("saveListingSchema", () => {
  it("normalises names, order and duplicates", () => {
    const v = saveListingSchema.parse({ ...base, website: "novak.cz", priceHint: "  od 1 500 Kč / měsíc ", bio: "" });
    expect(v.displayName).toBe("Účetnictví Novák");
    expect(v.services).toEqual(["bookkeeping", "vat"]);
    expect(v.contactEmail).toBe("info@novak.cz");
    expect(v.website).toBe("https://novak.cz");
    expect(v.priceHint).toBe("od 1 500 Kč / měsíc");
    expect(v.bio).toBeNull();
  });

  it("leaves the region rule to the company's country", () => {
    expect(saveListingSchema.safeParse({ ...base, regions: [] }).success).toBe(true);
  });

  it("needs a way to make contact", () => {
    expect(saveListingSchema.safeParse({ ...base, contactEmail: "" }).success).toBe(false);
    expect(saveListingSchema.safeParse({ ...base, contactEmail: "", website: "https://novak.cz" }).success).toBe(true);
  });

  it("rejects unknown codes and odd websites", () => {
    expect(saveListingSchema.safeParse({ ...base, regions: ["CZ-99"] }).success).toBe(false);
    expect(saveListingSchema.safeParse({ ...base, services: ["crypto"] }).success).toBe(false);
    expect(saveListingSchema.safeParse({ ...base, website: "javascript:alert(1)" }).success).toBe(false);
    expect(saveListingSchema.safeParse({ ...base, website: "https://localhost" }).success).toBe(false);
  });
});

describe("listingForCountry", () => {
  const values = saveListingSchema.parse(base);
  const noRegion = saveListingSchema.parse({ ...base, regions: [] });

  it("keeps the IČO and region rules for Czech and Slovak companies", () => {
    expect(listingForCountry(values, { country: "CZ", ico: null })).toEqual({ ok: false, error: "ico_required" });
    expect(listingForCountry(noRegion, { country: "SK", ico: "12345678" })).toEqual({ ok: false, error: "region_required" });
    expect(listingForCountry({ ...noRegion, remote: true }, { country: "SK", ico: "12345678" }).ok).toBe(true);
    expect(listingForCountry(values, { country: "CZ", ico: "12345678" })).toEqual({ ok: true, values });
  });

  it("lists a company elsewhere without an IČO and without Czech regions", () => {
    expect(listingForCountry(noRegion, { country: "AU", ico: null })).toEqual({ ok: true, values: noRegion });
    const result = listingForCountry(values, { country: "de", ico: null });
    expect(result.ok && result.values.regions).toEqual([]);
  });

  it("tells the settings page who may submit", () => {
    expect(listingEligible({ country: "CZ", ico: null })).toBe(false);
    expect(listingEligible({ country: "CZ", ico: "12345678" })).toBe(true);
    expect(listingEligible({ country: "US", ico: null })).toBe(true);
  });
});

const listing = (over: Partial<PublicListing>): PublicListing => ({
  id: over.name ?? "x",
  name: "x",
  bio: null,
  regions: [],
  remote: false,
  services: ["bookkeeping"],
  languages: ["cs"],
  priceHint: null,
  contactEmail: "a@b.cz",
  website: null,
  profileSlug: null,
  country: "CZ",
  ...over,
});

describe("filterListings", () => {
  const brno = listing({ name: "brno", regions: ["CZ-64"], services: ["vat"] });
  const praha = listing({ name: "praha", regions: ["CZ-10"] });
  const onlineCz = listing({ name: "online-cz", regions: ["CZ-10"], remote: true });
  const onlineAny = listing({ name: "online-any", remote: true });
  const bratislava = listing({ name: "ba", regions: ["SK-BL"], remote: true });
  const all = [brno, praha, onlineCz, onlineAny, bratislava];
  const names = (l: PublicListing[]) => l.map((x) => x.name);

  it("keeps everything without filters and ignores unknown codes", () => {
    expect(names(filterListings(all, {}))).toEqual(names(all));
    expect(names(filterListings(all, { region: "XX-1", service: "nope" }))).toEqual(names(all));
  });

  it("matches a region directly or through remote work in the same country", () => {
    expect(names(filterListings(all, { region: "CZ-64" }))).toEqual(["brno", "online-cz", "online-any"]);
    expect(names(filterListings(all, { region: "SK-KI" }))).toEqual(["online-any", "ba"]);
  });

  it("filters by the company's country, ignoring malformed codes", () => {
    const sydney = listing({ name: "syd", country: "AU", remote: true });
    expect(names(filterListings([...all, sydney], { country: "au" }))).toEqual(["syd"]);
    expect(names(filterListings([...all, sydney], { country: "CZ" }))).toEqual(names(all));
    expect(names(filterListings([...all, sydney], { country: "AUS" }))).toEqual(names([...all, sydney]));
  });

  it("combines region and service", () => {
    expect(names(filterListings(all, { region: "CZ-64", service: "vat" }))).toEqual(["brno"]);
  });
});
