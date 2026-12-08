import { describe, expect, it, vi, afterEach } from "vitest";
import { NotFoundException } from "@nestjs/common";
import { AccountingService } from "./accounting.service";

const TENANT = "11111111-1111-1111-1111-111111111111";

/** A TenantDb stand-in whose select().from().where() calls answer from a queue, in call order. */
function fakeDb(answers: unknown[][]) {
  const queue = [...answers];
  return {
    select: () => ({ from: () => ({ where: async () => queue.shift() ?? [] }) }),
  } as never;
}

const czTenant = { id: TENANT, country: "CZ", homeCurrency: "CZK" };
const switchedOn = { tenantId: TENANT, enabledAt: new Date("2026-12-01T00:00:00Z"), lockedThrough: null };

describe("accounting preview gate", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("keeps a listed company that switched accounting on", async () => {
    vi.stubEnv("ACCOUNTING_PREVIEW", TENANT);
    const svc = new AccountingService();
    expect((await svc.status(fakeDb([[czTenant], [switchedOn]]), TENANT)).enabled).toBe(true);
    await expect(svc.requireEnabled(fakeDb([[switchedOn], [czTenant]]), TENANT)).resolves.toBe(switchedOn);
  });

  it("closes accounting again once the company is taken off ACCOUNTING_PREVIEW", async () => {
    vi.stubEnv("ACCOUNTING_PREVIEW", "");
    const svc = new AccountingService();
    expect((await svc.status(fakeDb([[czTenant], [switchedOn]]), TENANT)).enabled).toBe(false);
    await expect(svc.requireEnabled(fakeDb([[switchedOn], [czTenant]]), TENANT)).rejects.toBeInstanceOf(NotFoundException);
  });
});
