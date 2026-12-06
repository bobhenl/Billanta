import { describe, expect, it } from "vitest";
import { docDate, docNumber } from "./doc-format";

// Intl puts a narrow no-break space between groups; compare with plain spaces.
const plain = (s: string) => s.replace(/[  ]/g, " ");

describe("doc-format", () => {
  it("prints numbers the way the document's language does", () => {
    expect(plain(docNumber({ language: "cs" }, 1234.5, { minimumFractionDigits: 2 }))).toBe("1 234,50");
    expect(plain(docNumber({ language: "sk" }, 1234.5, { minimumFractionDigits: 2 }))).toBe("1 234,50");
    expect(docNumber({ language: "en" }, 1234.5, { minimumFractionDigits: 2 })).toBe("1,234.50");
    expect(plain(docNumber({ language: null }, 0.125))).toBe("0,125");
  });

  it("spells the month in English so the day and month cannot swap", () => {
    const d = new Date("2026-10-05T10:00:00Z");
    expect(plain(docDate({ language: "cs" }, d, { timeZone: "Europe/Prague" }))).toBe("5. 10. 2026");
    expect(plain(docDate({ language: "sk" }, d, { timeZone: "Europe/Prague", numeric: true }))).toBe("05. 10. 2026");
    expect(docDate({ language: "en" }, d, { timeZone: "Europe/Prague", numeric: true })).toBe("5 Oct 2026");
  });

  it("formats the other document languages the local way", () => {
    const d = new Date("2026-10-05T10:00:00Z");
    expect(docDate({ language: "de" }, d, { timeZone: "Europe/Berlin" })).toBe("05.10.2026");
    expect(docDate({ language: "fr" }, d, { timeZone: "Europe/Paris" })).toBe("05/10/2026");
    expect(docDate({ language: "hu" }, d, { timeZone: "Europe/Budapest" })).toBe("2026. 10. 05.");
    expect(docNumber({ language: "de" }, 1234.5, { minimumFractionDigits: 2 })).toBe("1.234,50");
    expect(plain(docNumber({ language: "fr" }, 1234.5, { minimumFractionDigits: 2 }))).toBe("1 234,50");
    // Polish leaves four-digit numbers ungrouped (CLDR minimumGroupingDigits 2).
    expect(plain(docNumber({ language: "pl" }, 1234.5, { minimumFractionDigits: 2 }))).toBe("1234,50");
    expect(plain(docNumber({ language: "pl" }, 12345.5, { minimumFractionDigits: 2 }))).toBe("12 345,50");
  });

  it("keeps an unknown language Czech", () => {
    expect(plain(docNumber({ language: "xx" }, 1234.5, { minimumFractionDigits: 2 }))).toBe("1 234,50");
    expect(plain(docNumber({ language: "ar" }, 1234.5, { minimumFractionDigits: 2 }))).toBe("1 234,50");
  });
});
