import { BadRequestException } from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";
import { assertBusinessBuyer, businessBuyerGap } from "./business-buyer";

const answer = (state: string) => vi.fn(async (vatId: string) => ({ vatId, state, source: "VIES", name: null, bankAccounts: [] }) as never);

async function code(promise: Promise<unknown>): Promise<string | null> {
  const err = await promise.then(() => null, (e: unknown) => e);
  if (err === null) return null;
  expect(err).toBeInstanceOf(BadRequestException);
  return ((err as BadRequestException).getResponse() as { error: string }).error;
}

describe("businessBuyerGap", () => {
  it("lets a CZ or SK company with a valid IČO through without asking anyone", () => {
    expect(businessBuyerGap({ country: "CZ", ico: "27604977", dic: null })).toEqual({ ok: true });
    expect(businessBuyerGap({ country: "SK", ico: "35757442", dic: null })).toEqual({ ok: true });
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

  it("refuses a missing or foreign VAT ID and a country outside the EU", () => {
    expect(businessBuyerGap({ country: "DE", ico: null, dic: null })).toEqual({ ok: false, code: "business_vat_id_required" });
    expect(businessBuyerGap({ country: "DE", ico: null, dic: "FR12345678901" })).toEqual({ ok: false, code: "business_vat_id_required" });
    expect(businessBuyerGap({ country: "US", ico: null, dic: "123" })).toEqual({ ok: false, code: "business_country_unsupported" });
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

  it("refuses for now when VIES can't be asked, so it can be tried again", async () => {
    const de = { country: "DE", ico: null, dic: "DE123456789" };
    expect(await code(assertBusinessBuyer(de, answer("unknown")))).toBe("business_vat_check_unavailable");
    expect(await code(assertBusinessBuyer(de, vi.fn(async () => Promise.reject(new Error("timeout")))))).toBe("business_vat_check_unavailable");
  });
});
