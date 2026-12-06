import { describe, expect, it, vi } from "vitest";
import type { DbService } from "../db/db.service";
import { PublicProfilesService } from "./public-profiles.service";

const row = {
  company_name: "Acme",
  legal_name: "Acme GmbH",
  ico: null,
  dic: null,
  address_street: null,
  address_city: null,
  address_postal_code: null,
  address_country: "CZ",
  email: null,
  phone: null,
  website: null,
  registry_note: null,
  has_logo: false,
  profile: { slug: "acme" },
};

const service = (r: Record<string, unknown>) => new PublicProfilesService({ db: { execute: vi.fn(async () => [r]) } } as unknown as DbService);

describe("PublicProfilesService order currency", () => {
  it("prices in the home currency of the tax country, not of the address", async () => {
    expect((await service({ ...row, tax_country: "DE" }).findBySlug("acme")).orders.currency).toBe("EUR");
    expect((await service({ ...row, address_country: "DE", tax_country: "CZ" }).findBySlug("acme")).orders.currency).toBe("CZK");
  });

  it("falls back to the address before rls-policies.sql is re-applied", async () => {
    expect((await service({ ...row, address_country: "SK" }).findBySlug("acme")).orders.currency).toBe("EUR");
  });
});
