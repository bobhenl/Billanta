import { describe, expect, it } from "vitest";
import { demoCountry } from "./demo-country";

describe("demoCountry", () => {
  it("takes a pack country only when the deployment opened it", () => {
    expect(demoCountry("intl_company", "gb", ["GB", "AU"])).toEqual({ ok: true, country: "GB" });
    expect(demoCountry("intl_freelancer", "AU", "all")).toEqual({ ok: true, country: "AU" });
    expect(demoCountry("intl_company", "DE", ["GB"])).toEqual({ ok: false });
    expect(demoCountry("intl_company", "XX", "all")).toEqual({ ok: false });
    expect(demoCountry("intl_company", undefined, "all")).toEqual({ ok: false });
  });

  it("keeps CZ and SK on their own kinds", () => {
    expect(demoCountry("intl_company", "CZ", "all")).toEqual({ ok: false });
    expect(demoCountry("cz_vat_sro", "GB", "all")).toEqual({ ok: true });
    expect(demoCountry("sk_freelancer", undefined, [])).toEqual({ ok: true });
  });
});
