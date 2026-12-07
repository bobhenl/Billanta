import { Injectable, Logger } from "@nestjs/common";
import { inArray, sql } from "drizzle-orm";
import * as schema from "../../drizzle/schema";
import { DbService } from "../db/db.service";
import {
  accepted,
  backoffSeconds,
  batches,
  BATCH_MAX,
  ENDPOINT,
  indexNowConfig,
  onSiteHost,
  parseSitemap,
  selectUrls,
  type IndexNowConfig,
  type SitemapUrl,
} from "./indexnow";

const FETCH_TIMEOUT_MS = 30_000;
/** The index plus its shards; far more than the site has, and a stop if a sitemap ever pointed at itself. */
const MAX_SITEMAPS = 50;
const WRITE_CHUNK = 1000;

/** What the job needs from the database: the URLs already sent and their lastmod. */
export interface IndexNowStore {
  load(): Promise<Map<string, string | null>>;
  /** Records URLs as sent (insert or update lastmod). */
  markSent(entries: SitemapUrl[]): Promise<void>;
  /** Forgets URLs the sitemap no longer lists. */
  forget(urls: string[]): Promise<void>;
}

export type RunResult =
  | { skipped: "disabled" | "running" | "backoff" }
  | { failed: string; sent: number }
  | { sent: number; batches: number; listed: number; first: boolean };

@Injectable()
export class DbIndexNowStore implements IndexNowStore {
  constructor(private readonly dbService: DbService) {}

  async load(): Promise<Map<string, string | null>> {
    const rows = await this.dbService.db.select({ url: schema.indexnowSent.url, lastmod: schema.indexnowSent.lastmod }).from(schema.indexnowSent);
    return new Map(rows.map((r) => [r.url, r.lastmod]));
  }

  async markSent(entries: SitemapUrl[]): Promise<void> {
    for (const chunk of batches(entries, WRITE_CHUNK)) {
      await this.dbService.db
        .insert(schema.indexnowSent)
        .values(chunk.map((e) => ({ url: e.loc, lastmod: e.lastmod })))
        .onConflictDoUpdate({ target: schema.indexnowSent.url, set: { lastmod: sql`excluded.lastmod`, sentAt: sql`now()` } });
    }
  }

  async forget(urls: string[]): Promise<void> {
    for (const chunk of batches(urls, WRITE_CHUNK)) {
      await this.dbService.db.delete(schema.indexnowSent).where(inArray(schema.indexnowSent.url, chunk));
    }
  }
}

/**
 * See indexnow.ts for what is sent and why. Built by a factory in
 * IndexNowModule, so the env, fetch and clock seams stay out of Nest's DI.
 */
export class IndexNowService {
  private readonly logger = new Logger(IndexNowService.name);
  private running = false;
  /**
   * Epoch ms before which no run sends anything. In memory: the one backend
   * process runs the cron, and a restart (a deploy) forgetting a backoff
   * costs at most one early retry.
   */
  private retryAt = 0;

  constructor(
    private readonly store: IndexNowStore,
    private readonly env: NodeJS.ProcessEnv = process.env,
    private readonly fetchFn: typeof fetch = (...args) => globalThis.fetch(...args),
    private readonly now: () => number = Date.now,
  ) {}

  /** One pass. Never throws: every failure is logged and the next run tries again. */
  async run(): Promise<RunResult> {
    const config = indexNowConfig(this.env);
    if (!config) return { skipped: "disabled" };
    if (this.running) return { skipped: "running" };
    if (this.retryAt > this.now()) return { skipped: "backoff" };
    this.running = true;
    try {
      return await this.pass(config);
    } catch (err) {
      this.logger.warn(`indexnow run failed: ${(err as Error).message}`);
      return { failed: "error", sent: 0 };
    } finally {
      this.running = false;
    }
  }

  private async pass(config: IndexNowConfig): Promise<RunResult> {
    let listed: SitemapUrl[];
    try {
      listed = await this.readSitemaps(config);
    } catch (err) {
      // Nothing is sent or forgotten on a partial read: a missing shard
      // would look like thousands of removed URLs.
      this.logger.warn(`indexnow: sitemap read failed: ${(err as Error).message}`);
      return { failed: "sitemap", sent: 0 };
    }
    if (!listed.length) {
      this.logger.warn("indexnow: the sitemap lists no URL on the site host, nothing done");
      return { failed: "empty_sitemap", sent: 0 };
    }

    const known = await this.store.load();
    const toSend = selectUrls(listed, known);
    let sent = 0;
    let count = 0;
    for (const batch of batches(toSend, BATCH_MAX)) {
      const status = await this.post(config, batch.map((e) => e.loc));
      if (status === null) return { failed: "network", sent };
      if (!accepted(status.code)) {
        const wait = backoffSeconds(status.code, status.retryAfter, this.now());
        if (wait) this.retryAt = this.now() + wait * 1000;
        this.logger.warn(`indexnow: HTTP ${status.code} on a batch of ${batch.length}${wait ? `, backing off ${Math.round(wait / 60)} min` : ""}`);
        return { failed: `http_${status.code}`, sent };
      }
      // Recorded per accepted batch, so a failure on the next one does not resend this one.
      await this.store.markSent(batch);
      sent += batch.length;
      count++;
    }

    const listedSet = new Set(listed.map((e) => e.loc));
    const gone = [...known.keys()].filter((url) => !listedSet.has(url));
    if (gone.length) await this.store.forget(gone);
    if (sent) this.logger.log(`indexnow: ${sent} URL(s) in ${count} batch(es)${known.size === 0 ? " (first run: the whole sitemap, once)" : ""}`);
    return { sent, batches: count, listed: listedSet.size, first: known.size === 0 };
  }

  /**
   * /sitemap.xml and every shard it names, fetched from `sitemapOrigin`
   * (shard locs are public URLs; only their path is used). Throws on any
   * failed fetch. Returns the entries on the site host only.
   */
  private async readSitemaps(config: IndexNowConfig): Promise<SitemapUrl[]> {
    const out: SitemapUrl[] = [];
    const queue = ["/sitemap.xml"];
    const seen = new Set<string>();
    while (queue.length) {
      const path = queue.shift()!;
      if (seen.has(path)) continue;
      seen.add(path);
      if (seen.size > MAX_SITEMAPS) throw new Error("too_many_sitemaps");
      const res = await this.fetchFn(config.sitemapOrigin + path, {
        headers: { Accept: "application/xml", "User-Agent": `BillantaIndexNow/1.0 (+${config.siteUrl})` },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        redirect: "error",
      });
      if (!res.ok) throw new Error(`${path}: http_${res.status}`);
      const { sitemaps, urls } = parseSitemap(await res.text());
      for (const loc of sitemaps) {
        if (onSiteHost(loc, config.host)) queue.push(new URL(loc).pathname);
      }
      for (const e of urls) if (onSiteHost(e.loc, config.host)) out.push(e);
    }
    return out;
  }

  private async post(config: IndexNowConfig, urlList: string[]): Promise<{ code: number; retryAfter: string | null } | null> {
    try {
      const res = await this.fetchFn(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({ host: config.host, key: config.key, keyLocation: config.keyLocation, urlList }),
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      return { code: res.status, retryAfter: res.headers.get("retry-after") };
    } catch (err) {
      // Timeout or network: no backoff, the next run is soon enough.
      this.logger.warn(`indexnow: request failed: ${(err as Error).message}`);
      return null;
    }
  }
}
