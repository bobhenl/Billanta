import { describe, expect, it } from "vitest";
import { checkContactIds, mergeEinvoiceIds } from "./contact-ids";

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

describe("mergeEinvoiceIds", () => {
  // The fictitious "Mario Rossi" codice fiscale of the Agenzia's examples.
  const CF = "RSSMRA85T10A562S";

  it("replaces the sent keys, drops emptied ones and keeps the rest", () => {
    expect(mergeEinvoiceIds({ tax: CF, sdi: "OLD0000", pec: "old@pec.example", other: "x" }, { sdi: "abc1234", pec: "" })).toEqual({ tax: CF, sdi: "ABC1234", other: "x" });
    expect(mergeEinvoiceIds(null, { tax: CF.toLowerCase() })).toEqual({ tax: CF });
  });

  it("refuses an invalid value with the key", () => {
    expect(() => mergeEinvoiceIds({}, { sdi: "AB" })).toThrow(expect.objectContaining({ response: { error: "invalid_tax_id", field: "sdi" } }));
  });
});
