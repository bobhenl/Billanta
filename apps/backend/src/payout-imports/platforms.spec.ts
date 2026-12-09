import { describe, expect, it } from "vitest";
import { PAYOUT_PLATFORMS, payoutPlatformOffered } from "./platforms";

describe("payoutPlatformOffered", () => {
  it("offers every platform to a Czech or Slovak company", () => {
    for (const country of ["CZ", "SK"]) {
      for (const platform of PAYOUT_PLATFORMS) expect(payoutPlatformOffered(platform, country)).toBe(true);
    }
  });

  it("keeps Herohero and Forendors away from companies elsewhere", () => {
    for (const country of ["IE", "DE", "JP"]) {
      expect(payoutPlatformOffered("herohero", country)).toBe(false);
      expect(payoutPlatformOffered("forendors", country)).toBe(false);
      expect(payoutPlatformOffered("tebex", country)).toBe(true);
      expect(payoutPlatformOffered("paddle", country)).toBe(true);
    }
  });
});
