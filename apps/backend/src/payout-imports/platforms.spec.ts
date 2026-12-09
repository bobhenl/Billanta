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

  it("follows the company's own choice of Czech and Slovak apps", () => {
    expect(payoutPlatformOffered("herohero", "IE", { czSkApps: true })).toBe(true);
    expect(payoutPlatformOffered("forendors", "CZ", { czSkApps: false })).toBe(false);
    // The switch only touches the Czech platforms.
    expect(payoutPlatformOffered("tebex", "CZ", { czSkApps: false })).toBe(true);
    expect(payoutPlatformOffered("herohero", "SK", { czSkApps: null })).toBe(true);
  });
});
