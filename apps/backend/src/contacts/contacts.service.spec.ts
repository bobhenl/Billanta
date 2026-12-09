import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DbService } from "../db/db.service";
import { ContactsService, countryRegisterKeys, hasSlowPart, registryForCountry, sellerSearchRegistry } from "./contacts.service";
import type { SkCompaniesService } from "./sk-companies/sk-companies.service";

const { getSubjectByIcoMock, getRpoSubjectByIcoMock, getRuzSubjectByIcoMock, searchRpoSubjectsMock, searchSubjectsTypeaheadMock, searchGleifMock, searchCountryRegisterMock } = vi.hoisted(() => ({
  searchGleifMock: vi.fn(),
  searchCountryRegisterMock: vi.fn(),
  getSubjectByIcoMock: vi.fn(),
  getRpoSubjectByIcoMock: vi.fn(),
  getRuzSubjectByIcoMock: vi.fn(),
  searchRpoSubjectsMock: vi.fn(),
  searchSubjectsTypeaheadMock: vi.fn(),
}));

// Every registry client is mocked, so no test reaches a real register; the pure helpers stay real.
vi.mock("@faktur/cz-compliance", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@faktur/cz-compliance")>()),
  getSubjectByIco: getSubjectByIcoMock,
  getRpoSubjectByIco: getRpoSubjectByIcoMock,
  getRuzSubjectByIco: getRuzSubjectByIcoMock,
  searchRpoSubjects: searchRpoSubjectsMock,
  searchSubjectsTypeahead: searchSubjectsTypeaheadMock,
  searchGleif: searchGleifMock,
  searchCountryRegister: searchCountryRegisterMock,
}));

const planLimits = vi.hoisted(() => ({ assertPlanFeature: vi.fn(async () => undefined) }));
vi.mock("../billing/plan-limits", () => planLimits);
vi.mock("../vault/sealed-contacts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../vault/sealed-contacts")>()),
  assertContactWrite: vi.fn(async () => undefined),
}));

const SUBJECT = {
  ico: "27604977",
  dic: "CZ27604977",
  obchodniJmeno: "Novák Consulting s.r.o.",
  sidlo: { nazevObce: "Praha", psc: 11800, kodStatu: "CZ" },
};

/** Minimal fake of `.select().from().where().limit()` returning a fixed result. */
function makeSelectChain<T>(result: T[]) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const chain: any = {};
  chain.from = vi.fn(() => chain);
  chain.where = vi.fn(() => chain);
  chain.limit = vi.fn(() => Promise.resolve(result));
  return chain;
}

function makeInsertChain() {
  const onConflictDoUpdate = vi.fn(() => Promise.resolve(undefined));
  const values = vi.fn(() => ({ onConflictDoUpdate }));
  return { insert: vi.fn(() => ({ values })), values, onConflictDoUpdate };
}

