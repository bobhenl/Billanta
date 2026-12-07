import { describe, expect, it } from "vitest";
import { rateDay } from "./rate-day";

describe("rateDay", () => {
  it("keeps a real calendar day at local noon", () => {
    const d = rateDay("2026-02-28")!;
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([2026, 1, 28, 12]);
  });

  it("drops days the calendar does not have", () => {
    expect(rateDay("2026-13-45")).toBeNull();
    expect(rateDay("2026-02-30")).toBeNull();
  });

  it("drops missing or malformed input", () => {
    expect(rateDay(undefined)).toBeNull();
    expect(rateDay("7.12.2026")).toBeNull();
  });
});
