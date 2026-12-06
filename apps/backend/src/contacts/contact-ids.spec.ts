import { describe, expect, it } from "vitest";
import { checkContactIds } from "./contact-ids";

describe("checkContactIds", () => {
  it("keeps the 8-digit IČO rule for Czech and Slovak customers", () => {
    expect(checkContactIds("CZ", { ico: "12345678", dic: "CZ12345678" })).toEqual({ ok: true, ico: "12345678", dic: "CZ12345678" });
    expect(checkContactIds("sk", { ico: "1234567" })).toEqual({ ok: false, invalid: "ico" });
    expect(checkContactIds(null, { ico: "HRB 12345" })).toEqual({ ok: false, invalid: "ico" });
    expect(checkContactIds("CZ", { ico: "" })).toEqual({ ok: true, ico: null, dic: undefined });
  });

  it("checks a pack country's customer against that pack and normalises", () => {
    expect(checkContactIds("DE", { ico: "hrb  12345", dic: "136695976" })).toEqual({ ok: true, ico: "HRB 12345", dic: "DE136695976" });
    expect(checkContactIds("DE", { dic: "DE136695977" })).toEqual({ ok: false, invalid: "dic" });
  });

  it("takes a customer from a country without a pack as typed", () => {
    expect(checkContactIds("ZZ", { ico: "ABC-1", dic: "X1" })).toEqual({ ok: true, ico: "ABC-1", dic: "X1" });
  });
});