describe("ContactsService.aresLookup", () => {
  beforeEach(() => {
    getSubjectByIcoMock.mockReset();
  });

  it("calls ARES for real on a cache miss and stores the result", async () => {
    const select = vi.fn().mockReturnValueOnce(makeSelectChain([]));
    const { insert, values, onConflictDoUpdate } = makeInsertChain();
    getSubjectByIcoMock.mockResolvedValue(SUBJECT);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const dbService = { db: { select, insert } } as unknown as DbService;
    const service = new ContactsService(dbService);

    const result = await service.aresLookup("27604977");

    expect(getSubjectByIcoMock).toHaveBeenCalledWith("27604977");
    expect(insert).toHaveBeenCalled();
    expect(values).toHaveBeenCalledWith(
      expect.objectContaining({ ico: "27604977", responsePayload: SUBJECT }),
    );
    expect(onConflictDoUpdate).toHaveBeenCalled();
    expect(result.legalName).toBe("Novák Consulting s.r.o.");
  });

  it("serves from cache without calling ARES when the cached row is fresh", async () => {
    const cachedRow = { ico: "27604977", responsePayload: SUBJECT, fetchedAt: new Date() };
    const select = vi.fn().mockReturnValueOnce(makeSelectChain([cachedRow]));
    const { insert } = makeInsertChain();

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const dbService = { db: { select, insert } } as unknown as DbService;
    const service = new ContactsService(dbService);

    const result = await service.aresLookup("27604977");

    expect(getSubjectByIcoMock).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
    expect(result.ico).toBe("27604977");
  });

  it("re-fetches from ARES when the cached row is older than the 24h TTL", async () => {
    const staleRow = {
      ico: "27604977",
      responsePayload: SUBJECT,
      fetchedAt: new Date(Date.now() - 25 * 60 * 60 * 1000),
    };
    const select = vi.fn().mockReturnValueOnce(makeSelectChain([staleRow]));
    const { insert } = makeInsertChain();
    getSubjectByIcoMock.mockResolvedValue(SUBJECT);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const dbService = { db: { select, insert } } as unknown as DbService;
    const service = new ContactsService(dbService);

    await service.aresLookup("27604977");

    expect(getSubjectByIcoMock).toHaveBeenCalledWith("27604977");
    expect(insert).toHaveBeenCalled();
  });

  it("throws NotFoundException for an unknown IČO instead of caching a null", async () => {
    const select = vi.fn().mockReturnValueOnce(makeSelectChain([]));
    const { insert } = makeInsertChain();
    getSubjectByIcoMock.mockResolvedValue(null);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const dbService = { db: { select, insert } } as unknown as DbService;
    const service = new ContactsService(dbService);

    await expect(service.aresLookup("00000000")).rejects.toBeInstanceOf(NotFoundException);
    expect(insert).not.toHaveBeenCalled();
  });
});

const RPO_SUBJECT = { ico: "35763469", name: "Slovak Telekom, a.s.", street: "Bajkalská 28", city: "Bratislava", postalCode: "81762", terminatedAt: null };
const RPO_KOFOLA = { ico: "36319198", name: "KOFOLA a.s.", street: "Rajecká cesta", city: "Rajecká Lesná", postalCode: "01315", terminatedAt: null };

/** A service whose ares_cache is always empty, so every ARES answer comes from the mocked client. */
function serviceWithEmptyCache() {
  const { insert } = makeInsertChain();
  const select = vi.fn(() => makeSelectChain([]));
  return new ContactsService({ db: { select, insert } } as unknown as DbService);
}

describe("ContactsService transient registry lookup (Důvěrný režim)", () => {
  beforeEach(() => {
    for (const m of [getSubjectByIcoMock, getRpoSubjectByIcoMock]) m.mockReset();
    getRuzSubjectByIcoMock.mockReset().mockResolvedValue(null);
  });

  it("answers from ARES without writing ares_cache", async () => {
    const select = vi.fn().mockReturnValue(makeSelectChain([]));
    const { insert } = makeInsertChain();
    getSubjectByIcoMock.mockResolvedValue(SUBJECT);
    const service = new ContactsService({ db: { select, insert } } as unknown as DbService);

    const hit = await service.lookupById("27604977", "CZ", true);

    expect(hit.legalName).toBe("Novák Consulting s.r.o.");
    expect(insert).not.toHaveBeenCalled();
  });

  it("does not remember an RPO answer, and keeps the IČO out of a not-found error", async () => {
    getRpoSubjectByIcoMock.mockResolvedValue(RPO_SUBJECT);
    const service = serviceWithEmptyCache();
    await service.lookupById("35763469", "SK", true);
    await service.lookupById("35763469", "SK", true);
    expect(getRpoSubjectByIcoMock).toHaveBeenCalledTimes(2);

    getRpoSubjectByIcoMock.mockResolvedValue(null);
    getSubjectByIcoMock.mockResolvedValue(null);
    const error = await serviceWithEmptyCache()
      .lookupById("12345678", "CZ", true)
      .catch((e: Error) => e);
    expect(error).toBeInstanceOf(NotFoundException);
    expect((error as Error).message).toBe("registry_not_found");
  });
});

