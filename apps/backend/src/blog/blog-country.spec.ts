import { describe, expect, it } from "vitest";
import { blogCountry, defaultBlogCountry } from "./blog-country";

describe("defaultBlogCountry", () => {
  it("tags Czech and Slovak posts with their country and leaves English ones general", () => {
    expect(defaultBlogCountry("cs")).toBe("CZ");
    expect(defaultBlogCountry("sk")).toBe("SK");
    expect(defaultBlogCountry("en")).toBeNull();
  });
});

describe("blogCountry", () => {
  it("takes an ISO code in any case, or null for every country", () => {
    expect(blogCountry.parse("de")).toBe("DE");
    expect(blogCountry.parse(null)).toBeNull();
  });

  it("refuses anything that is not a two-letter code", () => {
    expect(blogCountry.safeParse("DEU").success).toBe(false);
    expect(blogCountry.safeParse("").success).toBe(false);
    expect(blogCountry.safeParse("1A").success).toBe(false);
  });
});
