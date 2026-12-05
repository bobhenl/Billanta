import { describe, expect, it } from "vitest";
import { effectiveMaxAmount, orderCredential, orderIssueDecision, type OrderIssueInput } from "./order-issuing";

const ok: OrderIssueInput = {
  issueRequested: true,
  scopes: ["read", "write", "invoices:issue_orders"],
  enabledAt: new Date("2026-12-01T10:00:00Z"),
  issuerActive: true,
  issuedToday: 3,
  dailyLimit: 50,
  totalHome: 1200,
  maxAmount: 10_000,
};

describe("orderIssueDecision", () => {
  it("issues when every condition holds", () => {
    expect(orderIssueDecision(ok)).toEqual({ issue: true });
  });

  it("keeps a draft when the caller did not ask", () => {
    expect(orderIssueDecision({ ...ok, issueRequested: false })).toEqual({ issue: false, reason: "issue_not_requested" });
  });

  it("needs the explicit scope: write alone, or a legacy key with no scopes, is not enough", () => {
    expect(orderIssueDecision({ ...ok, scopes: ["read", "write"] })).toEqual({ issue: false, reason: "scope_missing" });
    expect(orderIssueDecision({ ...ok, scopes: [] })).toEqual({ issue: false, reason: "scope_missing" });
    expect(orderIssueDecision({ ...ok, scopes: ["invoices:write"] })).toEqual({ issue: false, reason: "scope_missing" });
  });

  it("needs the company's own switch even with the scope", () => {
    expect(orderIssueDecision({ ...ok, enabledAt: null })).toEqual({ issue: false, reason: "order_issuing_off" });
  });

  it("needs the owner or admin who switched it on to still be one", () => {
    expect(orderIssueDecision({ ...ok, issuerActive: false })).toEqual({ issue: false, reason: "issuer_missing" });
  });

  it("falls back to a draft at the daily limit", () => {
    expect(orderIssueDecision({ ...ok, issuedToday: 49 })).toEqual({ issue: true });
    expect(orderIssueDecision({ ...ok, issuedToday: 50 })).toEqual({ issue: false, reason: "daily_limit_reached" });
  });

  it("falls back to a draft over the amount cap, and when the rate is unknown", () => {
    expect(orderIssueDecision({ ...ok, totalHome: 10_000 })).toEqual({ issue: true });
    expect(orderIssueDecision({ ...ok, totalHome: 10_000.01 })).toEqual({ issue: false, reason: "amount_over_limit" });
    expect(orderIssueDecision({ ...ok, totalHome: null })).toEqual({ issue: false, reason: "rate_unavailable" });
  });
});

describe("effectiveMaxAmount", () => {
  it("uses the home-currency default when the company set none", () => {
    expect(effectiveMaxAmount(null, "CZK")).toBe(10_000);
    expect(effectiveMaxAmount(null, "EUR")).toBe(400);
    expect(effectiveMaxAmount("2500.00", "CZK")).toBe(2500);
  });
});

describe("orderCredential", () => {
  it("keys orders by the app for OAuth tokens and by the key otherwise", () => {
    expect(orderCredential({ id: "grant-1", oauthClientId: "client-1" })).toBe("oauth:client-1");
    expect(orderCredential({ id: "key-1" })).toBe("key:key-1");
  });
});
