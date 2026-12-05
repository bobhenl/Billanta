import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { clientCredentials, parseScopes, pkceMatches, redirectWith, validCodeChallenge, validRedirectUri } from "./oauth.util";

const ALL = ["read", "write", "invoices:issue_orders"];

describe("parseScopes", () => {
  it("defaults to what the app may have, without issuing", () => {
    expect(parseScopes(undefined, ALL)).toEqual(["read", "write"]);
    expect(parseScopes("", ["read"])).toEqual(["read"]);
  });

  it("brings write and read along with issuing", () => {
    expect(parseScopes("invoices:issue_orders", ALL)).toEqual(["read", "write", "invoices:issue_orders"]);
    expect(parseScopes("write", ALL)).toEqual(["read", "write"]);
  });

  it("refuses unknown scopes and scopes the app may not ask for", () => {
    expect(parseScopes("read admin", ALL)).toBeNull();
    expect(parseScopes("invoices:issue_orders", ["read", "write"])).toBeNull();
    expect(parseScopes("write", ["read"])).toBeNull();
  });
});

describe("PKCE", () => {
  const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
  const challenge = createHash("sha256").update(verifier).digest("base64url");

  it("accepts S256 only", () => {
    expect(validCodeChallenge(challenge, "S256")).toBe(true);
    expect(validCodeChallenge(challenge, "plain")).toBe(false);
    expect(validCodeChallenge(undefined, "S256")).toBe(false);
    expect(validCodeChallenge("short", "S256")).toBe(false);
  });

  it("matches the verifier to its challenge", () => {
    expect(pkceMatches(verifier, challenge)).toBe(true);
    expect(pkceMatches(`${verifier}x`, challenge)).toBe(false);
    expect(pkceMatches(undefined, challenge)).toBe(false);
  });
});

describe("validRedirectUri", () => {
  it("allows https and loopback http only", () => {
    expect(validRedirectUri("https://shop.example.com/billanta/callback")).toBe(true);
    expect(validRedirectUri("http://localhost:3000/cb")).toBe(true);
    expect(validRedirectUri("http://127.0.0.1:8080/cb")).toBe(true);
    expect(validRedirectUri("http://shop.example.com/cb")).toBe(false);
    expect(validRedirectUri("https://shop.example.com/cb#x")).toBe(false);
    expect(validRedirectUri("https://user:pw@shop.example.com/cb")).toBe(false);
    expect(validRedirectUri("javascript:alert(1)")).toBe(false);
  });
});

describe("redirectWith", () => {
  it("keeps the registered query and adds the result", () => {
    expect(redirectWith("https://a.example/cb?x=1", { code: "bac_1", state: "s t", skipped: undefined })).toBe("https://a.example/cb?x=1&code=bac_1&state=s+t");
  });
});

describe("clientCredentials", () => {
  it("reads HTTP Basic, form-decoding both parts", () => {
    const header = `Basic ${Buffer.from("bcl_abc:bcs_x%2By").toString("base64")}`;
    expect(clientCredentials(header, {})).toEqual({ clientId: "bcl_abc", clientSecret: "bcs_x+y" });
  });

  it("falls back to the body", () => {
    expect(clientCredentials(undefined, { client_id: "bcl_abc" })).toEqual({ clientId: "bcl_abc", clientSecret: null });
  });
});
