import { describe, expect, it } from "vitest";
import type { TaxProfile } from "@faktur/cz-compliance";
import { digestTaxDeadlines } from "../email/weekly-digest.cron";
import { feedTaxDeadlines } from "../integrations/integrations.service";
import { daysBefore, markableDay, markDoneSchema, muteSchema } from "./tax-deadline-marks";

const osvc: TaxProfile = { country: "CZ", vatStatus: "non_payer", legalEntity: false };
// Tuesday 1 Dec 2026: health is due Tue 8 Dec, social Mon 21 Dec (the 20th is a Sunday).
const now = new Date(2026, 11, 1, 8);

describe("markableDay", () => {
  it("accepts real days within the window", () => {
    expect(markableDay("2026-12-08", now)).toBe(true);
    expect(markableDay("2026-01-20", now)).toBe(true);
  });

  it("refuses impossible days and days far from today", () => {
    expect(markableDay("2026-02-30", now)).toBe(false);
    expect(markableDay("2026-13-01", now)).toBe(false);
    expect(markableDay("1926-12-08", now)).toBe(false);
    expect(markableDay("2028-12-08", now)).toBe(false);
  });
});

describe("request schemas", () => {
  it("take known kinds only", () => {
    expect(markDoneSchema.safeParse({ kind: "health", date: "2026-12-08", done: true }).success).toBe(true);
    expect(markDoneSchema.safeParse({ kind: "rent", date: "2026-12-08", done: true }).success).toBe(false);
    expect(markDoneSchema.safeParse({ kind: "health", date: "8. 12. 2026", done: true }).success).toBe(false);
    expect(muteSchema.safeParse({ kind: "social", muted: true }).success).toBe(true);
    expect(muteSchema.safeParse({ kind: "social" }).success).toBe(false);
  });
});

describe("daysBefore", () => {
  it("counts local calendar days across a month end", () => {
    expect(daysBefore(now, 1)).toBe("2026-11-30");
    expect(daysBefore(new Date(2026, 0, 1), 60)).toBe("2025-11-02");
  });
});

describe("digestTaxDeadlines", () => {
  const kinds = ["health" as const, "social" as const];

  it("lists the next two weeks without marks", () => {
    expect(digestTaxDeadlines(kinds, osvc, null, now, { done: [], muted: [] }).map((d) => d.kind)).toEqual(["health"]);
  });

  it("leaves out a done occurrence and a muted kind", () => {
    expect(digestTaxDeadlines(kinds, osvc, null, now, { done: ["health:2026-12-08"], muted: [] })).toEqual([]);
    expect(digestTaxDeadlines(kinds, osvc, null, now, { done: [], muted: ["health"] })).toEqual([]);
    const later = new Date(2026, 11, 10);
    expect(digestTaxDeadlines(kinds, osvc, null, later, { done: [], muted: ["health"] }).map((d) => d.kind)).toEqual(["social"]);
  });
});

describe("feedTaxDeadlines", () => {
  const rows = [
    { kind: "health" as const, date: new Date(2026, 11, 8) },
    { kind: "social" as const, date: new Date(2026, 11, 21) },
    { kind: "health" as const, date: new Date(2027, 0, 8) },
  ];

  it("drops muted kinds but keeps done occurrences, flagged", () => {
    expect(feedTaxDeadlines(rows, { done: ["health:2026-12-08"], muted: [] }).map((d) => d.done)).toEqual([true, false, false]);
    expect(feedTaxDeadlines(rows, { done: ["health:2026-12-08"], muted: ["social"] }).map((d) => [d.kind, d.done])).toEqual([
      ["health", true],
      ["health", false],
    ]);
  });
});
