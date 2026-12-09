import { describe, expect, it, vi } from "vitest";
import { lookupBuyer, planBuyerLookup } from "./buyer-lookup";

describe("planBuyerLookup", () => {
  it("sends an EU VAT ID to VIES whatever the seller's country", () => {
    expect(planBuyerLookup({ vatId: "ATU 13585627" }, "DE")).toEqual({ kind: "registry", query: "ATU13585627", registry: "EU" });
    expect(planBuyerLookup({ vatId: "DE136695976", companyId: "HRB 12345" }, "GB")).toEqual({ kind: "registry", query: "DE136695976", registry: "EU" });
  });

  it("looks a British company number up in Companies House for a British seller", () => {
    expect(planBuyerLookup({ companyId: "00445790" }, "GB")).toEqual({ kind: "registry", query: "00445790", registry: "GB" });
  });

  it("looks a Swiss UID up in Zefix, without the MWST suffix", () => {
    expect(planBuyerLookup({ vatId: "CHE-123.456.788 MWST" }, "CH")).toEqual({ kind: "registry", query: "CHE-123.456.788", registry: "CH" });
  });

  it("asks GLEIF for a US company", () => {
    expect(planBuyerLookup({ companyId: "12-3456789" }, "US")).toEqual({ kind: "registry", query: "12-3456789", registry: "US" });
  });

  it("never sends a pack company's number to ARES", () => {
    // NL KvK numbers are 8 digits like an IČO; "auto" would ask ARES. They go to their own register.
    expect(planBuyerLookup({ companyId: "12345678" }, "NL")).toEqual({ kind: "registry", query: "12345678", registry: "NL" });
    expect(planBuyerLookup({ companyId: "12345678" }, "AU")).toEqual({ kind: "registry", query: "12345678", registry: "AU" });
    expect(planBuyerLookup({ companyId: "10137319" }, "EE")).toEqual({ kind: "registry", query: "10137319", registry: "EE" });
  });

  it("keeps CZ and SK buyers on ARES / RPO", () => {
    expect(planBuyerLookup({ companyId: "27604977" }, "CZ")).toEqual({ kind: "ares", ico: "27604977", country: "CZ" });
    expect(planBuyerLookup({ vatId: "CZ27604977" }, "DE")).toEqual({ kind: "ares", ico: "27604977", country: "CZ" });
    expect(planBuyerLookup({ companyId: "35763469", country: "sk" }, "DE")).toEqual({ kind: "ares", ico: "35763469", country: "SK" });
    // A Slovak IČ DPH is not the IČO.
    expect(planBuyerLookup({ vatId: "SK2020273893" }, "DE")).toEqual({ kind: "none" });
  });

  it("has nothing to look up without an ID", () => {
    expect(planBuyerLookup({}, "DE")).toEqual({ kind: "none" });
  });
});

describe("lookupBuyer", () => {
  function fakeDb(rows: unknown[]) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const chain: any = {};
    chain.from = vi.fn(() => chain);
    chain.where = vi.fn(() => chain);
    chain.limit = vi.fn(async () => rows);
    return { select: vi.fn(() => chain) };
  }
  const hit = (name: string) => ({ ico: "", dic: null, legalName: name, isVatPayer: null, addressStreet: null, addressCity: null, addressPostalCode: null, addressCountry: "GB", source: "GB" as const });

  it("prefers a saved contact and asks no register", async () => {
    const contacts = { lookupById: vi.fn(), registrySearch: vi.fn() };
    const own = { id: "c1", ico: "00445790", dic: null, legalName: "Tesco PLC", isVatPayer: null, addressStreet: null, addressCity: null, addressPostalCode: null, addressCountry: "GB" };
    const result = await lookupBuyer(fakeDb([own]) as never, contacts as never, { companyId: "00445790" }, "GB");
    expect(result).toMatchObject({ status: "matched", contact: own });
    expect(contacts.registrySearch).not.toHaveBeenCalled();
  });

  it("matches one register hit and leaves several to the person", async () => {
    const one = { lookupById: vi.fn(), registrySearch: vi.fn(async () => [hit("Tesco PLC")]) };
    expect(await lookupBuyer(fakeDb([]) as never, one as never, { companyId: "00445790" }, "GB")).toMatchObject({ status: "matched", contact: null, prefill: { legalName: "Tesco PLC" } });
    expect(one.registrySearch).toHaveBeenCalledWith("00445790", "GB", "fast");

    const two = { lookupById: vi.fn(), registrySearch: vi.fn(async () => [hit("A"), hit("B")]) };
    expect(await lookupBuyer(fakeDb([]) as never, two as never, { companyId: "0044" }, "GB")).toEqual({ status: "ambiguous" });

    const none = { lookupById: vi.fn(), registrySearch: vi.fn(async () => []) };
    expect(await lookupBuyer(fakeDb([]) as never, none as never, { vatId: "DE136695976" }, "DE")).toEqual({ status: "not_found" });
  });

  it("skips the registers when no capability fits", async () => {
    const contacts = { lookupById: vi.fn(), registrySearch: vi.fn() };
    expect(await lookupBuyer(fakeDb([]) as never, contacts as never, { companyId: "12345678" }, "BR")).toEqual({ status: "skipped" });
    expect(contacts.registrySearch).not.toHaveBeenCalled();
    expect(contacts.lookupById).not.toHaveBeenCalled();
  });

  it("reads an unknown CZ IČO as not found", async () => {
    const contacts = { lookupById: vi.fn(async () => Promise.reject(new Error("404"))), registrySearch: vi.fn() };
    expect(await lookupBuyer(fakeDb([]) as never, contacts as never, { companyId: "12345678" }, "CZ")).toEqual({ status: "not_found" });
    expect(contacts.lookupById).toHaveBeenCalledWith("12345678", "CZ");
  });
});
