import { afterEach, describe, expect, it } from "vitest";
import { defaultNewsletterTopics, meNewsletterSchema, newsletterDefaultCountry } from "./newsletter.schemas";

const before = process.env.EXTRA_COUNTRIES;
afterEach(() => {
  if (before === undefined) delete process.env.EXTRA_COUNTRIES;
  else process.env.EXTRA_COUNTRIES = before;
});

describe("newsletter country", () => {
  it("takes an open pack country, not a closed one", () => {
    process.env.EXTRA_COUNTRIES = "DE";
    expect(meNewsletterSchema.safeParse({ subscribed: true, locale: "en", country: "de" }).data?.country).toBe("DE");
    expect(meNewsletterSchema.safeParse({ subscribed: true, locale: "en", country: "FR" }).success).toBe(false);
    expect(meNewsletterSchema.safeParse({ subscribed: true, locale: "cs", country: "SK" }).success).toBe(true);
  });

  it("defaults to the company's country when the newsletter takes it", () => {
    process.env.EXTRA_COUNTRIES = "DE";
    expect(newsletterDefaultCountry("DE")).toBe("DE");
    expect(newsletterDefaultCountry("SK")).toBe("SK");
    expect(newsletterDefaultCountry("FR")).toBe("CZ");
    expect(newsletterDefaultCountry(null)).toBe("CZ");
  });
});

describe("defaultNewsletterTopics", () => {
  it("keeps the CZ / SK topics and gives a pack country its own mandate", () => {
    expect(defaultNewsletterTopics("CZ")).toEqual(["tax_rates", "limits", "deadlines", "sk_einvoicing"]);
    expect(defaultNewsletterTopics("SK")).toEqual(["tax_rates", "limits", "deadlines", "sk_einvoicing"]);
    expect(defaultNewsletterTopics("DE")).toEqual(["tax_rates", "limits", "deadlines", "einvoicing"]);
  });
});
