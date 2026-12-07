import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  backoffSeconds,
  batches,
  BATCH_MAX,
  INDEXNOW_KEY,
  indexNowConfig,
  KEY_BACKOFF_S,
  onSiteHost,
  parseSitemap,
  REJECT_BACKOFF_S,
  selectUrls,
  THROTTLE_BACKOFF_S,
} from "./indexnow";
import { IndexNowService, type IndexNowStore } from "./indexnow.service";
import type { SitemapUrl } from "./indexnow";

const PROD = { INDEXNOW_ENABLED: "true", NODE_ENV: "production", NEXT_PUBLIC_SITE_URL: "https://billanta.com" } as NodeJS.ProcessEnv;

describe("indexNowConfig", () => {
  it("is on only with the flag, production, outside vitest and a real https site", () => {
    expect(indexNowConfig(PROD)).toEqual({
      siteUrl: "https://billanta.com",
      host: "billanta.com",
      key: INDEXNOW_KEY,
      keyLocation: `https://billanta.com/${INDEXNOW_KEY}.txt`,
      sitemapOrigin: "https://billanta.com",
    });
    expect(indexNowConfig({ ...PROD, INDEXNOW_ENABLED: "" })).toBeNull();
    expect(indexNowConfig({ ...PROD, INDEXNOW_ENABLED: "false" })).toBeNull();
    expect(indexNowConfig({ ...PROD, NODE_ENV: "development" })).toBeNull();
    expect(indexNowConfig({ ...PROD, VITEST: "true" })).toBeNull();
    expect(indexNowConfig({ ...PROD, NEXT_PUBLIC_SITE_URL: "http://billanta.com" })).toBeNull();
    expect(indexNowConfig({ ...PROD, NEXT_PUBLIC_SITE_URL: "https://localhost:3100" })).toBeNull();
    expect(indexNowConfig({ ...PROD, NEXT_PUBLIC_SITE_URL: "" })).toBeNull();
  });

  it("reads sitemaps from the override origin but keeps the public host", () => {
    const c = indexNowConfig({ ...PROD, INDEXNOW_SITEMAP_ORIGIN: "http://frontend:3000/" })!;
    expect(c.sitemapOrigin).toBe("http://frontend:3000");
    expect(c.host).toBe("billanta.com");
    expect(indexNowConfig({ ...PROD, INDEXNOW_SITEMAP_ORIGIN: "ftp://x" })!.sitemapOrigin).toBe("https://billanta.com");
  });
});

describe("key file", () => {
  it("is served by the frontend with exactly the key as its body", () => {
    const file = resolve(__dirname, "../../../frontend/public", `${INDEXNOW_KEY}.txt`);
    expect(readFileSync(file, "utf8")).toBe(INDEXNOW_KEY);
    expect(INDEXNOW_KEY).toMatch(/^[a-f0-9]{32}$/);
  });
});

describe("onSiteHost", () => {
  it("accepts only https URLs on the exact host", () => {
    expect(onSiteHost("https://billanta.com/cs/pricing", "billanta.com")).toBe(true);
    expect(onSiteHost("http://billanta.com/cs/pricing", "billanta.com")).toBe(false);
    expect(onSiteHost("https://novak.billanta.com/", "billanta.com")).toBe(false);
    expect(onSiteHost("https://billanta.com.evil.test/", "billanta.com")).toBe(false);
    expect(onSiteHost("https://user@billanta.com/", "billanta.com")).toBe(false);
    expect(onSiteHost("not a url", "billanta.com")).toBe(false);
  });
});

