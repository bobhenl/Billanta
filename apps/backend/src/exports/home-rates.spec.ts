import { describe, expect, it, vi } from "vitest";

// No network: fixed ČNB and ECB answers for any day.
const fx = vi.hoisted(() => ({
  getCnbDay: vi.fn(async () => ({ date: "2026-03-13", rates: new Map([["EUR", { rate: 25.12, country: "EMU", name: "euro" }]]) })),
  getEcbFixing: vi.fn(async (currency: string) => (currency === "CZK" ? { rate: 25.2, day: "2026-03-13" } : null)),
}));
vi.mock("./cnb-rates", () => ({ getCnbDay: fx.getCnbDay }));
vi.mock("./ecb-rates", () => ({ getEcbFixing: fx.getEcbFixing }));

import { getHomeRate, getHomeRateDay } from "./home-rates";

const day = new Date("2026-03-14T10:00:00Z");

describe("getHomeRateDay", () => {
  it("a Czech company gets the ČNB rate and the list day", async () => {
    expect(await getHomeRateDay("CZK", "eur", day)).toEqual({ rate: 25.12, date: "2026-03-13", source: "cnb" });
  });
  it("a Slovak company gets EUR per unit, inverted from the ECB quote", async () => {
    expect(await getHomeRateDay("EUR", "CZK", day)).toEqual({ rate: 1 / 25.2, date: "2026-03-13", source: "ecb" });
    expect(fx.getEcbFixing).toHaveBeenCalledWith("CZK", day);
  });
  it("a Polish company gets PLN per unit through the euro", async () => {
    fx.getEcbFixing.mockImplementation(async (currency: string) =>
      currency === "PLN" ? { rate: 4.25, day: "2026-03-13" } : currency === "USD" ? { rate: 1.0625, day: "2026-03-12" } : null,
    );
    try {
      expect(await getHomeRateDay("PLN", "EUR", day)).toEqual({ rate: 4.25, date: "2026-03-13", source: "ecb" });
      // 4.25 PLN per EUR / 1.0625 USD per EUR = 4 PLN per USD; the older of the two days.
      expect(await getHomeRateDay("PLN", "usd", day)).toEqual({ rate: 4, date: "2026-03-12", source: "ecb" });
      expect(await getHomeRateDay("PLN", "XYZ", day)).toBeNull();
      expect(await getHomeRateDay("PLN", "PLN", day)).toBeNull();
    } finally {
      fx.getEcbFixing.mockImplementation(async (currency: string) => (currency === "CZK" ? { rate: 25.2, day: "2026-03-13" } : null));
    }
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
