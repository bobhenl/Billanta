import { readFileSync } from "node:fs";
import { join } from "node:path";
import { BadRequestException } from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";
import { assertBusinessBuyer, businessBuyerGap, businessBuyerStatus } from "./business-buyer";

const answer = (state: string, extra: Record<string, unknown> = {}) =>
  vi.fn(async (vatId: string) => ({ vatId, state, source: "VIES", name: null, bankAccounts: [], ...extra }) as never);

async function code(promise: Promise<unknown>): Promise<string | null> {
  const err = await promise.then(() => null, (e: unknown) => e);
  if (err === null) return null;
  expect(err).toBeInstanceOf(BadRequestException);
  return ((err as BadRequestException).getResponse() as { error: string }).error;
}

describe("businessBuyerGap", () => {
  it("lets a CZ or SK company with a valid IČO through without asking anyone", () => {
    expect(businessBuyerGap({ country: "CZ", ico: "27604977", dic: null })).toMatchObject({ ok: true, treatment: "domestic", proof: { kind: "ico", value: "27604977" } });
    expect(businessBuyerGap({ country: "SK", ico: "35757442", dic: null })).toMatchObject({ ok: true, treatment: "eu_reverse_charge", vatId: null });
  });

  it("keeps a Slovak IČ DPH for the invoice, but never requires it", () => {
    expect(businessBuyerGap({ country: "SK", ico: "35757442", dic: "SK 2020317068" })).toMatchObject({ ok: true, vatId: "SK2020317068" });
    expect(businessBuyerGap({ country: "SK", ico: "35757442", dic: "2020317068" })).toMatchObject({ ok: true, vatId: null });
  });

  it("wants a valid IČO in CZ and SK, a DIČ alone is not enough", () => {
    expect(businessBuyerGap({ country: "CZ", ico: null, dic: "CZ27604977" })).toEqual({ ok: false, code: "business_ico_required" });
    expect(businessBuyerGap({ country: "CZ", ico: "27604978", dic: null })).toEqual({ ok: false, code: "business_ico_required" });
  });

  it("sends another EU company's VAT ID to VIES, with the country added to a bare number", () => {
    expect(businessBuyerGap({ country: "DE", ico: null, dic: "DE 123 456 789" })).toEqual({ ok: false, code: "needs_vies", vatId: "DE123456789" });
    expect(businessBuyerGap({ country: "AT", ico: null, dic: "U12345678" })).toEqual({ ok: false, code: "needs_vies", vatId: "ATU12345678" });
    expect(businessBuyerGap({ country: "GR", ico: null, dic: "EL123456789" })).toMatchObject({ code: "needs_vies" });
  });

  it("refuses a missing or foreign VAT ID in the EU", () => {
    expect(businessBuyerGap({ country: "DE", ico: null, dic: null })).toEqual({ ok: false, code: "business_vat_id_required" });
    expect(businessBuyerGap({ country: "DE", ico: null, dic: "FR12345678901" })).toEqual({ ok: false, code: "business_vat_id_required" });
  });

  it("sells outside the EU to a company with a valid business or VAT number", () => {
    expect(businessBuyerGap({ country: "GB", ico: "00445790", dic: "GB 999 9999 73" })).toMatchObject({
      ok: true,
      treatment: "outside_eu",
      proof: { kind: "vat", key: "dic", value: "999999973", source: "format" },
      vatId: "999999973",
    });
    expect(businessBuyerGap({ country: "AU", ico: "51 824 753 556", dic: null })).toMatchObject({ ok: true, proof: { kind: "company" }, vatId: null });
    expect(businessBuyerGap({ country: "US", ico: "12-3456789", dic: null })).toMatchObject({ ok: true, treatment: "outside_eu" });
  });

  it("refuses a company outside the EU without a valid number, and a US SSN", () => {
    expect(businessBuyerGap({ country: "GB", ico: null, dic: null })).toEqual({ ok: false, code: "business_tax_id_required" });
    expect(businessBuyerGap({ country: "AU", ico: "51 824 753 557", dic: null })).toEqual({ ok: false, code: "business_tax_id_required" });
    expect(businessBuyerGap({ country: "US", ico: null, dic: null, taxIds: { tax: "123-45-6789" } })).toEqual({ ok: false, code: "business_tax_id_required" });
  });

  it("does not sell to countries nobody has checked", () => {
    for (const country of ["NO", "KR", "AE"]) {
      expect(businessBuyerStatus({ country, ico: "12345678", dic: "CHE-123.456.788" }), country).toBe("business_country_unsupported");
    }
  });

  it("sells to a Swiss or Liechtenstein business with a valid UID or MWST number", () => {
    expect(businessBuyerGap({ country: "CH", ico: "CHE-123.456.788", dic: null })).toMatchObject({
      ok: true,
      treatment: "outside_eu",
      proof: { kind: "company", value: "CHE-123.456.788" },
      vatId: null,
    });
    expect(businessBuyerGap({ country: "CH", ico: null, dic: "CHE-123.456.788 MWST" })).toMatchObject({ ok: true, vatId: "CHE-123.456.788 MWST" });
    expect(businessBuyerGap({ country: "LI", ico: null, dic: "12345" })).toMatchObject({ ok: true, proof: { kind: "vat" } });
    expect(businessBuyerStatus({ country: "CH", ico: "CHE-123.456.789", dic: null })).toBe("business_tax_id_required");
  });

  it("sells to a Japanese business with a corporate or T registration number", () => {
    expect(businessBuyerGap({ country: "JP", ico: "7000012050002", dic: "T7000012050002" })).toMatchObject({
      ok: true,
      treatment: "outside_eu",
      proof: { kind: "vat", value: "T7000012050002" },
      vatId: "T7000012050002",
    });
    expect(businessBuyerStatus({ country: "JP", ico: "1234567890123", dic: null })).toBe("business_tax_id_required");
  });

  it("refuses a Canadian company in Québec, by holiday region or postal code", () => {
    const ca = { country: "CA", ico: "123456782", dic: null, addressCountry: "CA" };
    expect(businessBuyerStatus({ ...ca, addressPostalCode: "M5V 2T6" })).toBe("ok");
    for (const postal of ["H2X 1Y4", "g1r4p5", "J8Y 6T3"]) {
      expect(businessBuyerStatus({ ...ca, addressPostalCode: postal }), postal).toBe("business_region_unsupported");
    }
    expect(businessBuyerStatus({ ...ca, addressPostalCode: "K1A 0B1", holidayRegion: "CA-QC" })).toBe("business_region_unsupported");
    // A Québec-looking postal code outside Canada says nothing about Québec.
    expect(businessBuyerStatus({ country: "GB", ico: "00445790", dic: null, addressCountry: "GB", addressPostalCode: "H2X 1Y4" })).toBe("ok");
  });
});