describe("ContactsService registry order", () => {
  beforeEach(() => {
    for (const m of [getSubjectByIcoMock, getRpoSubjectByIcoMock, searchRpoSubjectsMock, searchSubjectsTypeaheadMock]) m.mockReset();
    // These cases are about ARES vs RPO; RÚZ not knowing the IČO keeps the old live-RPO path.
    getRuzSubjectByIcoMock.mockReset().mockResolvedValue(null);
  });

  it("never asks RPO for an IČO that ARES knows", async () => {
    getSubjectByIcoMock.mockResolvedValue(SUBJECT);
    const service = serviceWithEmptyCache();

    const hits = await service.registrySearch("27604977", "auto", "fast");
    await service.lookupById("27604977", "CZ");

    expect(hits.map((h) => [h.legalName, h.addressCountry])).toEqual([["Novák Consulting s.r.o.", "CZ"]]);
    expect(getRpoSubjectByIcoMock).not.toHaveBeenCalled();
  });

  it("asks RPO only after ARES does not know the IČO", async () => {
    const order: string[] = [];
    getSubjectByIcoMock.mockImplementation(async () => (order.push("ARES"), null));
    getRpoSubjectByIcoMock.mockImplementation(async () => (order.push("RPO"), RPO_SUBJECT));

    const hits = await serviceWithEmptyCache().registrySearch("35763469", "auto");

    expect(order).toEqual(["ARES", "RPO"]);
    expect(hits.map((h) => h.addressCountry)).toEqual(["SK"]);
  });

  it("asks RPO first for a Slovak company and ARES only when RPO does not know it", async () => {
    getRpoSubjectByIcoMock.mockResolvedValue(RPO_SUBJECT);
    const service = serviceWithEmptyCache();
    expect((await service.lookupById("35763469", "SK")).legalName).toBe("Slovak Telekom, a.s.");
    expect((await service.registrySearch("35763469", "SK")).map((h) => h.addressCountry)).toEqual(["SK"]);
    expect(getSubjectByIcoMock).not.toHaveBeenCalled();

    const order: string[] = [];
    // An RPO outage is not cached, so a second RPO call would show up here.
    getRpoSubjectByIcoMock.mockImplementation(async () => {
      order.push("RPO");
      throw new Error("timeout");
    });
    getSubjectByIcoMock.mockImplementation(async () => (order.push("ARES"), null));
    await expect(serviceWithEmptyCache().lookupById("27604977", "SK")).rejects.toBeInstanceOf(NotFoundException);
    expect(order).toEqual(["RPO", "ARES"]);

    getRpoSubjectByIcoMock.mockResolvedValue(null);
    getSubjectByIcoMock.mockResolvedValue(SUBJECT);
    expect((await serviceWithEmptyCache().lookupById("27604977", "SK")).addressCountry).toBe("CZ");
  });

  it("remembers an RPO answer instead of asking again", async () => {
    getRpoSubjectByIcoMock.mockResolvedValue(RPO_SUBJECT);
    const service = serviceWithEmptyCache();
    await service.lookupById("35763469", "SK");
    await service.lookupById("35763469", "SK");
    expect(getRpoSubjectByIcoMock).toHaveBeenCalledTimes(1);
    expect(getRpoSubjectByIcoMock).toHaveBeenCalledWith("35763469", { timeoutMs: 12_000 });
  });

  it("splits a name search into ARES (fast) and RPO (slow) halves", async () => {
    searchSubjectsTypeaheadMock.mockResolvedValue([SUBJECT]);
    searchRpoSubjectsMock.mockResolvedValue([RPO_KOFOLA]);

    const fast = await serviceWithEmptyCache().registrySearch("kofola", "auto", "fast");
    expect(fast.map((h) => h.addressCountry)).toEqual(["CZ"]);
    expect(searchRpoSubjectsMock).not.toHaveBeenCalled();

    const slow = await serviceWithEmptyCache().registrySearch("kofola", "auto", "slow");
    expect(slow.map((h) => [h.legalName, h.addressCountry])).toEqual([["KOFOLA a.s.", "SK"]]);
    expect(searchSubjectsTypeaheadMock).toHaveBeenCalledTimes(1);
    expect(searchRpoSubjectsMock).toHaveBeenCalledWith("kofola", { limit: 3, timeoutMs: 12_000 });

    const all = await serviceWithEmptyCache().registrySearch("kofola", "auto");
    expect(all.map((h) => h.addressCountry)).toEqual(["CZ", "SK"]);
  });

  it("does not wait for RPO when only Czech companies were asked for", async () => {
    searchSubjectsTypeaheadMock.mockResolvedValue([SUBJECT]);
    const hits = await serviceWithEmptyCache().registrySearch("novák consulting", "CZ");
    expect(hits).toHaveLength(1);
    expect(searchRpoSubjectsMock).not.toHaveBeenCalled();
  });

  it("does not remember an RPO timeout as no hits", async () => {
    searchRpoSubjectsMock.mockRejectedValueOnce(new Error("timeout")).mockResolvedValueOnce([RPO_KOFOLA]);
    const service = serviceWithEmptyCache();
    expect(await service.registrySearch("kofola", "auto", "slow")).toEqual([]);
    expect(await service.registrySearch("kofola", "auto", "slow")).toHaveLength(1);
    expect(await service.registrySearch("kofola", "auto", "slow")).toHaveLength(1);
    expect(searchRpoSubjectsMock).toHaveBeenCalledTimes(2);
  });
});

