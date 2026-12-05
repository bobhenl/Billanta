import { ForbiddenException } from "@nestjs/common";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  loadPlanSummary: vi.fn(),
  consumeUsage: vi.fn<(...args: unknown[]) => Promise<{ ok: boolean; count: number }>>(),
  readUsage: vi.fn(async (_db: unknown, _t: string, _metrics: string[], _period: string) => [] as { metric: string; count: number }[]),
  spendPack: vi.fn(async (..._args: unknown[]): Promise<string | null> => null),
  packBalances: vi.fn(async (): Promise<Record<string, number>> => ({})),
  activeAddons: vi.fn(async (): Promise<Record<string, number>> => ({})),
}));
vi.mock("./plan.guard", () => ({ loadPlanSummary: mocks.loadPlanSummary }));
vi.mock("./usage.repository", () => ({
  consumeUsage: mocks.consumeUsage,
  readUsage: mocks.readUsage,
  spendPack: mocks.spendPack,
  packBalances: mocks.packBalances,
  activeAddons: mocks.activeAddons,
  // The real fallthrough, over the mocked halves.
  consumeWithPacks: async (db: unknown, t: string, metric: string, period: string, limit: number | null, pack: string, amount = 1) => {
    const plan = await mocks.consumeUsage(db, t, metric, period, limit);
    if (plan.ok) return { spent: { from: "plan" }, count: plan.count };
    const packId = await mocks.spendPack(db, t, pack, amount);
    return { spent: packId ? { from: "pack", packId } : null, count: plan.count };
  },
}));

import { assertPlanFeature, countIssuedDocument, spendFeature, usageOverview } from "./plan-limits";

const db = {} as never;
const now = new Date("2026-03-10T12:00:00Z");
const plan = (p: string, enforced = true) => ({ plan: p, enforced });

async function refusal(promise: Promise<unknown>): Promise<Record<string, unknown>> {
  const err = await promise.then(() => null, (e: unknown) => e);
  expect(err).toBeInstanceOf(ForbiddenException);
  return (err as ForbiddenException).getResponse() as Record<string, unknown>;
}

beforeEach(() => {
  mocks.loadPlanSummary.mockReset();
  mocks.consumeUsage.mockReset();
  mocks.readUsage.mockReset().mockResolvedValue([]);
  mocks.spendPack.mockReset().mockResolvedValue(null);
  mocks.packBalances.mockReset().mockResolvedValue({});
  mocks.activeAddons.mockReset().mockResolvedValue({});
});

describe("countIssuedDocument", () => {
  it("holds Free to 10 a month and says which plan lifts it", async () => {
    mocks.loadPlanSummary.mockResolvedValue(plan("free"));
    mocks.consumeUsage.mockResolvedValue({ ok: false, count: 10 });
    const body = await refusal(countIssuedDocument(db, "t1", now));
    expect(mocks.consumeUsage).toHaveBeenCalledWith(db, "t1", "documents", "2026-03", 10);
    expect(body).toMatchObject({ error: "plan_required", feature: "documents", plan: "start", limit: 10, pack: "documents" });
  });

  it("issues from a bought pack once the month's 10 are gone", async () => {
    mocks.loadPlanSummary.mockResolvedValue(plan("free"));
    mocks.consumeUsage.mockResolvedValue({ ok: false, count: 10 });
    mocks.spendPack.mockResolvedValue("pack-1");
    await countIssuedDocument(db, "t1", now);
    expect(mocks.spendPack).toHaveBeenCalledWith(db, "t1", "documents", 1);
  });

  it("does not touch a pack while the month's allowance lasts", async () => {
    mocks.loadPlanSummary.mockResolvedValue(plan("free"));
    mocks.consumeUsage.mockResolvedValue({ ok: true, count: 4 });
    await countIssuedDocument(db, "t1", now);
    expect(mocks.spendPack).not.toHaveBeenCalled();
  });

  it("still counts a paid or older company, without a limit", async () => {
    mocks.loadPlanSummary.mockResolvedValue(plan("free", false));
    mocks.consumeUsage.mockResolvedValue({ ok: true, count: 40 });
    await countIssuedDocument(db, "t1", now);
    expect(mocks.consumeUsage).toHaveBeenCalledWith(db, "t1", "documents", "2026-03", null);
  });
});

