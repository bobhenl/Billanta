import { describe, expect, it } from "vitest";
import { tenantPeppolProfile } from "./tenant-peppol";

describe("tenantPeppolProfile", () => {
  it("addresses a Slovak company by its DIČ", () => {
    expect(tenantPeppolProfile({ country: "SK", dic: "SK2020123456" })).toMatchObject({ scheme: "0245", participantId: "0245:2020123456", sendable: true });
    expect(tenantPeppolProfile({ country: "SK", dic: null })).toMatchObject({ participantId: null });
  });

  it("uses the pack scheme for Belgium and Norway", () => {
    expect(tenantPeppolProfile({ country: "BE", ico: "0202.239.951" })).toEqual({
      country: "BE",
      document: "bis_billing_3",
      scheme: "0208",
      participantId: "0208:0202239951",
      sendable: true,
    });
    expect(tenantPeppolProfile({ country: "NO", dic: "NO 923 609 016 MVA" })).toMatchObject({ participantId: "0192:923609016", sendable: true });
  });

  it("knows the UAE address but does not let it send yet", () => {
    expect(tenantPeppolProfile({ country: "AE", dic: "100123456700003" })).toMatchObject({ document: "pint_ae", participantId: "0235:1001234567", sendable: false });
  });

  it("has no profile for a country without a Peppol capability", () => {
    expect(tenantPeppolProfile({ country: "CZ", dic: "CZ27082440" })).toBeNull();
    expect(tenantPeppolProfile({ country: "US" })).toBeNull();
  });
});