const RUZ_TELEKOM = { ico: "35763469", dic: "2020273893", name: "Slovak Telekom, a.s.", street: "Bajkalská 28", city: "Bratislava", postalCode: "81762", legalForm: "121", terminatedAt: null, updatedAt: "2026-07-03" };

/** `findByIco`/`search` resolve `undefined` when the index is not usable, like the real service. */
function serviceWithIndex(index: { findByIco?: unknown; search?: unknown }) {
  const { insert } = makeInsertChain();
  const select = vi.fn(() => makeSelectChain([]));
  const fake = { findByIco: vi.fn(async () => undefined), search: vi.fn(async () => undefined), ...index } as unknown as SkCompaniesService;
  return new ContactsService({ db: { select, insert } } as unknown as DbService, undefined, fake);
}

describe("ContactsService Slovak index", () => {
  beforeEach(() => {
    for (const m of [getSubjectByIcoMock, getRpoSubjectByIcoMock, getRuzSubjectByIcoMock, searchRpoSubjectsMock, searchSubjectsTypeaheadMock]) m.mockReset();
  });

  it("answers an IČO from the index and takes only the DIČ from RÚZ", async () => {
    getRuzSubjectByIcoMock.mockResolvedValue({ ...RUZ_TELEKOM, name: "Old name a.s.", street: "Old street 1" });
    const hit = await serviceWithIndex({ findByIco: vi.fn(async () => RPO_SUBJECT) }).lookupById("35763469", "SK");
    expect([hit.legalName, hit.addressStreet, hit.dic, hit.addressCountry]).toEqual(["Slovak Telekom, a.s.", "Bajkalská 28", "2020273893", "SK"]);
    expect(getRpoSubjectByIcoMock).not.toHaveBeenCalled();
  });

  it("keeps the index hit when RÚZ is down", async () => {
    getRuzSubjectByIcoMock.mockRejectedValue(new Error("timeout"));
    const hit = await serviceWithIndex({ findByIco: vi.fn(async () => RPO_SUBJECT) }).lookupById("35763469", "SK");
    expect([hit.legalName, hit.dic]).toEqual(["Slovak Telekom, a.s.", null]);
  });

  it("trusts a usable index that does not know the IČO, without asking RÚZ or RPO", async () => {
    getSubjectByIcoMock.mockResolvedValue(null);
    getRuzSubjectByIcoMock.mockResolvedValue(RUZ_TELEKOM);
    const service = serviceWithIndex({ findByIco: vi.fn(async () => null) });
    await expect(service.lookupById("35763469", "SK")).rejects.toBeInstanceOf(NotFoundException);
    expect(getRuzSubjectByIcoMock).not.toHaveBeenCalled();
    expect(getRpoSubjectByIcoMock).not.toHaveBeenCalled();
  });

  it("asks RÚZ, then live RPO, when the index is not usable", async () => {
    getRuzSubjectByIcoMock.mockResolvedValue(RUZ_TELEKOM);
    const fromRuz = await serviceWithIndex({}).lookupById("35763469", "SK");
    expect([fromRuz.legalName, fromRuz.dic]).toEqual(["Slovak Telekom, a.s.", "2020273893"]);
    expect(getRuzSubjectByIcoMock).toHaveBeenCalledWith("35763469", { timeoutMs: 3000 });
    expect(getRpoSubjectByIcoMock).not.toHaveBeenCalled();

    getRuzSubjectByIcoMock.mockResolvedValue(null);
    getRpoSubjectByIcoMock.mockResolvedValue(RPO_KOFOLA);
    expect((await serviceWithIndex({}).lookupById("36319198", "SK")).legalName).toBe("KOFOLA a.s.");

    // An RÚZ outage is not "unknown": RPO still gets asked.
    getRuzSubjectByIcoMock.mockRejectedValue(new Error("403"));
    expect((await serviceWithIndex({}).lookupById("36319198", "SK")).legalName).toBe("KOFOLA a.s.");
    expect(getRpoSubjectByIcoMock).toHaveBeenCalledTimes(2);
  });

  it("does not offer a company that RPO lists as dissolved", async () => {
    getRuzSubjectByIcoMock.mockResolvedValue(null);
    getRpoSubjectByIcoMock.mockResolvedValue({ ...RPO_KOFOLA, terminatedAt: "2026-10-17" });
    getSubjectByIcoMock.mockResolvedValue(null);
    await expect(serviceWithIndex({}).lookupById("36319198", "SK")).rejects.toBeInstanceOf(NotFoundException);
  });

  it("searches names in the index and goes to live RPO only when it is not usable", async () => {
    searchSubjectsTypeaheadMock.mockResolvedValue([]);
    const search = vi.fn(async () => [RPO_KOFOLA]);
    const slow = await serviceWithIndex({ search }).registrySearch("kofola", "auto", "slow");
    expect(slow.map((h) => h.legalName)).toEqual(["KOFOLA a.s."]);
    expect(search).toHaveBeenCalledWith("kofola", 3);
    const sk = await serviceWithIndex({ search }).registrySearch("kofola", "SK");
    expect(sk).toHaveLength(1);
    expect(search).toHaveBeenLastCalledWith("kofola", 6);
    expect(searchRpoSubjectsMock).not.toHaveBeenCalled();

    searchRpoSubjectsMock.mockResolvedValue([RPO_SUBJECT]);
    const live = await serviceWithIndex({}).registrySearch("telekom", "auto", "slow");
    expect(live.map((h) => h.legalName)).toEqual(["Slovak Telekom, a.s."]);
    expect(searchRpoSubjectsMock).toHaveBeenCalledWith("telekom", { limit: 3, timeoutMs: 12_000 });
  });

  it("treats an empty index result as no hits, not as a reason to ask RPO", async () => {
    const hits = await serviceWithIndex({ search: vi.fn(async () => []) }).registrySearch("zzzz neexistuje", "SK");
    expect(hits).toEqual([]);
    expect(searchRpoSubjectsMock).not.toHaveBeenCalled();
  });
});