describe("billing page messages", () => {
  const LOCALES = ["cs", "sk", "en", "de", "pl", "uk", "hu", "ro", "fr", "es", "it", "nl", "pt"];
  const messages = (locale: string) =>
    JSON.parse(readFileSync(join(__dirname, `../../../frontend/messages/${locale}.json`), "utf8")) as {
      billing: { errors: Record<string, string>; buyer: Record<string, string> };
    };

  it("explains the Québec refusal in every locale, as an error and as the banner", () => {
    for (const locale of LOCALES) {
      const { errors, buyer } = messages(locale).billing;
      expect(errors.business_region_unsupported, locale).toMatch(/Qu[ée]be(c|qu)|Квебек/);
      expect(buyer.business_region_unsupported, locale).toMatch(/Qu[ée]be(c|qu)|Квебек/);
    }
  });
});

describe("assertBusinessBuyer", () => {
  it("never asks VIES for a CZ company", async () => {
    const check = answer("valid");
    expect(await code(assertBusinessBuyer({ country: "CZ", ico: "27604977", dic: null }, check))).toBeNull();
    expect(check).not.toHaveBeenCalled();
  });

  it("accepts a VAT ID VIES confirms and refuses one it rejects", async () => {
    const de = { country: "DE", ico: null, dic: "DE123456789" };
    expect(await code(assertBusinessBuyer(de, answer("valid")))).toBeNull();
    expect(await code(assertBusinessBuyer(de, answer("invalid")))).toBe("business_vat_id_invalid");
  });

  it("returns the VIES consultation number as evidence", async () => {
    const ev = await assertBusinessBuyer(
      { country: "DE", ico: null, dic: "DE123456789" },
      answer("valid", { consultationNumber: "WAPI1", checkedAt: "2026-12-07T10:00:00Z", name: "ACME" }),
    );
    expect(ev).toEqual({
      country: "DE",
      treatment: "eu_reverse_charge",
      proof: { kind: "vat_id", key: "dic", value: "DE123456789", label: "VAT ID", source: "vies" },
      vatId: "DE123456789",
      otherIds: [],
      vies: { state: "valid", consultationNumber: "WAPI1", requestDate: "2026-12-07T10:00:00Z", name: "ACME" },
    });
  });

  it("records a Slovak IČ DPH in VIES without letting VIES decide", async () => {
    const sk = { country: "SK", ico: "35757442", dic: "SK2020317068" };
    const ev = await assertBusinessBuyer(sk, answer("invalid"));
    expect(ev).toMatchObject({ treatment: "eu_reverse_charge", vatId: "SK2020317068", vies: { state: "invalid" } });
    expect(await code(assertBusinessBuyer(sk, vi.fn(async () => Promise.reject(new Error("down")))))).toBeNull();
  });

  it("refuses for now when VIES can't be asked, so it can be tried again", async () => {
    const de = { country: "DE", ico: null, dic: "DE123456789" };
    expect(await code(assertBusinessBuyer(de, answer("unknown")))).toBe("business_vat_check_unavailable");
    expect(await code(assertBusinessBuyer(de, vi.fn(async () => Promise.reject(new Error("timeout")))))).toBe("business_vat_check_unavailable");
  });

  it("passes a UK company without asking anyone and lists every proven number", async () => {
    const check = answer("valid");
    const ev = await assertBusinessBuyer({ country: "GB", ico: "00445790", dic: "GB999999973" }, check);
    expect(check).not.toHaveBeenCalled();
    expect(ev.treatment).toBe("outside_eu");
    expect(ev.otherIds.map((id) => id.kind)).toEqual(["vat", "company"]);
    expect(await code(assertBusinessBuyer({ country: "GB", ico: null, dic: null }, check))).toBe("business_tax_id_required");
  });
});
