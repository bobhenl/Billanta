import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "../../drizzle/schema";
import { SubscriptionService } from "./subscription.service";

// VIES is a network call; the country-tier checkouts below get a verified buyer instead. Everyone else goes through the real check.
vi.mock("./business-buyer", async (importOriginal) => {
  const real = await importOriginal<typeof import("./business-buyer")>();
  return {
    ...real,
    assertBusinessBuyer: (t: { country?: string | null }, ...rest: unknown[]) =>
      ["DE", "IT", "SK", "US", "JP", "TH"].includes(t.country ?? "")
        ? Promise.resolve({
            country: t.country,
            treatment: ["US", "JP", "TH"].includes(t.country ?? "") ? "outside_eu" : "eu_reverse_charge",
            proof: { kind: "vat_id", key: "dic", value: `${t.country}123456789`, label: "VAT ID", source: "vies" },
            vatId: `${t.country}123456789`,
            otherIds: [],
            vies: null,
          })
        : (real.assertBusinessBuyer as (...a: unknown[]) => unknown)(t, ...rest),
  };
});

/** Every chain resolves to `result`; values inserted into platform_proformas are recorded. */
function fakeDb(result: unknown[]) {
  const inserted: Record<string, unknown>[] = [];
  const chain = (onValues?: (v: Record<string, unknown>) => void): unknown =>
    new Proxy(() => undefined, {
      get: (_t, prop) => {
        if (prop === "then") return (ok: (v: unknown) => void) => ok(result);
        return (arg: Record<string, unknown>) => {
          if (prop === "values") onValues?.(arg);
          return chain(onValues);
        };
      },
      apply: () => chain(onValues),
    });
  const db = {
    select: () => chain(),
    execute: () => chain(),
    update: () => chain(),
    insert: (table: unknown) => chain((v) => void (table === schema.platformProformas && inserted.push(v))),
  };
  return { db, inserted };
}

/** A Czech company with a valid IČO: allowed to buy without asking VIES. */
const BUYER = { country: "CZ", ico: "27604977", dic: null };