describe("hasSlowPart", () => {
  it("is only the Slovak name search next to ARES", () => {
    expect(hasSlowPart("kofola", "auto")).toBe(true);
    expect(hasSlowPart("kofola", "EU")).toBe(false);
    expect(hasSlowPart("CZ27604977", "auto")).toBe(true);
    expect(hasSlowPart("kofola", "CZ")).toBe(false);
    expect(hasSlowPart("kofola", "SK")).toBe(false);
    expect(hasSlowPart("ko", "auto")).toBe(false);
    expect(hasSlowPart("27604977", "auto")).toBe(false);
    expect(hasSlowPart("DE811569869", "auto")).toBe(false);
    expect(hasSlowPart("CZ27604977", "EU")).toBe(false);
  });
});

describe("ContactsService.create – the customer's country", () => {
  /** A tenant in `country`, no saved contact with the IČO, and the insert echoing its values. */
  function db(country: string) {
    const tenantWhere = vi.fn(async () => [{ country }]);
    const select = vi.fn((cols?: object) => (cols ? { from: () => ({ where: tenantWhere }) } : makeSelectChain([])));
    const values = vi.fn((v: object) => ({ returning: async () => [v] }));
    return { select, insert: vi.fn(() => ({ values })), values };
  }
  const create = (fake: ReturnType<typeof db>, dto: object) => new ContactsService({} as DbService).create(fake as never, "t1", { legalName: "Acme", ...dto } as never);

  it("puts a customer without a country into the company's own one", async () => {
    const fake = db("DE");
    await create(fake, { ico: "hrb  12345", dic: "136695976" });
    expect(fake.values).toHaveBeenCalledWith(expect.objectContaining({ addressCountry: "DE", ico: "HRB 12345", dic: "DE136695976" }));
  });

  it("checks the IDs against the customer's country, not the company's", async () => {
    const fake = db("DE");
    await create(fake, { addressCountry: "cz", ico: "27604977" });
    expect(fake.values).toHaveBeenCalledWith(expect.objectContaining({ addressCountry: "CZ", ico: "27604977" }));
    await expect(create(db("DE"), { addressCountry: "CZ", ico: "HRB 12345" })).rejects.toMatchObject({ response: { error: "invalid_tax_id", field: "ico" } });
    await expect(create(db("CZ"), { addressCountry: "DE", dic: "DE136695977" })).rejects.toMatchObject({ response: { error: "invalid_tax_id", field: "dic" } });
  });
});

