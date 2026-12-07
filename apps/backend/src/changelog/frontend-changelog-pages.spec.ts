import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

// The changelog page layout lives in the frontend (apps/frontend/lib/changelog-pages.ts)
// and is fed this module's sitemap rows. It decides where an old
// /changelog/<slug> URL redirects, which pages the sitemap lists and in which
// languages, so it is tested here against rows shaped like the backend's.
type Row = { seriesKey: string; locale: string; slug: string; publishedAt: string; updatedAt: string };
type Layout = { latest: string[]; archives: string[]; pageOf: Map<string, string>; dates: Map<string, string> };
let front: {
  changelogLayout: (rows: Row[]) => Layout;
  entryHref: (layout: Layout, key: string) => string | null;
  slugTarget: (rows: Row[], layout: Layout, locale: string, slug: string) => string | null;
  pageLocales: (rows: Row[], layout: Layout, path: string, candidates: string[]) => string[];
  changelogSitemapPages: (rows: Row[], candidates: string[]) => { path: string; locales: string[]; lastModified: Record<string, string> }[];
  quarterOf: (iso: string) => string;
};

beforeAll(async () => {
  const file = join(__dirname, "../../../frontend/lib/changelog-pages.ts");
  front = await import(file);
});

const row = (seriesKey: string, locale: string, slug: string, publishedAt: string, updatedAt = publishedAt): Row => ({
  seriesKey,
  locale,
  slug,
  publishedAt,
  updatedAt,
});

// Five quarters with entries. Q4 and Q3 2026 are the main page; Q2 2026 and
// Q4 2025 are archives with three changes each; Q1 2026 holds one change and
// is too thin to index. Series "d" came out in Czech in Q2 and in English in
// Q3, so its page follows the first date, not the translation's.
const ROWS: Row[] = [
  row("a", "cs", "qr-platby", "2026-11-20T09:00:00Z", "2026-11-25T09:00:00Z"),
  row("a", "en", "qr-payments", "2026-11-21T09:00:00Z", "2026-11-22T09:00:00Z"),
  row("b", "cs", "export-isdoc", "2026-10-02T09:00:00Z"),
  row("c", "cs", "novinka", "2026-08-15T09:00:00Z"),
  row("d", "cs", "bankovni-import", "2026-06-20T09:00:00Z", "2026-06-21T09:00:00Z"),
  row("d", "en", "bank-import", "2026-07-05T09:00:00Z", "2026-07-06T09:00:00Z"),
  row("e", "cs", "opakovane-faktury", "2026-05-10T09:00:00Z", "2026-06-30T09:00:00Z"),
  row("f", "cs", "upominky", "2026-04-01T09:00:00Z"),
  row("g", "cs", "tmavy-rezim", "2026-02-01T09:00:00Z"),
  row("h", "sk", "novinka", "2025-12-01T09:00:00Z"),
  row("h", "cs", "dobropisy", "2025-12-01T09:00:00Z"),
  row("i", "cs", "kontakty", "2025-11-01T09:00:00Z"),
  row("j", "cs", "ares", "2025-10-01T09:00:00Z"),
];

describe("changelog page layout", () => {
  it("puts the two newest quarters on /changelog and every older one on its own page", () => {
    const layout = front.changelogLayout(ROWS);
    expect(layout.latest).toEqual(["2026-q4", "2026-q3"]);
    expect(layout.archives).toEqual(["2026-q2", "2026-q1", "2025-q4"]);
    expect(layout.pageOf.get("a")).toBe("/changelog");
    expect(layout.pageOf.get("c")).toBe("/changelog");
    expect(layout.pageOf.get("g")).toBe("/changelog/2026-q1");
    expect(layout.pageOf.get("j")).toBe("/changelog/2025-q4");
  });

  it("places a change by its first publication, not by a later translation", () => {
    const layout = front.changelogLayout(ROWS);
    expect(layout.dates.get("d")).toBe("2026-06-20T09:00:00Z");
    expect(layout.pageOf.get("d")).toBe("/changelog/2026-q2");
    // Built from the English row alone the change would land on the main page.
    expect(front.quarterOf("2026-07-05T09:00:00Z")).toBe("2026-q3");
  });

  it("links one change as page plus series-key anchor", () => {
    const layout = front.changelogLayout(ROWS);
    expect(front.entryHref(layout, "a")).toBe("/changelog#a");
    expect(front.entryHref(layout, "d")).toBe("/changelog/2026-q2#d");
    expect(front.entryHref(layout, "missing")).toBeNull();
  });
});