describe("parseSitemap", () => {
  it("reads an index", () => {
    const xml = `<?xml version="1.0"?><sitemapindex><sitemap><loc>https://billanta.com/sitemap/0.xml</loc></sitemap>
      <sitemap><loc> https://billanta.com/sitemap/1.xml </loc></sitemap></sitemapindex>`;
    expect(parseSitemap(xml)).toEqual({ sitemaps: ["https://billanta.com/sitemap/0.xml", "https://billanta.com/sitemap/1.xml"], urls: [] });
  });

  it("reads loc and lastmod of a urlset, not the hreflang alternates, and decodes entities", () => {
    const xml = `<urlset>
<url>
<loc>https://billanta.com/cs/blog/a?x=1&amp;y=2</loc>
<xhtml:link rel="alternate" hreflang="sk" href="https://billanta.com/sk/blog/b" />
<lastmod>2026-12-01T10:00:00.000Z</lastmod>
</url>
<url><loc>https://billanta.com/cs/pricing</loc><changefreq>monthly</changefreq></url>
</urlset>`;
    expect(parseSitemap(xml)).toEqual({
      sitemaps: [],
      urls: [
        { loc: "https://billanta.com/cs/blog/a?x=1&y=2", lastmod: "2026-12-01T10:00:00.000Z" },
        { loc: "https://billanta.com/cs/pricing", lastmod: null },
      ],
    });
  });
});

describe("selectUrls", () => {
  const u = (loc: string, lastmod: string | null = null): SitemapUrl => ({ loc, lastmod });

  it("sends new URLs and URLs whose lastmod moved, once each", () => {
    const known = new Map<string, string | null>([
      ["https://b/same", "2026-01-01"],
      ["https://b/moved", "2026-01-01"],
      ["https://b/static", null],
      ["https://b/lost-lastmod", "2026-01-01"],
    ]);
    const listed = [
      u("https://b/same", "2026-01-01"),
      u("https://b/moved", "2026-02-01"),
      u("https://b/static"),
      u("https://b/lost-lastmod"),
      u("https://b/new"),
      u("https://b/new"),
    ];
    expect(selectUrls(listed, known).map((e) => e.loc)).toEqual(["https://b/moved", "https://b/new"]);
  });

  it("sends everything on the first run", () => {
    expect(selectUrls([u("https://b/1"), u("https://b/2", "x")], new Map())).toHaveLength(2);
  });
});

describe("batches", () => {
  it("splits at the protocol cap", () => {
    const list = Array.from({ length: BATCH_MAX * 2 + 1 }, (_, i) => i);
    expect(batches(list).map((b) => b.length)).toEqual([BATCH_MAX, BATCH_MAX, 1]);
    expect(batches([])).toEqual([]);
  });
});

describe("backoffSeconds", () => {
  const now = Date.parse("2026-12-07T12:00:00Z");
  it("waits on 429 (Retry-After seconds or date, at least a minute), 403 and 400/422; not on 5xx", () => {
    expect(backoffSeconds(429, "120", now)).toBe(120);
    expect(backoffSeconds(429, "0", now)).toBe(60);
    expect(backoffSeconds(429, "Mon, 07 Dec 2026 13:00:00 GMT", now)).toBe(3600);
    expect(backoffSeconds(429, null, now)).toBe(THROTTLE_BACKOFF_S);
    expect(backoffSeconds(429, "999999999", now)).toBe(7 * 24 * 3600);
    expect(backoffSeconds(403, null, now)).toBe(KEY_BACKOFF_S);
    expect(backoffSeconds(422, null, now)).toBe(REJECT_BACKOFF_S);
    expect(backoffSeconds(400, null, now)).toBe(REJECT_BACKOFF_S);
    expect(backoffSeconds(500, "120", now)).toBe(0);
  });
});

/* ------------------------------------------------------------- service -- */

class MemoryStore implements IndexNowStore {
  rows = new Map<string, string | null>();
  async load() {
    return new Map(this.rows);
  }
  async markSent(entries: SitemapUrl[]) {
    for (const e of entries) this.rows.set(e.loc, e.lastmod);
  }
  async forget(urls: string[]) {
    for (const u of urls) this.rows.delete(u);
  }
}

const urlset = (entries: [string, string?][]) =>
  `<urlset>${entries.map(([loc, lastmod]) => `<url><loc>${loc}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ""}</url>`).join("")}</urlset>`;