describe("ContactsService.setPortal – plan", () => {
  const row = { id: "c1", tenantId: "t1", portalToken: "tok", portalKey: "k", portalSlug: null, legalName: "Novák" };
  function db(current: { portalToken: string | null }) {
    const select = vi.fn().mockReturnValueOnce(makeSelectChain([current])).mockReturnValue(makeSelectChain([{ invoiceFormPrefs: null }]));
    const returning = vi.fn(async () => [row]);
    const update = vi.fn(() => ({ set: () => ({ where: () => ({ returning }) }) }));
    return { select, update };
  }
  beforeEach(() => {
    planLimits.assertPlanFeature.mockReset().mockResolvedValue(undefined);
  });

  it("needs the client_portal plan to turn a portal on", async () => {
    const fake = db({ portalToken: null });
    await new ContactsService({} as DbService).setPortal(fake as never, "t1", "c1", true);
    expect(planLimits.assertPlanFeature).toHaveBeenCalledWith(fake, "t1", "client_portal");
  });

  it("changes nothing when the plan refuses", async () => {
    const refusal = new ForbiddenException({ error: "plan_required" });
    planLimits.assertPlanFeature.mockRejectedValue(refusal);
    const fake = db({ portalToken: null });
    await expect(new ContactsService({} as DbService).setPortal(fake as never, "t1", "c1", true)).rejects.toBe(refusal);
    expect(fake.update).not.toHaveBeenCalled();
  });

  it("still issues a new link for a portal that is on, and turns one off, on any plan", async () => {
    const service = new ContactsService({} as DbService);
    await service.setPortal(db({ portalToken: "old" }) as never, "t1", "c1", true);
    await service.setPortal(db({ portalToken: "old" }) as never, "t1", "c1", false);
    expect(planLimits.assertPlanFeature).not.toHaveBeenCalled();
  });
});

