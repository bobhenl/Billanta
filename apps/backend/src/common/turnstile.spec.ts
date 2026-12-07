import { ForbiddenException, type ExecutionContext } from "@nestjs/common";
import { afterEach, describe, expect, it, vi } from "vitest";
import { assertTurnstile, TurnstileGuard } from "./turnstile";

const ok = (action = "newsletter") =>
  vi.fn(async () => new Response(JSON.stringify({ success: true, action }), { status: 200 }));

function req(headers: Record<string, string> = {}, ip = "203.0.113.7") {
  return { headers, ip } as never;
}

async function reasonOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(ForbiddenException);
    const body = (error as ForbiddenException).getResponse() as { error: string; reason: string };
    expect(body.error).toBe("captcha_failed");
    return body.reason;
  }
  return "passed";
}

describe("assertTurnstile", () => {
  it("is skipped entirely when no secret is configured", async () => {
    const fetchImpl = ok();
    await expect(assertTurnstile(req(), "newsletter", {}, fetchImpl)).resolves.toBeUndefined();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("rejects a request without a token when the secret is set", async () => {
    const fetchImpl = ok();
    expect(await reasonOf(assertTurnstile(req(), "newsletter", { TURNSTILE_SECRET_KEY: "s" }, fetchImpl))).toBe("missing");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("rejects when siteverify says no, or cannot be reached", async () => {
    const no = vi.fn(async () => new Response(JSON.stringify({ success: false, "error-codes": ["invalid-input-response"] })));
    expect(await reasonOf(assertTurnstile(req({ "x-turnstile-token": "t" }), "newsletter", { TURNSTILE_SECRET_KEY: "s" }, no))).toBe("failed");
    const down = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    expect(await reasonOf(assertTurnstile(req({ "x-turnstile-token": "t" }), "newsletter", { TURNSTILE_SECRET_KEY: "s" }, down))).toBe("failed");
  });

  it("passes a valid token and sends the visitor's address, not the proxy's", async () => {
    const fetchImpl = ok();
    const fromFrontend = req({ "x-turnstile-token": "t", "x-guest-ip": "198.51.100.4" }, "172.18.0.5");
    await expect(assertTurnstile(fromFrontend, "newsletter", { TURNSTILE_SECRET_KEY: "s" }, fetchImpl)).resolves.toBeUndefined();
    const sent = new URLSearchParams(String((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(sent.get("remoteip")).toBe("198.51.100.4");
    expect(sent.get("response")).toBe("t");
  });

  it("refuses a token minted for a different form", async () => {
    expect(await reasonOf(assertTurnstile(req({ "x-turnstile-token": "t" }), "profile_order", { TURNSTILE_SECRET_KEY: "s" }, ok("newsletter")))).toBe("failed");
  });
});

describe("TurnstileGuard", () => {
  const original = process.env.TURNSTILE_SECRET_KEY;
  afterEach(() => {
    if (original === undefined) delete process.env.TURNSTILE_SECRET_KEY;
    else process.env.TURNSTILE_SECRET_KEY = original;
  });

  const context = (headers: Record<string, string>) =>
    ({ switchToHttp: () => ({ getRequest: () => req(headers) }) }) as unknown as ExecutionContext;

  it("reads the secret from the environment and blocks a tokenless request", async () => {
    process.env.TURNSTILE_SECRET_KEY = "s";
    expect(await reasonOf(new TurnstileGuard("newsletter").canActivate(context({})))).toBe("missing");
  });

  it("checks the token against its own action", async () => {
    process.env.TURNSTILE_SECRET_KEY = "s";
    vi.stubGlobal("fetch", ok("profile_order"));
    try {
      await expect(new TurnstileGuard("profile_order").canActivate(context({ "x-turnstile-token": "t" }))).resolves.toBe(true);
      expect(await reasonOf(new TurnstileGuard("newsletter").canActivate(context({ "x-turnstile-token": "t" })))).toBe("failed");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("lets everything through while the secret is unset", async () => {
    delete process.env.TURNSTILE_SECRET_KEY;
    await expect(new TurnstileGuard("newsletter").canActivate(context({}))).resolves.toBe(true);
  });
});