const index = (locs: string[]) => `<sitemapindex>${locs.map((l) => `<sitemap><loc>${l}</loc></sitemap>`).join("")}</sitemapindex>`;

interface Harness {
  service: IndexNowService;
  store: MemoryStore;
  posts: { host: string; key: string; keyLocation: string; urlList: string[] }[];
  fetched: string[];
  site: Record<string, string>;
  answers: { status: number; retryAfter?: string }[];
  clock: { now: number };
}

function harness(env: NodeJS.ProcessEnv = PROD): Harness {
  const store = new MemoryStore();
  const posts: Harness["posts"] = [];
  const fetched: string[] = [];
  const site: Record<string, string> = {};
  const answers: Harness["answers"] = [];
  const clock = { now: Date.parse("2026-12-07T12:00:00Z") };
  const fetchFn = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (init?.method === "POST") {
      posts.push(JSON.parse(String(init.body)));
      const a = answers.shift() ?? { status: 200 };
      return new Response(null, { status: a.status, headers: a.retryAfter ? { "Retry-After": a.retryAfter } : {} });
    }
    fetched.push(url);
    const body = site[url];
    return body === undefined ? new Response("nope", { status: 500 }) : new Response(body, { status: 200 });
  }) as typeof fetch;
  const service = new IndexNowService(store, env, fetchFn, () => clock.now);
  return { service, store, posts, fetched, site, answers, clock };
}

