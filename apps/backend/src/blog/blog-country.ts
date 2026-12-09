import { z } from "zod";

/** The country a post is about (ISO code); null means it holds in every country. */
export const blogCountry = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{2}$/)
  .nullable();

/**
 * The country of a new post when the admin did not pick one. The generators
 * write about Czech or Slovak rules, so a Slovak post is about Slovakia and a
 * Czech one about Czechia; an English post is general until someone says
 * otherwise.
 */
export function defaultBlogCountry(locale: "cs" | "sk" | "en"): string | null {
  if (locale === "sk") return "SK";
  if (locale === "cs") return "CZ";
  return null;
}
