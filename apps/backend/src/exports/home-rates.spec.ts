import type { RateList, RateSourceSpec } from "@faktur/cz-compliance";
import { beforeEach, describe, expect, it, vi } from "vitest";

// No network: fixed ČNB, ECB and official-list answers for any day.
const ecbDefault = async (currency: string) => (currency === "CZK" ? { rate: 25.2, day: "2026-03-13" } : null);
const fx = vi.hoisted(() => ({
  getCnbDay: vi.fn(async () => ({ date: "2026-03-13", rates: new Map([["EUR", { rate: 25.12, country: "EMU", name: "euro" }]]) })),
  getEcbFixing: vi.fn(async (_currency: string, _day?: Date) => null as { rate: number; day: string } | null),
  fetchRateList: vi.fn(async (_spec: RateSourceSpec, _day: string | null) => null as RateList | null),
}));
vi.mock("./cnb-rates", () => ({ getCnbDay: fx.getCnbDay }));
vi.mock("./ecb-rates", () => ({ getEcbFixing: fx.getEcbFixing }));
vi.mock("@faktur/cz-compliance", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@faktur/cz-compliance")>()),
  fetchRateList: fx.fetchRateList,
}));

import { clearOfficialRateCache, getHomeRate, getHomeRateDay } from "./home-rates";

const day = new Date("2026-03-14T10:00:00Z");
const row = (code: string, perUnit: number) => ({ code, perUnit, quoted: perUnit, units: 1 });

/** Answers `fetchRateList` with one list per source id; anything else is unavailable. */
function lists(bySource: Record<string, RateList>) {
  fx.fetchRateList.mockImplementation(async (spec: RateSourceSpec) => bySource[spec.id] ?? null);
}

beforeEach(() => {
  clearOfficialRateCache();
  fx.fetchRateList.mockReset();
  fx.fetchRateList.mockImplementation(async () => null);
  fx.getEcbFixing.mockReset();
  fx.getEcbFixing.mockImplementation(ecbDefault);
});

