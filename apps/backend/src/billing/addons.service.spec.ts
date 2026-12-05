import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  syncCardAddons: vi.fn(async (..._args: unknown[]) => undefined),
  addonHoldings: vi.fn(async (..._args: unknown[]) => ({ packs: [], addons: [] })),
  packBalances: vi.fn(async (..._args: unknown[]) => ({})),
}));
vi.mock("./addons.repository", () => ({ syncCardAddons: mocks.syncCardAddons, addonHoldings: mocks.addonHoldings }));
vi.mock("./usage.repository", () => ({ packBalances: mocks.packBalances }));

import { AddonsService } from "./addons.service";

const db = {} as never;
const PLUS_ON_CARD = {
  id: "tenant-1",
  country: "CZ",
  ico: "27604977",
  dic: null,
  isDemo: false,
  subscriptionPlan: "plus",
  subscriptionStatus: "active",
  stripeSubscriptionId: "sub_1",
  stripeCustomerId: "cus_1",
  subscriptionCurrency: "EUR",
  subscriptionInterval: "year",
};

function planItem() {
  return { id: "si_plan", quantity: 1, metadata: {}, price: { currency: "eur", recurring: { interval: "year" }, product: "prod_plan" } };
}

function setup(tenant: Record<string, unknown> = PLUS_ON_CARD, items: unknown[] = [planItem()]) {
  const sub = { id: "sub_1", status: "active", items: { data: items } };
  const stripe = {
    subscriptionItems: { create: vi.fn(async () => ({})), update: vi.fn(async () => ({})), del: vi.fn(async () => ({})) },
    subscriptions: { retrieve: vi.fn(async () => sub) },
    products: { retrieve: vi.fn(async () => null as unknown), create: vi.fn(async (p: { id: string }) => ({ id: p.id })) },
    checkout: { sessions: { create: vi.fn(async () => ({ url: "https://checkout.example/s" })) } },
  };
  const subscriptions = {
    stripeConfigured: true,
    tenant: vi.fn(async () => tenant),
    liveSubscription: vi.fn(async () => ({ t: tenant, sub })),
    issueProforma: vi.fn(async () => "PF2026000050"),
    proformas: vi.fn(async () => [{ number: "PF2026000050" }]),
  };
  const service = new AddonsService(stripe as never, subscriptions as never);
  return { service, stripe, subscriptions };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("PLATFORM_BILLING_NAME", "Billanta s.r.o.");
  vi.stubEnv("PLATFORM_BILLING_ICO", "12345678");
  vi.stubEnv("PLATFORM_BILLING_IBAN", "CZ6508000000192000145399");
  vi.stubEnv("PLATFORM_BILLING_VAT_RATE", "21");
});
afterEach(() => vi.unstubAllEnvs());

describe("card add-ons", () => {
  it("adds an item priced in the subscription's currency and interval, on a product made once", async () => {
    const { service, stripe } = setup();
    stripe.products.retrieve.mockRejectedValueOnce(new Error("No such product"));
    await service.setCardAddon(db, "tenant-1", "extra_user", 2);
    expect(stripe.products.create).toHaveBeenCalledWith(expect.objectContaining({ id: "billanta_addon_extra_user" }));
    expect(stripe.subscriptionItems.create).toHaveBeenCalledWith({
      subscription: "sub_1",
      quantity: 2,
      metadata: { addon: "extra_user" },
      // 3 EUR a month, twelve of them on a yearly subscription.
      price_data: { currency: "eur", product: "billanta_addon_extra_user", unit_amount: 3600, recurring: { interval: "year" } },
      proration_behavior: "always_invoice",
    });
    expect(mocks.syncCardAddons).toHaveBeenCalled();
  });

  it("credits a decrease on the next invoice and removes the item at 0", async () => {
    const addonItem = { id: "si_u", quantity: 3, metadata: { addon: "extra_user" }, price: { currency: "eur", product: "billanta_addon_extra_user" } };
    const { service, stripe } = setup(PLUS_ON_CARD, [planItem(), addonItem]);
    await service.setCardAddon(db, "tenant-1", "extra_user", 1);
    expect(stripe.subscriptionItems.update).toHaveBeenCalledWith("si_u", { quantity: 1, proration_behavior: "create_prorations" });
    await service.setCardAddon(db, "tenant-1", "extra_user", 0);
    expect(stripe.subscriptionItems.del).toHaveBeenCalledWith("si_u", { proration_behavior: "create_prorations" });
  });

  it("refuses an add-on the plan doesn't take, but still lets it be removed", async () => {
    const start = { ...PLUS_ON_CARD, subscriptionPlan: "start" };
    const addonItem = { id: "si_u", quantity: 1, metadata: { addon: "extra_user" }, price: { currency: "eur", product: "p" } };
    const { service, stripe } = setup(start, [planItem(), addonItem]);
    await expect(service.setCardAddon(db, "tenant-1", "extra_user", 2)).rejects.toThrow("addon_not_on_plan");
    await service.setCardAddon(db, "tenant-1", "extra_user", 0);
    expect(stripe.subscriptionItems.del).toHaveBeenCalled();
  });
});

describe("packs", () => {
  it("sells by card through a payment Checkout the webhook can read", async () => {
    const { service, stripe } = setup();
    await service.packCheckout(db, "tenant-1", "owner@example.com", { pack: "ai_credits", quantity: 2, currency: "CZK", locale: "de" });
    const args = (stripe.checkout.sessions.create.mock.calls[0] as unknown as [Record<string, unknown>])[0];
    expect(args).toMatchObject({
      mode: "payment",
      metadata: { tenantId: "tenant-1", purpose: "pack", pack: "ai_credits", quantity: "2" },
      line_items: [{ quantity: 2, price_data: { currency: "czk", unit_amount: 9900 } }],
      customer: "cus_1",
      locale: "de",
    });
    expect(String(args.success_url)).toContain("/de/billing?pack=success");
  });

  it("only sells packs the plan uses, and only to a business", async () => {
    const free = { ...PLUS_ON_CARD, subscriptionPlan: null, subscriptionStatus: "canceled", stripeSubscriptionId: null };
    await expect(setup(free).service.packCheckout(db, "tenant-1", undefined, { pack: "api_requests", quantity: 1, currency: "CZK" })).rejects.toThrow(
      "pack_not_on_plan",
    );
    const person = { ...free, ico: null };
    await expect(setup(person).service.packCheckout(db, "tenant-1", undefined, { pack: "documents", quantity: 1, currency: "CZK" })).rejects.toThrow(
      "business_ico_required",
    );
  });

  it("issues a proforma with the transfer surcharge and the units to credit", async () => {
    const { service, subscriptions } = setup();
    await service.packTransfer(db, "tenant-1", "user-1", "api_requests", 3);
    const [, , , item] = subscriptions.issueProforma.mock.calls[0] as unknown as [unknown, unknown, unknown, Record<string, number | string>];
    expect(item).toMatchObject({ kind: "pack", item: "api_requests", months: 0, quantity: 3, units: 30000 });
    // Dearer than three card packs (3 x 49 Kč), VAT on top.
    expect(item.amountMinor).toBeGreaterThan(3 * 4900);
    expect(item.totalMinor).toBe(Number(item.amountMinor) + Math.round((Number(item.amountMinor) * 21) / 100));
  });
});
