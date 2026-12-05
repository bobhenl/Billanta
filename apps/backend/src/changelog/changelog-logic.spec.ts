import { describe, expect, it } from "vitest";
import { discordMessage, discordWebhookUrl, excerpt, fallbackChain, pickPerSeries } from "./changelog-logic";

describe("fallbackChain", () => {
  it("tries the visitor's locale, then cs/sk/en content, then English", () => {
    expect(fallbackChain("cs")).toEqual(["cs", "en"]);
    expect(fallbackChain("sk")).toEqual(["sk", "en"]);
    expect(fallbackChain("en")).toEqual(["en"]);
    expect(fallbackChain("de")).toEqual(["de", "en"]);
  });
});

describe("pickPerSeries", () => {
  const rows = [
    { seriesKey: "b", locale: "en", id: 1 },
    { seriesKey: "a", locale: "en", id: 2 },
    { seriesKey: "b", locale: "de", id: 3 },
    { seriesKey: "c", locale: "cs", id: 4 },
  ];

  it("takes the best locale per series and keeps the first-seen order", () => {
    expect(pickPerSeries(rows, ["de", "en"]).map((r) => r.id)).toEqual([3, 2]);
  });

  it("drops series with no row in the chain", () => {
    expect(pickPerSeries(rows, ["en"]).map((r) => r.id)).toEqual([1, 2]);
  });
});

describe("discordWebhookUrl", () => {
  const ok = "https://discord.com/api/webhooks/123456/abc_DEF-ghi";

  it("accepts Discord webhook URLs", () => {
    expect(discordWebhookUrl(ok)?.hostname).toBe("discord.com");
    expect(discordWebhookUrl("https://canary.discord.com/api/webhooks/1/x")).not.toBeNull();
    expect(discordWebhookUrl("https://discordapp.com/api/webhooks/1/x")).not.toBeNull();
  });

  it("refuses anything the backend should not fetch", () => {
    for (const raw of [
      undefined,
      "",
      "http://discord.com/api/webhooks/1/x",
      "https://discord.com.evil.example/api/webhooks/1/x",
      "https://evil.example/api/webhooks/1/x",
      "https://169.254.169.254/latest/meta-data",
      "https://localhost/api/webhooks/1/x",
      "https://discord.com:8443/api/webhooks/1/x",
      "https://user:pass@discord.com/api/webhooks/1/x",
      "https://discord.com/api/users/@me",
      "not a url",
    ]) {
      expect(discordWebhookUrl(raw), String(raw)).toBeNull();
    }
  });
});

describe("discordMessage", () => {
  it("labels the kind in the entry's language and defuses mentions", () => {
    const { content } = discordMessage({ title: "Oprava @everyone", body: "Viz [návod](/cs/blog/x).", kind: "fixed", locale: "cs" }, "https://billanta.example/cs/changelog/x");
    expect(content.startsWith("**Oprava: Oprava @​everyone**")).toBe(true);
    expect(content).toContain("Viz návod.");
    expect(content).not.toContain("@everyone");
    expect(content.endsWith("<https://billanta.example/cs/changelog/x>")).toBe(true);
  });

  it("stays within Discord's 2000 characters", () => {
    const { content } = discordMessage({ title: "T", body: "x".repeat(5000), kind: "new", locale: "de" }, "https://b.example/de/changelog/t");
    expect(content.length).toBeLessThanOrEqual(2000);
    expect(content.startsWith("**New: T**")).toBe(true);
  });
});

describe("excerpt", () => {
  it("is the first paragraph as plain text", () => {
    expect(excerpt("## Heading\n\n- **One** item\n- [two](/x)\n\nSecond paragraph")).toBe("One item two");
  });

  it("shortens long text", () => {
    expect(excerpt("a ".repeat(300), 20).length).toBeLessThanOrEqual(20);
  });
});