describe("registryForCountry", () => {
  it("keeps CZ and a blank country on ARES + RPO", () => {
    expect(registryForCountry("CZ")).toBe("auto");
    expect(registryForCountry("")).toBe("auto");
    expect(registryForCountry("SK")).toBe("SK");
  });

  it("sends a pack country to its own register, never to ARES", () => {
    expect(registryForCountry("JP")).toBe("JP");
    expect(registryForCountry("nz")).toBe("NZ");
    expect(registryForCountry("IE")).toBe("IE");
    expect(registryForCountry("EE")).toBe("EE");
    expect(registryForCountry("GB")).toBe("GB");
  });

  it("keeps the LEI index and VIES for countries without a pack", () => {
    expect(registryForCountry("BR")).toBe("WORLD");
  });
});
describe("customer name search outside CZ/SK", () => {
  const GLEIF_HIT = {
    registry: "GLEIF",
    regNumber: "123456",
    vatId: null,
    name: "Murphy Holdings Limited",
    street: "1 Main St",
    city: "Dublin",
    postalCode: "D01",
    country: "IE",
    isVatPayer: null,
  };

  beforeEach(() => {
    for (const m of [getSubjectByIcoMock, getRpoSubjectByIcoMock, searchRpoSubjectsMock, searchSubjectsTypeaheadMock, searchGleifMock, searchCountryRegisterMock]) m.mockReset();
    searchCountryRegisterMock.mockResolvedValue([GLEIF_HIT]);
    searchSubjectsTypeaheadMock.mockResolvedValue([SUBJECT]);
    searchRpoSubjectsMock.mockResolvedValue([]);
    searchGleifMock.mockResolvedValue([GLEIF_HIT]);
  });

  /** Tenant db whose contacts query finds nothing and whose tenant row is in `country`. */
  function tenantDb(country: string) {
    const select = vi.fn(() => {
      let table: unknown;
      const chain: Record<string, unknown> = {};
      for (const m of ["where", "orderBy", "limit"]) chain[m] = () => chain;
      chain.from = (t: unknown) => ((table = t), chain);
      chain.then = (res: (rows: unknown[]) => unknown, rej: (e: unknown) => unknown) =>
        Promise.resolve(table === schemaTenants ? [{ country }] : []).then(res, rej);
      return chain;
    });
    return { select } as never;
  }
  let schemaTenants: unknown;
  beforeEach(async () => {
    schemaTenants = (await import("../../drizzle/schema")).tenants;
  });

  it("picks the seller's own register when the caller names none", () => {
    expect(sellerSearchRegistry("CZ")).toBe("auto");
    expect(sellerSearchRegistry("SK")).toBe("auto");
    expect(sellerSearchRegistry("IE")).toBe("IE");
    expect(sellerSearchRegistry("DE")).toBe("DE");
    expect(sellerSearchRegistry("JP")).toBe("JP");
  });

  it("looks a name typed into EU up in the LEI index of that country, never in ARES or RPO", async () => {
    const hits = await serviceWithEmptyCache().registrySearch("Murphy Holdings", "EU", "all", "IE");

    expect(hits.map((h) => [h.legalName, h.addressCountry])).toEqual([["Murphy Holdings Limited", "IE"]]);
    expect(searchGleifMock).toHaveBeenCalledWith("Murphy Holdings", "IE");
    expect(searchSubjectsTypeaheadMock).not.toHaveBeenCalled();
    expect(searchRpoSubjectsMock).not.toHaveBeenCalled();
  });

  it("follows an Irish, German or Japanese company's country with no register named, a Czech one keeps ARES", async () => {
    const service = serviceWithEmptyCache();
    await service.search(tenantDb("IE"), "Murphy Holdings", "seller");
    expect(searchCountryRegisterMock).toHaveBeenLastCalledWith("IE", "Murphy Holdings", expect.any(Object));
    await service.search(tenantDb("DE"), "Siemens Energy", "seller");
    expect(searchGleifMock).toHaveBeenLastCalledWith("Siemens Energy", "DE");
    await service.search(tenantDb("JP"), "Toyota Motor", "seller");
    expect(searchCountryRegisterMock).toHaveBeenLastCalledWith("JP", "Toyota Motor", expect.any(Object));
    expect(searchSubjectsTypeaheadMock).not.toHaveBeenCalled();
    expect(searchRpoSubjectsMock).not.toHaveBeenCalled();

    const cz = await service.search(tenantDb("CZ"), "Novák Consulting", "seller");
    expect(cz.ares.map((a) => a.legalName)).toContain("Novák Consulting s.r.o.");
    expect(searchSubjectsTypeaheadMock).toHaveBeenCalledTimes(1);
  });
});