describe("SubscriptionService bank transfer", () => {
  beforeEach(() => {
    vi.stubEnv("PLATFORM_BILLING_NAME", "Billanta s.r.o.");
    vi.stubEnv("PLATFORM_BILLING_ICO", "12345678");
    vi.stubEnv("PLATFORM_BILLING_IBAN", "CZ6508000000192000145399");
    vi.stubEnv("PLATFORM_BILLING_VAT_RATE", "21");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  const service = () => new SubscriptionService({ get: () => undefined } as never, {} as never, {} as never, {} as never);

  it("issues a month at the monthly transfer price (card price plus the surcharge)", async () => {
    const { db, inserted } = fakeDb([{ ...BUYER, pending: 0, seq: "42" }]);
    await service().requestProforma(db as never, "tenant-1", "user-1", "start", 1);
    expect(inserted).toEqual([expect.objectContaining({ plan: "start", months: 1, amountMinor: 16400, vatRate: 21, totalMinor: 19844 })]);
  });

  it("still issues a year at the yearly transfer rate", async () => {
    const { db, inserted } = fakeDb([{ ...BUYER, pending: 0, seq: "43" }]);
    await service().requestProforma(db as never, "tenant-1", "user-1", "plus", 12);
    expect(inserted).toEqual([expect.objectContaining({ plan: "plus", months: 12, amountMinor: 315600, totalMinor: 381876 })]);
  });

  it("shows the monthly and the yearly transfer amounts", async () => {
    const { db } = fakeDb([]);
    const tenant = { id: "tenant-1", country: "CZ", plan: "free", stripeCustomerId: null, subscriptionInterval: null };
    vi.spyOn(SubscriptionService.prototype as never, "tenant").mockResolvedValue(tenant as never);
    const s = await service().status(db as never, "tenant-1");
    expect(s.bankTransfer).toMatchObject({
      enabled: true,
      amounts: { plus: { amountMinor: 315600 } },
      monthlyAmounts: { start: { amountMinor: 16400, totalMinor: 19844 }, plus: { amountMinor: 31800 }, business: { amountMinor: 63700 } },
    });
  });

  it("refuses a fourth open proforma", async () => {
    const { db, inserted } = fakeDb([{ ...BUYER, pending: 3, seq: "44" }]);
    await expect(service().requestProforma(db as never, "tenant-1", "user-1", "plus", 1)).rejects.toMatchObject({ message: "too_many_pending_proformas" });
    expect(inserted).toEqual([]);
  });

  it("sells only to a business, but renews a period already bought without asking again", async () => {
    const { db, inserted } = fakeDb([{ country: "CZ", ico: null, dic: null, pending: 0, seq: "45" }]);
    await expect(service().requestProforma(db as never, "tenant-1", "user-1", "plus", 1)).rejects.toMatchObject({
      response: { error: "business_ico_required" },
    });
    expect(inserted).toEqual([]);
    await service().requestProforma(db as never, "tenant-1", undefined, "plus", 1, { renewal: true });
    expect(inserted).toEqual([expect.objectContaining({ kind: "plan", plan: "plus", item: null })]);
  });
});

describe("SubscriptionService card subscription", () => {
  afterEach(() => vi.restoreAllMocks());

  const tenant = { id: "tenant-1", stripeCustomerId: "cus_1", stripeSubscriptionId: "sub_1", subscriptionPlan: "plus" };
  function live(over: Record<string, unknown> = {}) {
    return {
      id: "sub_1",
      status: "active",
      customer: "cus_1",
      cancel_at: null,
      cancel_at_period_end: false,
      metadata: { plan: "plus", interval: "month" },
      items: { data: [{ id: "si_1", current_period_end: 1_800_000_000, price: { currency: "czk", product: "prod_1", recurring: { interval: "month" } } }] },
      ...over,
    };
  }
  function setup(sub: Record<string, unknown>) {
    vi.spyOn(SubscriptionService.prototype as never, "tenant").mockResolvedValue(tenant as never);
    const stripe = {
      subscriptions: {
        retrieve: vi.fn().mockResolvedValue(sub),
        list: vi.fn().mockResolvedValue({ data: [] }),
        update: vi.fn().mockImplementation(async (_id: string, params: Record<string, unknown>) => ({ ...sub, ...params })),
      },
    };
    const service = new SubscriptionService({ get: () => "sk_test" } as never, stripe as never, {} as never, {} as never);
    return { service, stripe, db: fakeDb([]).db };
  }

  it("cancels at the period end without touching the price", async () => {
    const { service, stripe, db } = setup(live());
    const out = await service.setCancelAtPeriodEnd(db as never, "tenant-1", true);
    expect(stripe.subscriptions.update).toHaveBeenCalledWith("sub_1", { cancel_at_period_end: true });
    expect(out.cancelAt).toBe(new Date(1_800_000_000_000).toISOString());
  });

  it("resumes a plain cancel_at by unsetting it", async () => {
    const { service, stripe, db } = setup(live({ cancel_at: 1_790_000_000 }));
    await service.setCancelAtPeriodEnd(db as never, "tenant-1", false);
    expect(stripe.subscriptions.update).toHaveBeenCalledWith("sub_1", { cancel_at: "" });
  });

  it("finds the running subscription by customer when the stored one has ended", async () => {
    const { service, stripe, db } = setup(live({ status: "canceled" }));
    stripe.subscriptions.list.mockResolvedValue({ data: [live({ id: "sub_2" })] });
    await service.setCancelAtPeriodEnd(db as never, "tenant-1", true);
    expect(stripe.subscriptions.update).toHaveBeenCalledWith("sub_2", { cancel_at_period_end: true });
  });

  it("refuses when the company has no running subscription", async () => {
    const { service, db } = setup(live({ status: "canceled" }));
    await expect(service.setCancelAtPeriodEnd(db as never, "tenant-1", true)).rejects.toMatchObject({ message: "no_subscription" });
  });

  it("switches to yearly at the yearly card price on the same product", async () => {
    const { service, stripe, db } = setup(live());
    await service.changeInterval(db as never, "tenant-1", "year");
    expect(stripe.subscriptions.update).toHaveBeenCalledWith(
      "sub_1",
      expect.objectContaining({
        items: [{ id: "si_1", price_data: { currency: "czk", product: "prod_1", unit_amount: 239 * 12 * 100, recurring: { interval: "year" } } }],
        proration_behavior: "always_invoice",
      }),
    );
  });

  it("moves the add-on items to the new interval with the plan", async () => {
    const addon = { id: "si_u", quantity: 2, metadata: { addon: "extra_user" }, price: { currency: "czk", product: "billanta_addon_extra_user", recurring: { interval: "month" } } };
    const sub = live();
    const { service, stripe, db } = setup({ ...sub, items: { data: [addon, ...sub.items.data] } });
    await service.changeInterval(db as never, "tenant-1", "year");
    const params = stripe.subscriptions.update.mock.calls[0][1] as { items: { id: string; price_data: { unit_amount: number } }[] };
    expect(params.items.map((i) => [i.id, i.price_data.unit_amount])).toEqual([
      ["si_1", 239 * 12 * 100],
      ["si_u", 79 * 12 * 100],
    ]);
  });

  // The flag only gates new checkouts: a subscription already sold in PLN
  // keeps working after the flag is turned off.
  it("switches a subscription in an extra currency at its proposed price, with or without the flag", async () => {
    const pln = live({ items: { data: [{ id: "si_1", current_period_end: 1_800_000_000, price: { currency: "pln", product: "prod_1", recurring: { interval: "month" } } }] } });
    const { service, stripe, db } = setup(pln);
    await service.changeInterval(db as never, "tenant-1", "year");
    const params = stripe.subscriptions.update.mock.calls[0][1] as { items: { price_data: { currency: string; unit_amount: number } }[] };
    expect(params.items[0]!.price_data).toMatchObject({ currency: "pln", unit_amount: 4199 * 12 });
  });

  it("does not switch a subscription in a currency Billanta never offered", async () => {
    const jpy = live({ items: { data: [{ id: "si_1", current_period_end: 1_800_000_000, price: { currency: "jpy", product: "prod_1", recurring: { interval: "month" } } }] } });
    await expect(setup(jpy).service.changeInterval({} as never, "tenant-1", "year")).rejects.toMatchObject({ message: "subscription_not_changeable" });
  });

  it("sells to a British company with its VAT number locked on the customer, and keeps the evidence", async () => {
    const gb = { id: "tenant-1", country: "GB", ico: null, dic: "GB980780684", taxIds: {}, stripeCustomerId: "cus_1", defaultLocale: "en" };
    vi.spyOn(SubscriptionService.prototype as never, "tenant").mockResolvedValue(gb as never);
    const stripe = {
      customers: {
        listTaxIds: vi.fn().mockResolvedValue({ data: [] }),
        deleteTaxId: vi.fn(),
        createTaxId: vi.fn().mockResolvedValue({}),
        update: vi.fn().mockResolvedValue({}),
      },
      checkout: { sessions: { create: vi.fn().mockResolvedValue({ id: "cs_1", url: "https://checkout.example/s" }) } },
    };
    const service = new SubscriptionService({ get: () => undefined } as never, stripe as never, {} as never, {} as never);
    Object.defineProperty(service, "stripeConfigured", { value: true });
    const inserted: Record<string, unknown>[] = [];
    const db = { insert: () => ({ values: async (v: Record<string, unknown>) => void inserted.push(v) }) };

    await service.checkout(db as never, "tenant-1", "a@b.co.uk", { plan: "plus", interval: "month", currency: "EUR", locale: "en" });

    expect(stripe.customers.createTaxId).toHaveBeenCalledWith("cus_1", { type: "gb_vat", value: "GB980780684" });
    const args = stripe.checkout.sessions.create.mock.calls[0][0] as Record<string, unknown>;
    expect(args).toMatchObject({ customer: "cus_1", customer_update: { address: "auto", name: "auto" } });
    expect(args.tax_id_collection).toBeUndefined();
    expect(inserted).toEqual([expect.objectContaining({ country: "GB", treatment: "outside_eu", purpose: "subscription", stripeSessionId: "cs_1" })]);
  });

  it("refuses a checkout in an extra currency while the flag is off", async () => {
    const { service, db } = setup(live());
    await expect(service.checkout(db as never, "tenant-1", "a@b.cz", { plan: "plus", interval: "month", currency: "PLN" })).rejects.toMatchObject({
      message: "currency_not_offered",
    });
  });

  it("refuses to switch to the interval it already has, or while a payment is overdue", async () => {
    await expect(setup(live()).service.changeInterval({} as never, "tenant-1", "month")).rejects.toMatchObject({ message: "same_interval" });
    await expect(setup(live({ status: "past_due" })).service.changeInterval({} as never, "tenant-1", "year")).rejects.toMatchObject({
      message: "subscription_past_due",
    });
  });
});

describe("SubscriptionService country price tiers", () => {
  // All three switches on: EU/EEA companies must still see the base list (Regulation 2018/302).
  beforeEach(() => {
    vi.stubEnv("PLAN_COUNTRY_TIERS", "1");
    vi.stubEnv("PLAN_EUR_HIGH_TIER", "1");
    vi.stubEnv("PLAN_EXTRA_CURRENCIES", "1");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  function company(country: string, over: Record<string, unknown> = {}) {
    const t = { id: "tenant-1", country, ico: null, dic: `${country}123456789`, taxIds: {}, stripeCustomerId: "cus_1", defaultLocale: "en", ...over };
    vi.spyOn(SubscriptionService.prototype as never, "tenant").mockResolvedValue(t as never);
    const stripe = {
      customers: {
        listTaxIds: vi.fn().mockResolvedValue({ data: [] }),
        deleteTaxId: vi.fn(),
        createTaxId: vi.fn().mockResolvedValue({}),
        update: vi.fn().mockResolvedValue({}),
      },
      checkout: { sessions: { create: vi.fn().mockResolvedValue({ id: "cs_1", url: "https://checkout.example/s" }) } },
      subscriptions: { retrieve: vi.fn(), list: vi.fn().mockResolvedValue({ data: [] }), update: vi.fn() },
    };
    const service = new SubscriptionService({ get: () => "sk_test" } as never, stripe as never, {} as never, {} as never);
    const db = { insert: () => ({ values: async () => undefined }) };
    return { service, stripe, db };
  }

  async function checkoutArgs(country: string, currency: string = "EUR") {
    const { service, stripe, db } = company(country);
    await service.checkout(db as never, "tenant-1", "a@b.example", { plan: "plus", interval: "month", currency: currency as "EUR", locale: "en" });
    return stripe.checkout.sessions.create.mock.calls[0][0] as {
      line_items: { price_data: { currency: string; unit_amount: number } }[];
      metadata: Record<string, string>;
      subscription_data: { metadata: Record<string, string> };
    };
  }

  it("charges each country its own tier in its own currency and marks the subscription with it", async () => {
    const us = await checkoutArgs("US", "USD");
    expect(us.line_items[0]!.price_data).toMatchObject({ currency: "usd", unit_amount: 2199 });
    expect(us.subscription_data.metadata).toMatchObject({ priceTier: "high", priceCountry: "US" });
    expect(us.metadata.priceTier).toBe("high");

    vi.restoreAllMocks();
    const jp = await checkoutArgs("JP", "EUR");
    expect(jp.line_items[0]!.price_data).toMatchObject({ currency: "eur", unit_amount: 1199 });
    expect(jp.subscription_data.metadata).toMatchObject({ priceTier: "base", priceCountry: "JP" });

    vi.restoreAllMocks();
    const th = await checkoutArgs("TH", "EUR");
    expect(th.line_items[0]!.price_data).toMatchObject({ currency: "eur", unit_amount: 699 });
    expect(th.subscription_data.metadata).toMatchObject({ priceTier: "low", priceCountry: "TH" });
  });

  it("keeps Germany, Slovakia and Italy on the base list in any currency", async () => {
    for (const [country, currency, amount] of [["DE", "EUR", 1199], ["SK", "EUR", 1199], ["IT", "CZK", 28900], ["DE", "USD", 1799]] as const) {
      vi.restoreAllMocks();
      const args = await checkoutArgs(country, currency);
      expect(args.line_items[0]!.price_data.unit_amount, `${country} ${currency}`).toBe(amount);
      expect(args.subscription_data.metadata.priceTier, country).toBe("base");
    }
  });

  it("gives a US company the base list and the free currency choice while PLAN_COUNTRY_TIERS is off", async () => {
    vi.stubEnv("PLAN_COUNTRY_TIERS", "");
    const args = await checkoutArgs("US", "EUR");
    expect(args.line_items[0]!.price_data).toMatchObject({ currency: "eur", unit_amount: 1199 });
    expect(args.metadata.priceTier).toBe("base");
  });

  it("does not let a locked company buy in another currency", async () => {
    for (const [country, currency] of [["US", "EUR"], ["US", "CZK"], ["TH", "USD"]] as const) {
      vi.restoreAllMocks();
      const { service, stripe, db } = company(country);
      await expect(service.checkout(db as never, "tenant-1", "a@b.example", { plan: "plus", interval: "month", currency: currency as "EUR" })).rejects.toMatchObject({
        message: "currency_not_offered",
      });
      expect(stripe.checkout.sessions.create, `${country} ${currency}`).not.toHaveBeenCalled();
    }
  });

  function sub(currency: string, metadata: Record<string, string>) {
    return {
      id: "sub_1",
      status: "active",
      customer: "cus_1",
      cancel_at: null,
      cancel_at_period_end: false,
      metadata,
      items: { data: [{ id: "si_1", current_period_end: 1_800_000_000, price: { currency, product: "prod_1", recurring: { interval: "month" } } }] },
    };
  }

  async function yearlyAmount(country: string, currency: string, metadata: Record<string, string>) {
    vi.restoreAllMocks();
    const c = company(country, { stripeSubscriptionId: "sub_1", subscriptionPlan: "plus" });
    c.stripe.subscriptions.retrieve.mockResolvedValue(sub(currency.toLowerCase(), metadata));
    c.stripe.subscriptions.update.mockImplementation(async (_id: string, p: Record<string, unknown>) => ({ ...sub(currency.toLowerCase(), {}), ...p }));
    await c.service.changeInterval(fakeDb([]).db as never, "tenant-1", "year");
    return (c.stripe.subscriptions.update.mock.calls[0][1] as { items: { price_data: { unit_amount: number } }[] }).items[0]!.price_data.unit_amount;
  }

  it("switches the interval on the list the subscription was sold at, not today's country", async () => {
    expect(await yearlyAmount("US", "USD", { plan: "plus", priceTier: "high" })).toBe(1799 * 12);
    expect(await yearlyAmount("TH", "EUR", { plan: "plus", priceTier: "low" })).toBe(599 * 12);
    // Sold before the tiers: base, even for a US company with the flag on.
    expect(await yearlyAmount("US", "USD", { plan: "plus" })).toBe(1499 * 12);
    // A German subscription sold under the old higher euro list keeps it.
    expect(await yearlyAmount("DE", "EUR", { plan: "plus", priceTier: "high" })).toBe(1149 * 12);
  });

  it("lists prices on the country's terms, and a running subscription at its own list", async () => {
    const us = company("US");
    const usStatus = await us.service.status(fakeDb([]).db as never, "tenant-1");
    expect(usStatus.prices.plus).toEqual({ USD: { monthly: 2199, yearly: 1799 } });
    expect(usStatus).toMatchObject({ priceTier: "high", defaultCurrency: "USD", currencyLocked: true });

    vi.restoreAllMocks();
    const de = company("DE");
    const deStatus = await de.service.status(fakeDb([]).db as never, "tenant-1");
    expect(deStatus.prices.plus.EUR).toEqual({ monthly: 1199, yearly: 999 });
    expect(deStatus.prices.plus.CZK).toEqual({ monthly: 28900, yearly: 23900 });
    expect(deStatus).toMatchObject({ priceTier: "base", defaultCurrency: "EUR", currencyLocked: false });

    const future = new Date(Date.now() + 30 * 86_400_000);
    const running = { plan: "plus", subscriptionStatus: "active", subscriptionPlan: "plus", subscriptionPeriodEnd: future, stripeSubscriptionId: "sub_1" };
    vi.restoreAllMocks();
    const oldUs = company("US", { ...running, subscriptionCurrency: "USD" });
    oldUs.stripe.subscriptions.retrieve.mockResolvedValue(sub("usd", { plan: "plus" }));
    expect((await oldUs.service.status(fakeDb([]).db as never, "tenant-1")).subscription?.planPrices).toEqual({ monthly: 1799, yearly: 1499 });

    vi.restoreAllMocks();
    const legacyDe = company("DE", { ...running, subscriptionCurrency: "EUR" });
    legacyDe.stripe.subscriptions.retrieve.mockResolvedValue(sub("eur", { plan: "plus", priceTier: "high" }));
    expect((await legacyDe.service.status(fakeDb([]).db as never, "tenant-1")).subscription?.planPrices).toEqual({ monthly: 1399, yearly: 1149 });

    // Slovakia never costs a Stripe read: EU, no old list.
    vi.restoreAllMocks();
    const sk = company("SK", { ...running, subscriptionCurrency: "EUR" });
    expect((await sk.service.status(fakeDb([]).db as never, "tenant-1")).subscription?.planPrices).toEqual({ monthly: 1199, yearly: 999 });
    expect(sk.stripe.subscriptions.retrieve).not.toHaveBeenCalled();
  });

  it("offers a koruna transfer to Czech and Slovak companies only, but renews a period already bought", async () => {
    vi.stubEnv("PLATFORM_BILLING_NAME", "Billanta s.r.o.");
    vi.stubEnv("PLATFORM_BILLING_ICO", "12345678");
    vi.stubEnv("PLATFORM_BILLING_IBAN", "CZ6508000000192000145399");
    vi.stubEnv("PLATFORM_BILLING_VAT_RATE", "21");

    const us = company("US");
    const usDb = fakeDb([{ pending: 0, seq: "46" }]);
    await expect(us.service.requestProforma(usDb.db as never, "tenant-1", "user-1", "plus", 1)).rejects.toMatchObject({
      message: "bank_transfer_not_offered",
    });
    expect(usDb.inserted).toEqual([]);
    expect((await us.service.status(fakeDb([]).db as never, "tenant-1")).bankTransfer).toEqual({ enabled: false });
    await us.service.requestProforma(usDb.db as never, "tenant-1", undefined, "plus", 1, { renewal: true });
    expect(usDb.inserted).toEqual([expect.objectContaining({ plan: "plus", currency: "CZK" })]);

    vi.restoreAllMocks();
    // An EU company could pay in koruna by card, but not by transfer.
    const de = company("DE");
    const deDb = fakeDb([{ pending: 0, seq: "47" }]);
    await expect(de.service.requestProforma(deDb.db as never, "tenant-1", "user-1", "plus", 1)).rejects.toMatchObject({
      message: "bank_transfer_not_offered",
    });
    expect(deDb.inserted).toEqual([]);
    expect((await de.service.status(fakeDb([]).db as never, "tenant-1")).bankTransfer).toEqual({ enabled: false });

    vi.restoreAllMocks();
    const sk = company("SK");
    const skDb = fakeDb([{ pending: 0, seq: "48" }]);
    await sk.service.requestProforma(skDb.db as never, "tenant-1", "user-1", "plus", 1);
    expect(skDb.inserted).toEqual([expect.objectContaining({ plan: "plus", currency: "CZK" })]);
    expect((await sk.service.status(fakeDb([]).db as never, "tenant-1")).bankTransfer).toMatchObject({ enabled: true });
  });
});