describe("getHomeRateDay", () => {
  it("a Czech company gets the ČNB rate and the list day", async () => {
    expect(await getHomeRateDay("CZK", "eur", day)).toEqual({ rate: 25.12, date: "2026-03-13", source: "cnb" });
    expect(fx.fetchRateList).not.toHaveBeenCalled();
  });
  it("a Slovak company gets EUR per unit, inverted from the ECB quote", async () => {
    expect(await getHomeRateDay("EUR", "CZK", day)).toEqual({ rate: 1 / 25.2, date: "2026-03-13", source: "ecb" });
    expect(fx.getEcbFixing).toHaveBeenCalledWith("CZK", day);
    expect(fx.fetchRateList).not.toHaveBeenCalled();
  });
  it("a British company gets the HMRC monthly rate", async () => {
    lists({ hmrc: { date: "2026-03-01", rows: [row("EUR", 0.85), row("USD", 0.79)] } });
    expect(await getHomeRateDay("GBP", "eur", day)).toEqual({ rate: 0.85, date: "2026-03-01", source: "hmrc" });
    expect(fx.fetchRateList.mock.calls[0]![0].id).toBe("hmrc");
    expect(fx.getEcbFixing).not.toHaveBeenCalled();
  });
  it("a Polish company gets the NBP rate from the day before the tax point", async () => {
    lists({ nbp: { date: "2026-03-13", rows: [row("EUR", 4.25)] } });
    expect(await getHomeRateDay("PLN", "EUR", day)).toEqual({ rate: 4.25, date: "2026-03-13", source: "nbp" });
    expect(fx.fetchRateList).toHaveBeenCalledTimes(1);
    expect(fx.fetchRateList.mock.calls[0]![0].id).toBe("nbp");
    expect(fx.fetchRateList.mock.calls[0]![1]).toBe("2026-03-13");
  });
  it("a Swiss company gets the ESTV list published before the tax point, not an ECB cross rate", async () => {
    lists({ estv: { date: "2026-03-13", rows: [row("EUR", 0.93)] } });
    expect(await getHomeRateDay("CHF", "EUR", day)).toEqual({ rate: 0.93, date: "2026-03-13", source: "estv" });
    expect(fx.fetchRateList.mock.calls[0]![0].id).toBe("estv");
    expect(fx.fetchRateList.mock.calls[0]![1]).toBe("2026-03-13");
    expect(fx.getEcbFixing).not.toHaveBeenCalled();
  });
  it("a Romanian company gets the BNR rate from the day before the tax point", async () => {
    lists({ bnr: { date: "2026-03-13", rows: [row("EUR", 4.97)] } });
    expect(await getHomeRateDay("RON", "EUR", day)).toEqual({ rate: 4.97, date: "2026-03-13", source: "bnr" });
    expect(fx.fetchRateList.mock.calls[0]![1]).toBe("2026-03-13");
  });
  it("a Swedish company gets the Riksbank rate of the tax point", async () => {
    lists({ riksbank: { date: "2026-03-13", rows: [row("EUR", 11.2)] } });
    expect(await getHomeRateDay("SEK", "EUR", day)).toEqual({ rate: 11.2, date: "2026-03-13", source: "riksbank" });
    expect(fx.fetchRateList.mock.calls[0]![0].id).toBe("riksbank");
    expect(fx.fetchRateList.mock.calls[0]![1]).toBe("2026-03-14");
  });
  it("an American company finds the US Treasury row by its published label", async () => {
    lists({ "us-treasury": { date: "2025-12-31", rows: [row("Euro Zone-Euro", 1.08)] } });
    expect(await getHomeRateDay("USD", "EUR", day)).toEqual({ rate: 1.08, date: "2025-12-31", source: "us-treasury" });
  });
  it("one fetch per source and day answers every currency", async () => {
    lists({ nbp: { date: "2026-03-13", rows: [row("EUR", 4.25), row("USD", 3.9)] } });
    await getHomeRateDay("PLN", "EUR", day);
    expect((await getHomeRateDay("PLN", "USD", day))?.rate).toBe(3.9);
    expect(fx.fetchRateList).toHaveBeenCalledTimes(1);
  });
  it("falls back to the ECB cross rate when the official list is unavailable", async () => {
    fx.getEcbFixing.mockImplementation(async (currency: string) =>
      currency === "PLN" ? { rate: 4.25, day: "2026-03-13" } : currency === "USD" ? { rate: 1.0625, day: "2026-03-12" } : null,
    );
    expect(await getHomeRateDay("PLN", "EUR", day)).toEqual({ rate: 4.25, date: "2026-03-13", source: "ecb_cross" });
    // 4.25 PLN per EUR / 1.0625 USD per EUR = 4 PLN per USD; the older of the two days.
    expect(await getHomeRateDay("PLN", "usd", day)).toEqual({ rate: 4, date: "2026-03-12", source: "ecb_cross" });
    expect(await getHomeRateDay("PLN", "XYZ", day)).toBeNull();
    expect(await getHomeRateDay("PLN", "PLN", day)).toBeNull();
  });
  it("falls back to the ECB cross rate when the list does not quote the currency", async () => {
    lists({ nbp: { date: "2026-03-13", rows: [row("USD", 3.9)] } });
    fx.getEcbFixing.mockImplementation(async (currency: string) => (currency === "PLN" ? { rate: 4.25, day: "2026-03-13" } : null));
    expect(await getHomeRateDay("PLN", "EUR", day)).toMatchObject({ source: "ecb_cross" });
  });
  it("never uses a latest-only list newer than the day asked for", async () => {
    lists({ nationalbanken: { date: "2026-03-20", rows: [row("EUR", 7.46)] } });
    fx.getEcbFixing.mockImplementation(async (currency: string) => (currency === "DKK" ? { rate: 7.45, day: "2026-03-13" } : null));
    expect(await getHomeRateDay("DKK", "EUR", day)).toEqual({ rate: 7.45, date: "2026-03-13", source: "ecb_cross" });
    expect(fx.fetchRateList.mock.calls[0]![1]).toBeNull();
  });
  it("a home currency without an official list converts through the euro", async () => {
    fx.getEcbFixing.mockImplementation(async (currency: string) => (currency === "NZD" ? { rate: 1.8, day: "2026-03-13" } : null));
    expect(await getHomeRateDay("NZD", "EUR", day)).toEqual({ rate: 1.8, date: "2026-03-13", source: "ecb_cross" });
    expect(fx.fetchRateList).not.toHaveBeenCalled();
  });
  it("is null at home and for a currency the source does not quote", async () => {
    expect(await getHomeRateDay("EUR", "EUR", day)).toBeNull();
    expect(await getHomeRateDay("EUR", "XYZ", day)).toBeNull();
    expect(await getHomeRateDay("CZK", "XYZ", day)).toBeNull();
  });
});

describe("getHomeRate", () => {
  it("is 1 at home", async () => {
    expect(await getHomeRate("EUR", "eur")).toBe(1);
    expect(await getHomeRate("CZK", "CZK")).toBe(1);
  });
});
