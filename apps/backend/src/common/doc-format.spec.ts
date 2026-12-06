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
});
