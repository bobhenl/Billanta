import { ConflictException, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { and, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import * as schema from "../../drizzle/schema";
import { DbService } from "../db/db.service";
import {
  CHANGELOG_LOCALES,
  discordMessage,
  discordWebhookUrl,
  excerpt,
  fallbackChain,
  pickPerSeries,
  type ChangelogLocale,
} from "./changelog-logic";

const C = schema.changelogEntries;
type ChangelogRow = typeof C.$inferSelect;

const siteUrl = () => (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3100").replace(/\/$/, "");

/** English kebab-case like blog slugs. */
const changelogSlug = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9](?:[a-z0-9-]{0,98}[a-z0-9])?$/);

export const changelogEntrySchema = z.object({
  locale: z.enum(CHANGELOG_LOCALES),
  slug: changelogSlug,
  /** Rows of the same change in other languages share it; defaults to the slug. */
  series_key: changelogSlug.optional(),
  title: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(20_000),
  kind: z.enum(schema.CHANGELOG_KINDS).default("new"),
  /** Backdating is allowed (entries written after the release); empty means "when published". */
  published_at: z.coerce.date().nullish(),
});
export type ChangelogEntryInput = z.infer<typeof changelogEntrySchema>;

/** Published and not dated in the future (an entry can be prepared ahead of a release). */
const published = and(eq(C.published, true), sql`${C.publishedAt} <= now()`);

const publicColumns = {
  seriesKey: C.seriesKey,
  locale: C.locale,
  slug: C.slug,
  title: C.title,
  body: C.body,
  kind: C.kind,
  publishedAt: C.publishedAt,
  updatedAt: C.updatedAt,
};

/**
 * What shipped, behind /changelog and the dashboard's "Novinky" panel.
 * `changelog_entries` is global (no tenant, no RLS), so the pool is the
 * right connection, as for the blog.
 */
@Injectable()
export class ChangelogService {
  private readonly logger = new Logger(ChangelogService.name);

  constructor(private readonly dbService: DbService) {}

  private get db() {
    return this.dbService.db;
  }

  /**
   * Published entries for a visitor in `locale`, one per series, newest first.
   * The public site reads the whole list: its quarter archives reach back to
   * the first entry, so the default is far above what one page shows.
   */
  async listPublic(locale: ChangelogLocale, limit = 2000) {
    const chain = fallbackChain(locale);
    const rows = await this.db
      .select(publicColumns)
      .from(C)
      .where(and(published, inArray(C.locale, chain)))
      .orderBy(desc(C.publishedAt), C.seriesKey)
      .limit(limit * chain.length);
    return pickPerSeries(rows, chain).slice(0, limit);
  }

  /**
   * One entry as a visitor in `locale` sees it: the slug may belong to any
   * row of the series, the text is the best row for the locale. `alternates`
   * are the locales that have a row of their own, for hreflang; the page is
   * a fallback (and noindex) when the entry is not in the visitor's locale.
   */
  async getPublic(locale: ChangelogLocale, slug: string) {
    const [hit] = await this.db
      .select({ seriesKey: C.seriesKey })
      .from(C)
      .where(and(published, eq(C.slug, slug.toLowerCase())))
      .orderBy(sql`${C.locale} = ${locale} DESC`)
      .limit(1);
    if (!hit) throw new NotFoundException("Entry not found");
    const series = await this.db.select(publicColumns).from(C).where(and(published, eq(C.seriesKey, hit.seriesKey)));
    const [entry] = pickPerSeries(series, fallbackChain(locale));
    if (!entry) throw new NotFoundException("Entry not found");
    return { ...entry, alternates: series.map((r) => ({ locale: r.locale, slug: r.slug, updatedAt: r.updatedAt })) };
  }

  /** Every published row, for the sitemap (each row is a page in its own locale). */
  listForSitemap() {
    return this.db
      .select({ seriesKey: C.seriesKey, locale: C.locale, slug: C.slug, publishedAt: C.publishedAt, updatedAt: C.updatedAt })
      .from(C)
      .where(published);
  }

  // --- Signed-in user ("Novinky" in the dashboard) -------------------------

  /**
   * The latest entries plus how many series came out since the user last
   * opened the panel. Never opened counts from the account's creation, so a
   * new user's dot only lights for what ships after they joined.
   */
  async latestForUser(userId: string, locale: ChangelogLocale, limit = 6) {
    const [user] = await this.db
      .select({ seen: schema.users.lastSeenChangelogAt, createdAt: schema.users.createdAt })
      .from(schema.users)
      .where(eq(schema.users.id, userId));
    if (!user) throw new NotFoundException("User not found");
    const since = user.seen ?? user.createdAt;
    const [unseen] = await this.db
      .select({ n: sql<number>`count(DISTINCT ${C.seriesKey})::int` })
      .from(C)
      .where(and(published, gt(C.publishedAt, since)));
    const entries = (await this.listPublic(locale, limit)).map(({ body, ...e }) => ({ ...e, excerpt: excerpt(body) }));
    return { unseen: unseen?.n ?? 0, lastSeenAt: since, entries };
  }

  async markSeen(userId: string) {
    await this.db.update(schema.users).set({ lastSeenChangelogAt: new Date() }).where(eq(schema.users.id, userId));
    return { unseen: 0 };
  }

  /** Recent entries in a newsletter locale, for the draft of the next issue. */
  forNewsletter(locale: "cs" | "sk" | "en", since: Date, limit = 8) {
    return this.db
      .select({ title: C.title, slug: C.slug })
      .from(C)
      .where(and(published, eq(C.locale, locale), gt(C.publishedAt, since)))
      .orderBy(desc(C.publishedAt))
      .limit(limit);
  }

  // --- Platform admin ------------------------------------------------------

  listAll() {
    return this.db
      .select({
        id: C.id,
        seriesKey: C.seriesKey,
        locale: C.locale,
        slug: C.slug,
        title: C.title,
        kind: C.kind,
        published: C.published,
        publishedAt: C.publishedAt,
        announcedAt: C.announcedAt,
        updatedAt: C.updatedAt,
      })
      .from(C)
      .orderBy(desc(sql`coalesce(${C.publishedAt}, ${C.createdAt})`), C.seriesKey, C.locale)
      .limit(1000);
  }

  async get(id: string): Promise<ChangelogRow> {
    const [row] = await this.db.select().from(C).where(eq(C.id, id));
    if (!row) throw new NotFoundException("Entry not found");
    return row;
  }

  async create(input: ChangelogEntryInput): Promise<ChangelogRow> {
    try {
      const [row] = await this.db
        .insert(C)
        .values({
          locale: input.locale,
          slug: input.slug,
          seriesKey: input.series_key ?? input.slug,
          title: input.title,
          body: input.body,
          kind: input.kind,
          publishedAt: input.published_at ?? null,
        })
        .returning();
      return row!;
    } catch (error) {
      throw taken(error);
    }
  }

  async update(id: string, input: Partial<ChangelogEntryInput>): Promise<ChangelogRow> {
    const current = await this.get(id);
    // A published entry keeps a date: clearing it would break the CHECK and the list order.
    const publishedAt = input.published_at !== undefined ? (input.published_at ?? (current.published ? current.publishedAt : null)) : undefined;
    try {
      const [row] = await this.db
        .update(C)
        .set({
          ...(input.locale !== undefined && { locale: input.locale }),
          ...(input.slug !== undefined && { slug: input.slug }),
          ...(input.series_key !== undefined && { seriesKey: input.series_key }),
          ...(input.title !== undefined && { title: input.title }),
          ...(input.body !== undefined && { body: input.body }),
          ...(input.kind !== undefined && { kind: input.kind }),
          ...(publishedAt !== undefined && { publishedAt }),
          updatedAt: new Date(),
        })
        .where(eq(C.id, id))
        .returning();
      return row!;
    } catch (error) {
      throw taken(error);
    }
  }

  /** Publishing the first row of a series posts it to Discord (once per series). */
  async publish(id: string): Promise<ChangelogRow> {
    const current = await this.get(id);
    const [row] = await this.db
      .update(C)
      .set({ published: true, publishedAt: current.publishedAt ?? new Date(), updatedAt: new Date() })
      .where(eq(C.id, id))
      .returning();
    void this.announce(row!).catch((error) => this.logger.warn(`Discord announce failed: ${(error as Error).message}`));
    return row!;
  }

  async unpublish(id: string): Promise<ChangelogRow> {
    const [row] = await this.db.update(C).set({ published: false, updatedAt: new Date() }).where(eq(C.id, id)).returning();
    if (!row) throw new NotFoundException("Entry not found");
    return row;
  }

  async remove(id: string) {
    const [row] = await this.db.delete(C).where(eq(C.id, id)).returning({ id: C.id });
    if (!row) throw new NotFoundException("Entry not found");
    return { deleted: true };
  }

  /**
   * Posts the entry to the platform Discord when CHANGELOG_DISCORD_WEBHOOK_URL
   * is a Discord webhook. The series is claimed first, so a second locale
   * or a re-publish never posts it again; an entry dated in the future is
   * left for a later publish click.
   */
  private async announce(row: ChangelogRow) {
    const url = discordWebhookUrl(process.env.CHANGELOG_DISCORD_WEBHOOK_URL);
    if (!url || !row.publishedAt || row.publishedAt.getTime() > Date.now()) return;
    const claimed = await this.db
      .update(C)
      .set({ announcedAt: new Date() })
      .where(
        and(
          eq(C.id, row.id),
          sql`NOT EXISTS (SELECT 1 FROM ${C} other WHERE other.series_key = ${row.seriesKey} AND other.announced_at IS NOT NULL)`,
        ),
      )
      .returning({ id: C.id });
    if (!claimed.length) return;
    const link = `${siteUrl()}/${row.locale}/changelog/${row.slug}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...discordMessage(row, link), allowed_mentions: { parse: [] } }),
      // A webhook answers directly; following a redirect would let it point the backend anywhere.
      redirect: "manual",
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) {
      // Let the next publish click try again.
      await this.db.update(C).set({ announcedAt: null }).where(eq(C.id, row.id));
      throw new Error(`HTTP ${res.status}`);
    }
  }
}

function taken(error: unknown) {
  const e = error as { code?: string; constraint?: string; cause?: { code?: string; constraint?: string } };
  const code = e?.code ?? e?.cause?.code;
  if (code !== "23505") return error;
  const constraint = e?.constraint ?? e?.cause?.constraint ?? "";
  return new ConflictException(constraint.includes("series") ? "series_locale_taken" : "slug_taken");
}