describe("country registers", () => {
  const ENV_KEYS = ["ABN_LOOKUP_GUID", "NZBN_API_KEY", "HOUJIN_BANGOU_APP_ID", "CORPORATIONS_CANADA_API_KEY", "CRO_API_EMAIL", "CRO_API_KEY", "KVK_API_KEY"];
  const saved: Record<string, string | undefined> = {};

  beforeEach(async () => {
    for (const k of ENV_KEYS) (saved[k] = process.env[k]), delete process.env[k];
    for (const m of [searchCountryRegisterMock, searchGleifMock, searchSubjectsTypeaheadMock, searchRpoSubjectsMock]) m.mockReset();
    const real = await vi.importActual<typeof import("@faktur/cz-compliance")>("@faktur/cz-compliance");
    searchCountryRegisterMock.mockImplementation(real.searchCountryRegister);
  });
  afterEach(() => {
    for (const k of ENV_KEYS) (saved[k] === undefined ? delete process.env[k] : (process.env[k] = saved[k]));
    vi.unstubAllGlobals();
  });

  /** Fetch stub that answers every register with nothing and records the URLs. */
  function stubFetch(body: (url: string) => unknown = () => ({ data: [] })) {
    const urls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => (urls.push(url), new Response(JSON.stringify(body(url))))));
    return urls;
  }

  it("sends an Irish name to the CRO with the configured credentials", async () => {
    process.env.CRO_API_EMAIL = "owner@example.ie";
    process.env.CRO_API_KEY = "cro-key";
    const urls = stubFetch(() => [{ company_num: 123456, company_name: "MURPHY HOLDINGS LIMITED", company_status_desc: "Normal" }]);
    const hits = await serviceWithEmptyCache().registrySearch("Murphy Holdings", "IE", "all");
    expect(urls[0]!.startsWith("https://services.cro.ie/cws/companies?")).toBe(true);
    expect(hits.map((h) => [h.legalName, h.addressCountry])).toEqual([["Murphy Holdings Limited", "IE"]]);
  });

  it("asks GLEIF of Japan when no corporate-number app ID is configured", async () => {
    const urls = stubFetch();
    await serviceWithEmptyCache().registrySearch("Toyota Motor", "JP", "all");
    expect(urls).toHaveLength(1);
    expect(new URL(urls[0]!).host).toBe("api.gleif.org");
    expect(new URL(urls[0]!).searchParams.get("filter[entity.legalAddress.country]")).toBe("JP");
  });

  it("asks VIES for a Greek EL VAT ID typed into the Greek register", async () => {
    const urls = stubFetch(() => ({ isValid: true, name: "ACME AE", address: "ODOS 1\n10431 ATHINA" }));
    const hits = await serviceWithEmptyCache().registrySearch("EL094014201", "GR", "all");
    expect(urls[0]).toContain("/ms/EL/vat/094014201");
    expect(hits[0]?.addressCountry).toBe("GR");
  });

  it("keeps a Czech company on ARES", async () => {
    stubFetch();
    searchSubjectsTypeaheadMock.mockResolvedValue([SUBJECT]);
    searchRpoSubjectsMock.mockResolvedValue([]);
    const hits = await serviceWithEmptyCache().registrySearch("Novák", registryForCountry("CZ"), "all");
    expect(hits.map((h) => h.legalName)).toContain("Novák Consulting s.r.o.");
    expect(searchCountryRegisterMock).not.toHaveBeenCalled();
  });

  it("reads empty keys as missing", () => {
    expect(countryRegisterKeys({ KVK_API_KEY: "", ABN_LOOKUP_GUID: "g" })).toEqual({
      abnGuid: "g",
      nzbnKey: undefined,
      houjinAppId: undefined,
      canadaKey: undefined,
      croEmail: undefined,
      croKey: undefined,
      kvkKey: undefined,
    });
  });
});
