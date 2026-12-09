import { describe, expect, it } from "vitest";
import { addressCountryAfter, countryChange, documentLanguageAfter, dueDaysAfter, holidayRegionValue, taxIdValues } from "./country-change";

describe("addressCountryAfter", () => {
  const de = { country: "DE" };
  it("moves an address that still shows the old tax country (the CZ default)", () => {
    expect(addressCountryAfter(de, "CZ", "CZ", undefined)).toBe("DE");
    expect(addressCountryAfter(de, "CZ", null, undefined)).toBe("DE");
    expect(addressCountryAfter(de, "sk", "SK", undefined)).toBe("DE");
  });
  it("keeps an address the patch sets or the company typed abroad", () => {
    expect(addressCountryAfter(de, "CZ", "CZ", "AT")).toBeUndefined();
    expect(addressCountryAfter(de, "CZ", "AT", undefined)).toBeUndefined();
  });
  it("does nothing without a country change", () => {
    expect(addressCountryAfter(null, "CZ", "CZ", undefined)).toBeUndefined();
  });
});

describe("documentLanguageAfter", () => {
  it("moves the Czech column default to the new country's language", () => {
    expect(documentLanguageAfter({ country: "CH" }, "CZ", "cs", undefined)).toBe("de");
    expect(documentLanguageAfter({ country: "LU" }, "CZ", "cs", undefined)).toBe("fr");
    expect(documentLanguageAfter({ country: "DE" }, "SK", "sk", undefined)).toBe("de");
    expect(documentLanguageAfter({ country: "BE" }, "CZ", null, undefined)).toBe("en");
  });
  it("keeps a language the company picked or the patch sets", () => {
    expect(documentLanguageAfter({ country: "CH" }, "CZ", "en", undefined)).toBeUndefined();
    expect(documentLanguageAfter({ country: "CH" }, "CZ", "cs", "fr")).toBeUndefined();
    expect(documentLanguageAfter(null, "CZ", "cs", undefined)).toBeUndefined();
  });
});

describe("dueDaysAfter", () => {
  it("moves the Czech 14 days to the new country's usual term", () => {
    expect(dueDaysAfter({ country: "IE" }, "CZ", 14, undefined)).toBe(30);
    expect(dueDaysAfter({ country: "NZ" }, "SK", 14, undefined)).toBe(20);
    expect(dueDaysAfter({ country: "CZ" }, "IE", 30, undefined)).toBe(14);
  });
  it("leaves the term where the new country has the same one or no default of its own", () => {
    expect(dueDaysAfter({ country: "AU" }, "CZ", 14, undefined)).toBeUndefined();
    expect(dueDaysAfter({ country: "JP" }, "CZ", 14, undefined)).toBeUndefined();
  });
  it("keeps a term the company picked or the patch sets", () => {
    expect(dueDaysAfter({ country: "IE" }, "CZ", 21, undefined)).toBeUndefined();
    expect(dueDaysAfter({ country: "IE" }, "CZ", 14, 7)).toBeUndefined();
    expect(dueDaysAfter(null, "CZ", 14, undefined)).toBeUndefined();
  });
});

describe("countryChange", () => {
  it("does nothing when the field is left out or unchanged", () => {
    expect(countryChange("CZ", undefined, true)).toBeNull();
    expect(countryChange("SK", "sk", true)).toBeNull();
  });

  it("switches an unlocked company and its home currency", () => {
    expect(countryChange("CZ", "SK", false)).toEqual({ country: "SK", homeCurrency: "EUR" });
    expect(countryChange("SK", "cz", false)).toEqual({ country: "CZ", homeCurrency: "CZK" });
  });

  it("refuses a change after the first issued invoice", () => {
    expect(() => countryChange("CZ", "SK", true)).toThrow("country_locked");
  });

  it("refuses a country that is not open yet", () => {
    expect(() => countryChange("CZ", "DE", false, [])).toThrow("country_not_supported");
    expect(() => countryChange("CZ", "XX", false, "all")).toThrow("country_not_supported");
  });

  it("opens a pack country listed in EXTRA_COUNTRIES, with the pack's currency", () => {
    expect(countryChange("CZ", "de", false, ["DE", "PL"])).toEqual({ country: "DE", homeCurrency: "EUR" });
    expect(countryChange("CZ", "PL", false, ["DE", "PL"])).toEqual({ country: "PL", homeCurrency: "PLN" });
    expect(countryChange("CZ", "HU", false, "all")).toEqual({ country: "HU", homeCurrency: "HUF" });
    expect(() => countryChange("CZ", "HU", false, ["DE", "PL"])).toThrow("country_not_supported");
    expect(() => countryChange("CZ", "DE", true, ["DE"])).toThrow("country_locked");
  });
});

describe("taxIdValues", () => {
  it("keeps the Czech and Slovak formats as they were", () => {
    expect(taxIdValues("CZ", { ico: "12345678", dic: "CZ12345678" })).toMatchObject({ ico: "12345678", dic: "CZ12345678" });
    expect(() => taxIdValues("CZ", { ico: "HRB 12345" })).toThrow("invalid_tax_id_ico");
    expect(() => taxIdValues("SK", { dic: "DE123456789X" })).toThrow("invalid_tax_id_dic");
  });

  it("checks and normalises a pack country's IDs with its pack", () => {
    expect(taxIdValues("DE", { dic: "de 811 907 980" }).dic).toBe("DE811907980");
    // DE123456789 has the right shape but fails the USt-IdNr. check digit.
    expect(() => taxIdValues("DE", { dic: "DE123456789" })).toThrow("invalid_tax_id_dic");
    expect(() => taxIdValues("PL", { dic: "PL1234567890" })).toThrow("invalid_tax_id_dic");
    // The PL pack stores the bare NIP.
    expect(taxIdValues("PL", { dic: "PL5260250995" }).dic).toBe("5260250995");
  });
});

describe("holidayRegionValue", () => {
  it("stores a Land or canton of the tax country, upper-cased", () => {
    expect(holidayRegionValue("DE", "de-by", null, false)).toBe("DE-BY");
    expect(holidayRegionValue("CH", "CH-GE", null, false)).toBe("CH-GE");
    expect(holidayRegionValue("DE", null, "DE-BY", false)).toBeNull();
    expect(holidayRegionValue("DE", undefined, "DE-BY", false)).toBeUndefined();
  });

  it("refuses a region of another country or of a pack without regions", () => {
    expect(() => holidayRegionValue("DE", "CH-ZH", null, false)).toThrow("invalid_holiday_region");
    expect(() => holidayRegionValue("LI", "LI-01", null, false)).toThrow("invalid_holiday_region");
    expect(() => holidayRegionValue("CZ", "DE-BY", null, false)).toThrow("invalid_holiday_region");
  });

  it("drops a region that no longer fits after a country change", () => {
    expect(holidayRegionValue("CH", undefined, "DE-BY", true)).toBeNull();
    expect(holidayRegionValue("DE", undefined, null, true)).toBeUndefined();
  });
});
