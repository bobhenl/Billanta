import { BadRequestException, ForbiddenException, HttpException } from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";
import { OAuthController } from "../oauth/oauth.controller";
import { TenantsService } from "../tenants/tenants.service";
import { assistantPrefsInputSchema, assistantPrefsOf, missingAcknowledgement } from "./assistant-abilities";

const CONTACT = "11111111-1111-4111-8111-111111111111";
const parse = (body: unknown) => assistantPrefsInputSchema.parse(body);

describe("assistant abilities: stored prefs", () => {
  it("reads anything odd as nothing allowed", () => {
    expect(assistantPrefsOf(null)).toEqual({ abilities: [], contactIds: null });
    expect(assistantPrefsOf({ abilities: ["issue", "send", "api_keys", "payments"] })).toEqual({ abilities: ["payments"], contactIds: null });
    expect(assistantPrefsOf({ abilities: "payments" })).toEqual({ abilities: [], contactIds: null });
    expect(assistantPrefsOf({ abilities: [], contactIds: ["x", CONTACT] })).toEqual({ abilities: [], contactIds: [CONTACT] });
  });

  it("accepts only the known abilities", () => {
    for (const ability of ["issue", "send", "mark_sent", "bank_accounts", "api_keys", "team", "billing"]) {
      expect(assistantPrefsInputSchema.safeParse({ abilities: [ability], acknowledged: true }).success).toBe(false);
    }
  });
});

describe("assistant abilities: confirmation", () => {
  it("needs the 'I understand' box for any ability", () => {
    expect(missingAcknowledgement(parse({ abilities: ["payments"] }))).toBe("assistant_ack_required");
    expect(missingAcknowledgement(parse({ abilities: ["payments"], acknowledged: true }))).toBeNull();
  });

  it("needs a second confirmation for webhooks", () => {
    expect(missingAcknowledgement(parse({ abilities: ["webhooks"], acknowledged: true }))).toBe("assistant_webhooks_ack_required");
    expect(missingAcknowledgement(parse({ abilities: ["webhooks"], acknowledged: true, webhooks_acknowledged: true }))).toBeNull();
  });

  it("needs nothing to switch everything off", () => {
    expect(missingAcknowledgement(parse({ abilities: [] }))).toBeNull();
  });
});

describe("TenantsService.setAssistantPrefs", () => {
  const run = async (actor: Record<string, unknown>, body: unknown, stored: unknown = {}) => {
    const set = vi.fn(() => ({ where: vi.fn(async () => undefined) }));
    const db = {
      select: () => ({ from: () => ({ where: () => ({ limit: async () => [{ prefs: stored }] }) }) }),
      update: vi.fn(() => ({ set })),
    };
    const audit = { record: vi.fn(async () => undefined) };
    const svc = new TenantsService(undefined, audit as never);
    const result = svc.setAssistantPrefs(db as never, "tenant-a", actor as never, parse(body));
    return { result, set, audit };
  };
  const owner = { role: "owner", twoFactor: true };

  it("lets an owner with two-factor sign-in switch abilities on, and logs it", async () => {
    const { result, set, audit } = await run(owner, { abilities: ["payments", "reminders"], acknowledged: true });
    expect(await result).toEqual({ abilities: ["reminders", "payments"], contactIds: null });
    expect(set).toHaveBeenCalledWith(expect.objectContaining({ assistantPrefs: { abilities: ["reminders", "payments"], contactIds: null } }));
    expect(audit.record).toHaveBeenCalledWith(expect.anything(), "tenant-a", expect.objectContaining({ action: "assistant_abilities_updated" }));
  });

  it.each([
    ["an accountant", { role: "accountant", twoFactor: true }],
    ["a viewer", { role: "viewer", twoFactor: true }],
    ["an API key or assistant", { role: "service", apiKey: true, twoFactor: true }],
    ["the AI service", { role: "service", twoFactor: true }],
  ])("refuses %s", async (_name, actor) => {
    const { result, set } = await run(actor, { abilities: [], acknowledged: true });
    await expect(result).rejects.toBeInstanceOf(ForbiddenException);
    expect(set).not.toHaveBeenCalled();
  });

  it("refuses a grant that skipped the confirmation", async () => {
    const { result, set } = await run(owner, { abilities: ["webhooks"], acknowledged: true });
    await expect(result).rejects.toBeInstanceOf(BadRequestException);
    expect(set).not.toHaveBeenCalled();
  });

  it("needs two-factor sign-in to give more, never to take back", async () => {
    const more = await run({ role: "admin" }, { abilities: ["payments"], acknowledged: true }, { abilities: [] });
    await expect(more.result).rejects.toThrow("two_factor_required");
    expect(more.set).not.toHaveBeenCalled();
    const wider = await run({ role: "admin" }, { abilities: ["payments"], acknowledged: true }, { abilities: ["payments"], contactIds: [CONTACT] });
    await expect(wider.result).rejects.toThrow("two_factor_required");
    const off = await run({ role: "admin" }, { abilities: [] }, { abilities: ["payments", "webhooks"] });
    expect(await off.result).toEqual({ abilities: [], contactIds: null });
    expect(off.set).toHaveBeenCalled();
  });
});

describe("dynamic registration endpoint", () => {
  it("is rate limited per address", async () => {
    const oauth = { registerDynamicClient: vi.fn(async () => ({ client_id: "bcl_x" })) };
    const controller = new OAuthController(oauth as never);
    const res = { set: vi.fn() };
    const body = { redirect_uris: ["https://claude.ai/api/mcp/auth_callback"] };
    const req = { headers: {} };
    let refused: unknown;
    for (let i = 0; i < 200 && !refused; i++) {
      await controller.register("203.0.113.9", req as never, body, res as never).catch((e) => (refused = e));
    }
    expect((refused as HttpException).getStatus()).toBe(429);
    expect(oauth.registerDynamicClient).toHaveBeenCalledTimes(120);
    // Another address is not affected.
    await expect(controller.register("198.51.100.7", req as never, body, res as never)).resolves.toEqual({ client_id: "bcl_x" });

  });

  it("refuses bad metadata before it counts or stores anything", async () => {
    const oauth = { registerDynamicClient: vi.fn() };
    const controller = new OAuthController(oauth as never);
    await expect(controller.register("192.0.2.1", { headers: {} } as never, { redirect_uris: ["javascript:alert(1)"] }, { set: vi.fn() } as never)).rejects.toMatchObject({
      response: { error: "invalid_redirect_uri" },
    });
    expect(oauth.registerDynamicClient).not.toHaveBeenCalled();
  });
});
