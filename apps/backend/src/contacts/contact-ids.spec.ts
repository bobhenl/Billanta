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

  it("stores an EU customer's VAT ID with its state prefix, which the VAT returns read", () => {
    expect(checkContactIds("PL", { dic: "526-104-08-28" })).toEqual({ ok: true, ico: undefined, dic: "PL5261040828" });
    expect(checkContactIds("PL", { dic: "PL5261040828" })).toEqual({ ok: true, ico: undefined, dic: "PL5261040828" });
    expect(checkContactIds("GR", { dic: "094014201" })).toMatchObject({ ok: true, dic: "EL094014201" });
  });

  it("leaves a non-EU customer's tax ID without a prefix", () => {
    expect(checkContactIds("NO", { dic: "923609016" })).toMatchObject({ ok: true, dic: expect.not.stringMatching(/^NO/) });
  });

  it("takes a customer from a country without a pack as typed", () => {
    expect(checkContactIds("ZZ", { ico: "ABC-1", dic: "X1" })).toEqual({ ok: true, ico: "ABC-1", dic: "X1" });
  });
});