describe("old /changelog/<slug> redirect target", () => {
  const layout = () => front.changelogLayout(ROWS);

  it("sends each slug to the page and anchor that holds its change", () => {
    expect(front.slugTarget(ROWS, layout(), "cs", "qr-platby")).toBe("/changelog#a");
    expect(front.slugTarget(ROWS, layout(), "en", "bank-import")).toBe("/changelog/2026-q2#d");
    expect(front.slugTarget(ROWS, layout(), "cs", "ares")).toBe("/changelog/2025-q4#j");
  });

  it("prefers the visitor's language when two languages share a slug", () => {
    expect(front.slugTarget(ROWS, layout(), "cs", "novinka")).toBe("/changelog#c");
    expect(front.slugTarget(ROWS, layout(), "sk", "novinka")).toBe("/changelog/2025-q4#h");
  });

  it("finds another language's slug and 404s an unknown one", () => {
    expect(front.slugTarget(ROWS, layout(), "en", "bankovni-import")).toBe("/changelog/2026-q2#d");
    expect(front.slugTarget(ROWS, layout(), "cs", "neexistuje")).toBeNull();
  });
});

describe("changelog indexing and sitemap", () => {
  const LOCALES = ["cs", "sk", "en"];

  it("indexes a page only in languages with an entry of their own on it", () => {
    const layout = front.changelogLayout(ROWS);
    expect(front.pageLocales(ROWS, layout, "/changelog", LOCALES)).toEqual(["cs", "en"]);
    expect(front.pageLocales(ROWS, layout, "/changelog/2026-q2", LOCALES)).toEqual(["cs", "en"]);
    expect(front.pageLocales(ROWS, layout, "/changelog/2025-q4", LOCALES)).toEqual(["cs", "sk"]);
  });

  it("keeps an archive with fewer than three changes out of the index", () => {
    const layout = front.changelogLayout(ROWS);
    expect(layout.archives).toContain("2026-q1");
    expect(front.pageLocales(ROWS, layout, "/changelog/2026-q1", LOCALES)).toEqual([]);
  });

  it("lists pages, never one URL per entry, with the same languages the page indexes", () => {
    const pages = front.changelogSitemapPages(ROWS, LOCALES);
    expect(pages.map((p) => p.path)).toEqual(["/changelog", "/changelog/2026-q2", "/changelog/2025-q4"]);
    const layout = front.changelogLayout(ROWS);
    for (const p of pages) expect(p.locales).toEqual(front.pageLocales(ROWS, layout, p.path, LOCALES));
    const slugs = ROWS.map((r) => r.slug);
    for (const p of pages) expect(slugs.some((s) => p.path.includes(s))).toBe(false);
  });

  it("dates each language of a page by its own newest edit", () => {
    const main = front.changelogSitemapPages(ROWS, LOCALES).find((p) => p.path === "/changelog")!;
    expect(main.lastModified).toEqual({ cs: "2026-11-25T09:00:00Z", en: "2026-11-22T09:00:00Z" });
    const q2 = front.changelogSitemapPages(ROWS, LOCALES).find((p) => p.path === "/changelog/2026-q2")!;
    expect(q2.lastModified).toEqual({ cs: "2026-06-30T09:00:00Z", en: "2026-07-06T09:00:00Z" });
  });
});