describe("spendFeature", () => {
  it("uses nothing on the feature's own plan", async () => {
    mocks.loadPlanSummary.mockResolvedValue(plan("plus"));
    await expect(spendFeature(db, "t1", "vat_filings", now)).resolves.toBe("plan");
    expect(mocks.consumeUsage).not.toHaveBeenCalled();
  });

  it("spends the one lifetime VAT download below Plus", async () => {
    mocks.loadPlanSummary.mockResolvedValue(plan("start"));
    mocks.consumeUsage.mockResolvedValue({ ok: true, count: 1 });
    await expect(spendFeature(db, "t1", "vat_filings", now)).resolves.toBe("taste");
    expect(mocks.consumeUsage).toHaveBeenCalledWith(db, "t1", "taste_vat_filings", "all", 1);
  });

  it("refuses once the taste is used, saying what the plan gives", async () => {
    mocks.loadPlanSummary.mockResolvedValue(plan("free"));
    mocks.consumeUsage.mockResolvedValue({ ok: false, count: 1 });
    const body = await refusal(spendFeature(db, "t1", "accounting_export", now));
    expect(mocks.consumeUsage).toHaveBeenCalledWith(db, "t1", "taste_accounting_export", "2026-03", 1);
    expect(body).toMatchObject({ error: "plan_required", feature: "accounting_export", plan: "start", taste: { uses: 1, per: "month" }, pack: "accounting_export" });
  });

  it("spends a pack after the taste, and offers none where the plan doesn't sell it", async () => {
    mocks.loadPlanSummary.mockResolvedValue(plan("start"));
    mocks.consumeUsage.mockResolvedValue({ ok: false, count: 1 });
    mocks.spendPack.mockResolvedValueOnce("pack-1");
    await expect(spendFeature(db, "t1", "vat_filings", now)).resolves.toBe("pack");
    expect(mocks.spendPack).toHaveBeenCalledWith(db, "t1", "vat_filings");
    expect(await refusal(spendFeature(db, "t1", "vat_filings", now))).toMatchObject({ pack: "vat_filings" });
    mocks.loadPlanSummary.mockResolvedValue(plan("free"));
    expect((await refusal(spendFeature(db, "t1", "income_tax_export", now))).pack).toBeNull();
  });

  it("refuses a feature without a taste outright", async () => {
    mocks.loadPlanSummary.mockResolvedValue(plan("free"));
    const body = await refusal(spendFeature(db, "t1", "income_tax_export", now));
    expect(mocks.consumeUsage).not.toHaveBeenCalled();
    expect(body).toMatchObject({ feature: "income_tax_export", plan: "start" });
  });
});

describe("assertPlanFeature", () => {
  it("lets an older company through and stops an enforced Free one", async () => {
    mocks.loadPlanSummary.mockResolvedValue(plan("free", false));
    await expect(assertPlanFeature(db, "t1", "webhooks")).resolves.toBeUndefined();
    mocks.loadPlanSummary.mockResolvedValue(plan("free"));
    expect(await refusal(assertPlanFeature(db, "t1", "webhooks"))).toMatchObject({ feature: "webhooks", plan: "start" });
  });
});

describe("usageOverview", () => {
  it("reports this month's counters against the plan and the tastes left", async () => {
    mocks.loadPlanSummary.mockResolvedValue(plan("free"));
    mocks.readUsage.mockImplementation(async (_db: unknown, _t: string, metrics: string[], period: string) =>
      period === "all"
        ? [{ metric: "taste_vat_filings", count: 1 }]
        : [
            { metric: "documents", count: 7 },
            { metric: "ai_credits", count: 2 },
          ].filter((r) => metrics.includes(r.metric)),
    );
    const o = await usageOverview(db, "t1", now);
    expect(o.documents).toEqual({ used: 7, limit: 10, remaining: 3, packLeft: 0 });
    expect(o.aiCredits).toEqual({ used: 2, limit: 5, remaining: 3, packLeft: 0 });
    expect(o.features.accounting_export).toEqual({ access: "taste", plan: "start", tasteLeft: 1, packLeft: 0, pack: "accounting_export" });
    expect(o.features.vat_filings).toEqual({ access: "locked", plan: "plus", tasteLeft: 0, packLeft: 0, pack: "vat_filings" });
    expect(o.features.webhooks).toEqual({ access: "locked", plan: "start", tasteLeft: null, packLeft: 0, pack: null });
    expect(o.partnersLimit).toBe(1);
  });

  it("opens a used-up feature while a pack lasts and adds partner add-ons on a paid plan", async () => {
    mocks.loadPlanSummary.mockResolvedValue(plan("start"));
    mocks.readUsage.mockImplementation(async (_db: unknown, _t: string, _m: string[], period: string) =>
      period === "all" ? [{ metric: "taste_vat_filings", count: 1 }] : [],
    );
    mocks.packBalances.mockResolvedValue({ vat_filings: 2, ai_credits: 40 });
    mocks.activeAddons.mockResolvedValue({ extra_partner: 2, extra_user: 1 });
    const o = await usageOverview(db, "t1", now);
    expect(o.features.vat_filings).toMatchObject({ access: "pack", packLeft: 2 });
    expect(o.aiCredits.packLeft).toBe(40);
    expect(o.partnersLimit).toBe(4);
    // Extra users are a Plus/Firma add-on: kept, but not counted on Start.
    expect(o.addons.extra_user).toEqual({ quantity: 1, counts: false });
  });
});
