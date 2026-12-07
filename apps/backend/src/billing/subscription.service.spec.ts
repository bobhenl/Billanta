import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "../../drizzle/schema";
import { SubscriptionService } from "./subscription.service";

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

  const service = () => new SubscriptionService({ get: () => undefined } as never, {} as never, {} as never);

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
    const tenant = { id: "tenant-1", plan: "free", stripeCustomerId: null, subscriptionInterval: null };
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
    const service = new SubscriptionService({ get: () => "sk_test" } as never, stripe as never, {} as never);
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
    const service = new SubscriptionService({ get: () => undefined } as never, stripe as never, {} as never);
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
