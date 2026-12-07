import { describe, expect, it } from "vitest";
import { createEInvoiceProvider, einvoicingEnabled } from "./einvoicing-config";

describe("einvoicing config", () => {
  it("is off by default", () => {
    expect(einvoicingEnabled({})).toBe(false);
    expect(einvoicingEnabled({ EINVOICING_ENABLED: "1" })).toBe(false);
    expect(einvoicingEnabled({ EINVOICING_ENABLED: "true" })).toBe(true);
  });

  it("uses the fake outside production only", () => {
    expect(createEInvoiceProvider({}).key).toBe("fake");
    expect(() => createEInvoiceProvider({ NODE_ENV: "production" })).toThrow("einvoicing_fake_provider_in_production");
    expect(() => createEInvoiceProvider({ EINVOICING_PROVIDER: "nope" })).toThrow("einvoicing_unknown_provider");
  });

  it("builds Recommand only with both credentials, in production too", () => {
    expect(() => createEInvoiceProvider({ EINVOICING_PROVIDER: "recommand", RECOMMAND_API_KEY: "k" })).toThrow("einvoicing_recommand_credentials_missing");
    const env = { EINVOICING_PROVIDER: "recommand", RECOMMAND_API_KEY: "k", RECOMMAND_API_SECRET: "s", NODE_ENV: "production" };
    expect(createEInvoiceProvider(env).key).toBe("recommand");
  });
});
