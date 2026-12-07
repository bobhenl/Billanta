import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ForbiddenException, HttpException, NotFoundException, type ExecutionContext } from "@nestjs/common";
import { GUARDS_METADATA } from "@nestjs/common/constants";
import { afterEach, describe, expect, it, vi } from "vitest";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import type { DbService } from "../db/db.service";
import { HiddenPlatformAdminGuard } from "../partners/platform-admin.guard";
import type { TenantScopedRequest } from "../tenancy/tenant-context.middleware";
import { maskEmail, pageNumber, planStats, toCustomerDto, toOverviewDto, type CompanyRow, type PlanRow } from "./platform-insights";
import { PlatformInsightsController, type PlatformInsightsService } from "./platform-insights.controller";

const NOW = new Date("2026-12-07T12:00:00Z");

const ctx = (user: { id: string; email: string } | undefined) =>
  ({ switchToHttp: () => ({ getRequest: () => ({ user }) }) }) as unknown as ExecutionContext;

/** `select().from().where()` resolving to the queued results in call order. */
const fakeDb = (...results: unknown[][]) => {
  const select = vi.fn(() => ({ from: () => ({ where: () => Promise.resolve(results.shift() ?? []) }) }));
  return { db: { select } } as unknown as DbService;
};

describe("HiddenPlatformAdminGuard", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("answers 404, not 403, to a signed-in non-admin and to nobody", async () => {
    vi.stubEnv("PLATFORM_ADMIN_EMAILS", "staff@billanta.cz");
    const guard = new HiddenPlatformAdminGuard(fakeDb());
    await expect(guard.canActivate(ctx({ id: "u1", email: "owner@firma.cz" }))).rejects.toBeInstanceOf(NotFoundException);
    await expect(guard.canActivate(ctx(undefined))).rejects.toBeInstanceOf(NotFoundException);
  });

  it("answers 404 to a listed but unproven address, and lets a proven one in", async () => {
    vi.stubEnv("PLATFORM_ADMIN_EMAILS", "staff@billanta.cz");
    const user = { id: "u1", email: "staff@billanta.cz" };
    await expect(new HiddenPlatformAdminGuard(fakeDb([{ email: "staff@billanta.cz", verified: null }], [])).canActivate(ctx(user))).rejects.toBeInstanceOf(NotFoundException);
    await expect(new HiddenPlatformAdminGuard(fakeDb([{ email: "staff@billanta.cz", verified: new Date() }])).canActivate(ctx(user))).resolves.toBe(true);
  });

  it("refuses everyone with 404 when the env is unset", async () => {
    vi.stubEnv("PLATFORM_ADMIN_EMAILS", "");
    await expect(
      new HiddenPlatformAdminGuard(fakeDb([{ email: "staff@billanta.cz", verified: new Date() }])).canActivate(ctx({ id: "u1", email: "staff@billanta.cz" })),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe("PlatformInsightsController", () => {
  it("sits behind the JWT and the hidden staff guard", () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, PlatformInsightsController)).toEqual([JwtAuthGuard, HiddenPlatformAdminGuard]);
  });

  const service = () =>
    ({
      overview: vi.fn(async () => ({ users: 1 })),
      customers: vi.fn(async (page: number) => ({ page, pageSize: 50, customers: [] })),
    }) as unknown as PlatformInsightsService & { overview: ReturnType<typeof vi.fn>; customers: ReturnType<typeof vi.fn> };
  const req = (stepUpAt?: number) => ({ user: { id: "u1", email: "staff@billanta.cz", stepUpAt, stepUpMethod: stepUpAt ? "totp" : undefined } }) as unknown as TenantScopedRequest;

  it("needs a fresh step-up before reading anything", async () => {
    const s = service();
    const c = new PlatformInsightsController(s);
    expect(() => c.overview(req())).toThrow(ForbiddenException);
    expect(() => c.customers(req(Date.now() - 10 * 60 * 1000))).toThrow("step_up_required");
    expect(s.overview).not.toHaveBeenCalled();
    expect(s.customers).not.toHaveBeenCalled();
    await expect(c.overview(req(Date.now()))).resolves.toEqual({ users: 1 });
    await expect(c.customers(req(Date.now()), "3")).resolves.toMatchObject({ page: 3 });
  });

  it("rate-limits each person", () => {
    const c = new PlatformInsightsController(service());
    for (let i = 0; i < 60; i++) void c.overview(req(Date.now()));
    expect(() => c.overview(req(Date.now()))).toThrow(HttpException);
  });
});

describe("maskEmail", () => {
  it("keeps two letters and the domain", () => {
    expect(maskEmail("veronika.novak@gmail.com")).toBe("ve***@gmail.com");
    expect(maskEmail("ab@firma.cz")).toBe("a***@firma.cz");
    expect(maskEmail("x@firma.cz")).toBe("x***@firma.cz");
  });

  it("is idempotent on what the database already masked", () => {
    expect(maskEmail("ve***@gmail.com")).toBe("ve***@gmail.com");
  });

  it("gives null for anything that is not an address", () => {
    expect(maskEmail(null)).toBeNull();
    expect(maskEmail("")).toBeNull();
    expect(maskEmail("@gmail.com")).toBeNull();
    expect(maskEmail("nobody@")).toBeNull();
  });
});

const plan = (over: Partial<PlanRow> = {}): PlanRow => ({
  home_currency: "CZK",
  plan_enforced: true,
  trial_plan: null,
  trial_started_at: null,
  trial_ends_at: null,
  prepaid_plan: null,
  prepaid_until: null,
  subscription_plan: null,
  subscription_status: "trialing",
  subscription_currency: null,
  subscription_interval: null,
  ...over,
});

/** What a row could carry if a function grew columns later; none of it may reach the DTO. */
const LEAKY = {
  id: "7f1c0000-0000-4000-8000-000000000001",
  email: "veronika.novak@gmail.com",
  owner_email: "veronika.novak@gmail.com",
  bank_account_iban: "CZ6508000000192000145399",
  stripe_customer_id: "cus_123",
  ai_api_key_encrypted: "iv:tag:secret",
  total_amount: "12100.00",
  contact_name: "Klient s.r.o.",
};

const ALLOWED_CUSTOMER_KEYS = [
  "companyName",
  "country",
  "plan",
  "status",
  "createdAt",
  "trialEndsAt",
  "lastLoginAt",
  "lastActivityAt",
  "dormant",
  "userCount",
  "invoiceCount",
  "ownerEmail",
  "ownerEmailVerified",
  "ownerSignupSource",
  "ownerLastLoginAt",
  "ownerLastActivityAt",
].sort();

describe("toCustomerDto", () => {
  const row: CompanyRow = {
    ...plan({ subscription_plan: "plus", subscription_status: "active", subscription_currency: "eur", subscription_interval: "month" }),
    company_name: "Novák s.r.o.",
    country: "CZ",
    created_at: "2026-11-01T08:00:00Z",
    last_login_at: "2026-12-07T09:00:00Z",
    last_activity_at: new Date("2026-12-06T10:00:00Z"),
    user_count: "3",
    invoice_count: "41",
    // Even if the database ever handed over a full address, the DTO masks it.
    owner_email_masked: "veronika.novak@gmail.com",
    owner_email_verified: null,
    owner_signup_source: "google",
    owner_last_login_at: "2026-12-05T09:00:00Z",
    owner_last_activity_at: null,
  };

  it("returns exactly the listed fields, with the e-mail masked", () => {
    const dto = toCustomerDto({ ...row, ...LEAKY } as CompanyRow, NOW);
    expect(Object.keys(dto).sort()).toEqual(ALLOWED_CUSTOMER_KEYS);
    expect(dto).toEqual({
      companyName: "Novák s.r.o.",
      country: "CZ",
      plan: "plus",
      status: "paying",
      createdAt: "2026-11-01T08:00:00.000Z",
      trialEndsAt: null,
      lastLoginAt: "2026-12-07T09:00:00.000Z",
      lastActivityAt: "2026-12-06T10:00:00.000Z",
      dormant: false,
      userCount: 3,
      invoiceCount: 41,
      ownerEmail: "ve***@gmail.com",
      ownerEmailVerified: false,
      ownerSignupSource: "google",
      ownerLastLoginAt: "2026-12-05T09:00:00.000Z",
      ownerLastActivityAt: null,
    });
    const json = JSON.stringify(dto);
    for (const value of Object.values(LEAKY)) expect(json).not.toContain(value);
    expect(json).not.toMatch(/[a-z0-9]{3,}@/i);
  });

  it("tells trial, free and past-due companies apart", () => {
    const trial = toCustomerDto({ ...row, ...plan({ trial_plan: "plus", trial_started_at: "2026-12-05T00:00:00Z", trial_ends_at: "2026-12-12T00:00:00Z" }) }, NOW);
    expect([trial.plan, trial.status]).toEqual(["plus", "trial"]);
    const free = toCustomerDto({ ...row, ...plan({ trial_plan: "plus", trial_ends_at: "2026-11-01T00:00:00Z" }) }, NOW);
    expect([free.plan, free.status]).toEqual(["free", "free"]);
    const late = toCustomerDto({ ...row, ...plan({ subscription_plan: "start", subscription_status: "past_due" }) }, NOW);
    expect([late.plan, late.status]).toEqual(["start", "past_due"]);
  });

  it("marks a trial with nothing done for 7 days as dormant, and only a trial", () => {
    const trial = plan({ trial_plan: "plus", trial_started_at: "2026-11-20T00:00:00Z", trial_ends_at: "2026-12-20T00:00:00Z" });
    const idle = { ...row, ...trial, created_at: "2026-11-20T00:00:00Z", last_activity_at: "2026-11-30T11:00:00Z" };
    expect(toCustomerDto(idle, NOW).dormant).toBe(true);
    expect(toCustomerDto({ ...idle, last_activity_at: "2026-12-01T13:00:00Z" }, NOW).dormant).toBe(false);
    // Never did anything: counted from the signup.
    expect(toCustomerDto({ ...idle, last_activity_at: null }, NOW).dormant).toBe(true);
    expect(toCustomerDto({ ...idle, last_activity_at: null, created_at: "2026-12-04T00:00:00Z" }, NOW).dormant).toBe(false);
    // A paying company that went quiet is not a dormant trial.
    expect(toCustomerDto({ ...row, last_activity_at: "2026-10-01T00:00:00Z" }, NOW).dormant).toBe(false);
  });
});

describe("planStats", () => {
  it("groups paying companies by plan, currency and source and estimates MRR per currency", () => {
    const stats = planStats(
      [
        plan({ subscription_plan: "plus", subscription_status: "active", subscription_currency: "czk", subscription_interval: "month" }),
        plan({ subscription_plan: "plus", subscription_status: "active", subscription_currency: "CZK", subscription_interval: "year" }),
        plan({ subscription_plan: "start", subscription_status: "active", subscription_currency: "EUR", subscription_interval: "month", home_currency: "EUR" }),
        plan({ prepaid_plan: "business", prepaid_until: "2027-01-31", home_currency: "EUR" }),
        plan({ trial_plan: "plus", trial_ends_at: "2026-12-10T00:00:00Z" }),
        plan({ subscription_plan: "start", subscription_status: "canceled", subscription_currency: "CZK" }),
      ],
      NOW,
    );
    expect(stats.paying).toEqual([
      { plan: "plus", currency: "CZK", source: "card", companies: 2 },
      { plan: "business", currency: "EUR", source: "prepaid", companies: 1 },
      { plan: "start", currency: "EUR", source: "card", companies: 1 },
    ]);
    expect(stats.trials).toBe(1);
    expect(stats.pastDue).toBe(0);
    // 289 Kč monthly + 239 Kč a month on the yearly plan; 5.99 € + 23.99 € prepaid at the monthly card price.
    expect(stats.mrr).toEqual([
      { currency: "CZK", amountMinor: 28900 + 23900 },
      { currency: "EUR", amountMinor: 599 + 2399 },
    ]);
  });
});

describe("toOverviewDto", () => {
  it("copies only the known counters and lists", () => {
    const dto = toOverviewDto(
      {
        users: "5",
        companies: 4,
        demoCompanies: 2,
        signupsByWeek: [{ week: "2026-11-30", users: 2, companies: "1", email: LEAKY.email }],
        invoicesByMonth: [{ month: "2026-12", count: 7, total: "99999.00" }],
        countries: [{ country: "SK", companies: 1, iban: LEAKY.bank_account_iban }],
        topCustomers: [{ email: LEAKY.email }],
      },
      { paying: [], trials: 0, pastDue: 0, mrr: [] },
      NOW,
    );
    expect(Object.keys(dto).sort()).toEqual(
      ["generatedAt", "users", "companies", "demoCompanies", "paying", "trials", "pastDue", "mrr", "signupsByWeek", "invoicesByMonth", "countries"].sort(),
    );
    expect(dto.signupsByWeek).toEqual([{ week: "2026-11-30", users: 2, companies: 1 }]);
    expect(dto.invoicesByMonth).toEqual([{ month: "2026-12", count: 7 }]);
    expect(dto.countries).toEqual([{ country: "SK", companies: 1 }]);
    const json = JSON.stringify(dto);
    expect(json).not.toContain(LEAKY.email);
    expect(json).not.toContain(LEAKY.bank_account_iban);
    expect(json).not.toContain("99999");
  });
});

describe("pageNumber", () => {
  it("clamps junk to the first page", () => {
    expect(pageNumber(undefined)).toBe(1);
    expect(pageNumber("0")).toBe(1);
    expect(pageNumber("2.5")).toBe(1);
    expect(pageNumber("4")).toBe(4);
  });
});

describe("migration 0147", () => {
  const sqlText = readFileSync(join(__dirname, "../../drizzle/migrations/0147_platform_admin_insights.sql"), "utf8");

  it("masks the owner's e-mail inside the database and returns no secrets or money", () => {
    const companies = sqlText.slice(sqlText.indexOf("CREATE FUNCTION platform_admin_companies"));
    expect(companies).toContain("'***@'");
    // Outside the masking CASE the owner's address is only read inside the lateral join, never selected out.
    const masking = companies.match(/CASE\s+WHEN position\('@' IN o\.email\)[\s\S]*?END,/)?.[0] ?? "";
    expect(masking).toContain("'***@'");
    expect(companies.replace(masking, "")).not.toMatch(/\bo\.email\b(?!_)/);
    for (const column of ["bank_account", "iban", "stripe_customer_id", "api_key", "total", "amount", "public_token", "password", "totp"]) {
      expect(sqlText.toLowerCase()).not.toContain(column);
    }
  });

  it("defines every function SECURITY DEFINER with a fixed search_path", () => {
    const defs = sqlText.split("CREATE FUNCTION").slice(1);
    expect(defs).toHaveLength(3);
    for (const def of defs) {
      expect(def).toContain("SECURITY DEFINER");
      expect(def).toContain("SET search_path = public");
    }
  });
});
