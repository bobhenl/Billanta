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

  it("stores a Thai buyer's head office or branch as its five digits", () => {
    expect(mergeEinvoiceIds({ branch: "00001" }, { branch: "สำนักงานใหญ่" }, "TH")).toEqual({ branch: "00000" });
    expect(mergeEinvoiceIds({}, { branch: "สาขาที่ 3" }, "th")).toEqual({ branch: "00003" });
    expect(mergeEinvoiceIds({ branch: "00003", other: "x" }, { branch: "" }, "TH")).toEqual({ other: "x" });
  });

  it("refuses a branch where the buyer's country has none, or one that is not a number", () => {
    const refused = expect.objectContaining({ response: { error: "invalid_tax_id", field: "branch" } });
    expect(() => mergeEinvoiceIds({}, { branch: "00003" }, "DE")).toThrow(refused);
    expect(() => mergeEinvoiceIds({}, { branch: "00003" })).toThrow(refused);
    expect(() => mergeEinvoiceIds({}, { branch: "123456" }, "TH")).toThrow(refused);
  });

  it("stores a German public buyer's Leitweg-ID normalised and checks its check digits", () => {
    expect(mergeEinvoiceIds({ other: "x" }, { leitweg: " 991-33333test-33 " })).toEqual({ other: "x", leitweg: "991-33333TEST-33" });
    expect(mergeEinvoiceIds({ leitweg: "991-33333TEST-33", tax: "x" }, { leitweg: "" })).toEqual({ tax: "x" });
    // Same ID, last check digit off by one.
    expect(() => mergeEinvoiceIds({}, { leitweg: "991-33333TEST-34" })).toThrow(expect.objectContaining({ response: { error: "invalid_tax_id", field: "leitweg" } }));
    // Sending only Italian keys leaves the Leitweg-ID alone.
    expect(mergeEinvoiceIds({ leitweg: "991-33333TEST-33" }, { sdi: "abc1234" })).toEqual({ leitweg: "991-33333TEST-33", sdi: "ABC1234" });
  });

  it("keeps a buyer's Peppol ID in its canonical form and checks its checksum", () => {
    expect(mergeEinvoiceIds({ sdi: "ABC1234" }, { peppol: " iso6523-actorid-upis::0208:0403199702 " })).toEqual({ sdi: "ABC1234", peppol: "0208:0403199702" });
    expect(mergeEinvoiceIds({ peppol: "0192:974760673" }, { peppol: "" })).toEqual({});
    // 0403.199.703 fails the Belgian mod 97 check.
    expect(() => mergeEinvoiceIds({}, { peppol: "0208:0403199703" })).toThrow(expect.objectContaining({ response: { error: "invalid_tax_id", field: "peppol" } }));
    expect(() => mergeEinvoiceIds({}, { peppol: "BE0403199702" })).toThrow(expect.objectContaining({ response: { error: "invalid_tax_id", field: "peppol" } }));
  });
});