describe("IndexNowService.run", () => {
  const S = "https://billanta.com";

  it("does nothing, not even a sitemap read, when disabled", async () => {
    const h = harness({ ...PROD, INDEXNOW_ENABLED: "" });
    h.site[`${S}/sitemap.xml`] = urlset([[`${S}/cs`]]);
    expect(await h.service.run()).toEqual({ skipped: "disabled" });
    expect(h.fetched).toEqual([]);
    expect(h.posts).toEqual([]);
  });

  it("first run sends every own-host URL once, then only new and changed ones", async () => {
    const h = harness();
    h.site[`${S}/sitemap.xml`] = index([`${S}/sitemap/0.xml`, `${S}/sitemap/1.xml`, "https://evil.test/sitemap/9.xml"]);
    h.site[`${S}/sitemap/0.xml`] = urlset([[`${S}/cs`], [`${S}/cs/blog/a`, "2026-12-01"], ["https://novak.billanta.com/"]]);
    h.site[`${S}/sitemap/1.xml`] = urlset([[`${S}/sk`]]);

    expect(await h.service.run()).toMatchObject({ sent: 3, batches: 1, first: true });
    expect(h.fetched).not.toContain("https://evil.test/sitemap/9.xml");
    expect(h.posts).toEqual([
      { host: "billanta.com", key: INDEXNOW_KEY, keyLocation: `${S}/${INDEXNOW_KEY}.txt`, urlList: [`${S}/cs`, `${S}/cs/blog/a`, `${S}/sk`] },
    ]);

    // Nothing changed: no POST at all.
    expect(await h.service.run()).toMatchObject({ sent: 0, batches: 0, first: false });
    expect(h.posts).toHaveLength(1);

    // A post edited, a page added, a page dropped.
    h.site[`${S}/sitemap/0.xml`] = urlset([[`${S}/cs`], [`${S}/cs/blog/a`, "2026-12-05"], [`${S}/cs/new`]]);
    h.site[`${S}/sitemap/1.xml`] = urlset([]);
    expect(await h.service.run()).toMatchObject({ sent: 2 });
    expect(h.posts[1]!.urlList).toEqual([`${S}/cs/blog/a`, `${S}/cs/new`]);
    expect([...h.store.rows.keys()].sort()).toEqual([`${S}/cs`, `${S}/cs/blog/a`, `${S}/cs/new`]);
  });

  it("reads sitemaps from the override origin and still submits public URLs", async () => {
    const h = harness({ ...PROD, INDEXNOW_SITEMAP_ORIGIN: "http://frontend:3000" });
    h.site["http://frontend:3000/sitemap.xml"] = index([`${S}/sitemap/0.xml`]);
    h.site["http://frontend:3000/sitemap/0.xml"] = urlset([[`${S}/cs`]]);
    expect(await h.service.run()).toMatchObject({ sent: 1 });
    expect(h.posts[0]!.urlList).toEqual([`${S}/cs`]);
  });

  it("sends nothing and forgets nothing when a shard fails to load", async () => {
    const h = harness();
    h.store.rows.set(`${S}/cs/old`, null);
    h.site[`${S}/sitemap.xml`] = index([`${S}/sitemap/0.xml`, `${S}/sitemap/1.xml`]);
    h.site[`${S}/sitemap/0.xml`] = urlset([[`${S}/cs`]]);
    expect(await h.service.run()).toEqual({ failed: "sitemap", sent: 0 });
    expect(h.posts).toEqual([]);
    expect(h.store.rows.has(`${S}/cs/old`)).toBe(true);
  });

  it("does not wipe the table when the sitemap lists nothing on the host", async () => {
    const h = harness();
    h.store.rows.set(`${S}/cs/old`, null);
    h.site[`${S}/sitemap.xml`] = urlset([["https://other.test/x"]]);
    expect(await h.service.run()).toEqual({ failed: "empty_sitemap", sent: 0 });
    expect(h.store.rows.has(`${S}/cs/old`)).toBe(true);
  });

  it("splits a large set into batches of 10,000 and records each accepted batch", async () => {
    const h = harness();
    const entries = Array.from({ length: BATCH_MAX + 5 }, (_, i): [string] => [`${S}/cs/p${i}`]);
    h.site[`${S}/sitemap.xml`] = urlset(entries);
    h.answers.push({ status: 202 }, { status: 500 });
    expect(await h.service.run()).toEqual({ failed: "http_500", sent: BATCH_MAX });
    expect(h.posts.map((p) => p.urlList.length)).toEqual([BATCH_MAX, 5]);
    expect(h.store.rows.size).toBe(BATCH_MAX);

    // 5xx sets no backoff: the next run sends only the batch that failed.
    expect(await h.service.run()).toMatchObject({ sent: 5, batches: 1 });
    expect(h.posts[2]!.urlList).toHaveLength(5);
  });

  it("backs off after 429 for Retry-After, then tries again", async () => {
    const h = harness();
    h.site[`${S}/sitemap.xml`] = urlset([[`${S}/cs`]]);
    h.answers.push({ status: 429, retryAfter: "600" });
    expect(await h.service.run()).toEqual({ failed: "http_429", sent: 0 });
    expect(h.store.rows.size).toBe(0);

    h.clock.now += 599_000;
    expect(await h.service.run()).toEqual({ skipped: "backoff" });
    expect(h.posts).toHaveLength(1);

    h.clock.now += 2_000;
    expect(await h.service.run()).toMatchObject({ sent: 1 });
    expect(h.posts).toHaveLength(2);
  });

  it("backs off an hour after 403 (key not verified yet)", async () => {
    const h = harness();
    h.site[`${S}/sitemap.xml`] = urlset([[`${S}/cs`]]);
    h.answers.push({ status: 403 });
    await h.service.run();
    h.clock.now += 3599_000;
    expect(await h.service.run()).toEqual({ skipped: "backoff" });
    h.clock.now += 2_000;
    expect(await h.service.run()).toMatchObject({ sent: 1 });
  });

  it("logs a network error without throwing and without a backoff", async () => {
    const h = harness();
    const failing = (async (input: string | URL | Request, init?: RequestInit) => {
      if (init?.method === "POST") throw new TypeError("fetch failed");
      return new Response(urlset([[`${S}/cs`]]), { status: 200 });
    }) as typeof fetch;
    const service = new IndexNowService(h.store, PROD, failing, () => h.clock.now);
    expect(await service.run()).toEqual({ failed: "network", sent: 0 });
    expect(await service.run()).toEqual({ failed: "network", sent: 0 });
  });
});
