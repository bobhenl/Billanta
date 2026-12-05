import { BadRequestException, ConflictException, HttpException, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { and, count, desc, eq, inArray, ne, sql } from "drizzle-orm";
import * as schema from "../../drizzle/schema";
import { DbService } from "../db/db.service";
import { appUrlOf, emailLocaleOf } from "../email/email-render";
import { listUnsubscribeHeaders, unsubscribePageUrl, unsubscribeSecret } from "../email/unsubscribe-token";
import { SlidingWindowLimiter } from "../guest-invoices/guest-limits";
import { renderFeedbackStatusEmail, signFeedbackUnsubscribeToken } from "./feedback-email";
import {
  isMailStatus,
  isPublic,
  publicRow,
  safePath,
  VOTABLE_STATUSES,
  type PublicFeedback,
  type SubmitFeedbackInput,
} from "./feedback-public";

const F = schema.feedback;
const V = schema.feedbackVotes;

const siteUrl = () => (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3100").replace(/\/$/, "");

/** Selected for every public read: the same list as PUBLIC_FIELDS, never `select()`. */
const publicColumns = {
  id: F.id,
  kind: F.kind,
  subject: F.subject,
  body: F.body,
  status: F.status,
  votes: F.votes,
  adminNote: F.adminNote,
  statusChangedAt: F.statusChangedAt,
  createdAt: F.createdAt,
};

/** What a visitor may see: approved by staff, never a bug report. Mirrors isPublic(). */
const visible = and(eq(F.review, "approved"), ne(F.kind, "bug"));

/**
 * The feedback board. Both tables are global (no tenant, no RLS): an idea
 * is about Billanta, not about a company's data, so tenant isolation has
 * nothing to protect here and the pool is the right connection. What a
 * visitor must not see (addresses, who wrote or voted, bug reports, items
 * awaiting review) is kept out by the column list and `visible` above.
 */
@Injectable()
export class FeedbackService {
  private readonly logger = new Logger(FeedbackService.name);
  // Per user: a burst of items or vote toggles is a script, not a person.
  private readonly submits = new SlidingWindowLimiter(60 * 60_000, 10);
  private readonly voteHits = new SlidingWindowLimiter(10 * 60_000, 60);

  constructor(private readonly dbService: DbService) {}

  private get db() {
    return this.dbService.db;
  }

  // --- Public ----------------------------------------------------------------

  async listPublic(query: { status?: schema.FeedbackStatus; sort: "votes" | "new" }): Promise<PublicFeedback[]> {
    const rows = await this.db
      .select(publicColumns)
      .from(F)
      .where(and(visible, query.status ? eq(F.status, query.status) : undefined))
      .orderBy(...(query.sort === "new" ? [desc(F.createdAt)] : [desc(F.votes), desc(F.createdAt)]))
      .limit(200);
    return rows.map(publicRow);
  }

  /** Planned and done items for the roadmap view. */
  async roadmap(): Promise<{ planned: PublicFeedback[]; done: PublicFeedback[] }> {
    const rows = await this.db
      .select(publicColumns)
      .from(F)
      .where(and(visible, inArray(F.status, ["planned", "done"])))
      .orderBy(desc(F.statusChangedAt), desc(F.votes))
      .limit(200);
    const items = rows.map(publicRow);
    return { planned: items.filter((r) => r.status === "planned"), done: items.filter((r) => r.status === "done").slice(0, 50) };
  }

  async counts(): Promise<Record<schema.FeedbackStatus, number>> {
    const rows = await this.db.select({ status: F.status, n: count() }).from(F).where(visible).groupBy(F.status);
    return Object.fromEntries(schema.FEEDBACK_STATUSES.map((s) => [s, rows.find((r) => r.status === s)?.n ?? 0])) as Record<
      schema.FeedbackStatus,
      number
    >;
  }

  // --- Signed-in user ------------------------------------------------------

  async submit(userId: string, input: SubmitFeedbackInput) {
    if (!this.submits.hit(userId)) throw new HttpException({ error: "rate_limited" }, 429);
    const [user] = await this.db.select({ email: schema.users.email }).from(schema.users).where(eq(schema.users.id, userId));
    if (!user) throw new NotFoundException("User not found");
    const [row] = await this.db
      .insert(F)
      .values({
        kind: input.kind,
        subject: input.subject,
        body: input.body,
        pageUrl: safePath(input.page_url),
        userId,
        email: user.email,
        locale: input.locale,
      })
      .returning({ id: F.id, kind: F.kind, subject: F.subject, status: F.status, review: F.review, createdAt: F.createdAt });
    return row!;
  }

  /** Adds the user's vote or takes it back. Only items on the public board that are still open or planned. */
  async toggleVote(userId: string, id: string) {
    if (!this.voteHits.hit(userId)) throw new HttpException({ error: "rate_limited" }, 429);
    return this.db.transaction(async (tx) => {
      const [item] = await tx.select({ review: F.review, kind: F.kind, status: F.status }).from(F).where(eq(F.id, id)).for("update");
      if (!item || !isPublic(item)) throw new NotFoundException("Item not found");
      if (!(VOTABLE_STATUSES as readonly string[]).includes(item.status)) throw new ConflictException("voting_closed");
      const added = await tx.insert(V).values({ feedbackId: id, userId }).onConflictDoNothing().returning({ id: V.feedbackId });
      if (!added.length) await tx.delete(V).where(and(eq(V.feedbackId, id), eq(V.userId, userId)));
      const [updated] = await tx
        .update(F)
        .set({ votes: sql`(SELECT count(*)::int FROM ${V} WHERE ${V.feedbackId} = ${id})` })
        .where(eq(F.id, id))
        .returning({ votes: F.votes });
      return { voted: added.length > 0, votes: updated?.votes ?? 0 };
    });
  }

  /** The user's own items (in any review state, without staff-only fields), their votes and the e-mail switch. */
  async me(userId: string) {
    const [user] = await this.db.select({ feedbackEmails: schema.users.feedbackEmails }).from(schema.users).where(eq(schema.users.id, userId));
    if (!user) throw new NotFoundException("User not found");
    const [items, votes] = await Promise.all([
      this.db
        .select({ id: F.id, kind: F.kind, subject: F.subject, status: F.status, review: F.review, adminNote: F.adminNote, createdAt: F.createdAt })
        .from(F)
        .where(eq(F.userId, userId))
        .orderBy(desc(F.createdAt))
        .limit(50),
      this.db.select({ id: V.feedbackId }).from(V).where(eq(V.userId, userId)).limit(1000),
    ]);
    return { emails: user.feedbackEmails, items, votedIds: votes.map((v) => v.id) };
  }

  async setEmails(userId: string, enabled: boolean) {
    await this.db.update(schema.users).set({ feedbackEmails: enabled }).where(eq(schema.users.id, userId));
    return { emails: enabled };
  }

  // --- Platform admin ------------------------------------------------------

  listAdmin(review?: schema.FeedbackReview) {
    return this.db
      .select({
        id: F.id,
        kind: F.kind,
        subject: F.subject,
        body: F.body,
        pageUrl: F.pageUrl,
        email: F.email,
        locale: F.locale,
        status: F.status,
        review: F.review,
        votes: F.votes,
        adminNote: F.adminNote,
        statusChangedAt: F.statusChangedAt,
        mailedStatus: F.mailedStatus,
        createdAt: F.createdAt,
      })
      .from(F)
      .where(review ? eq(F.review, review) : undefined)
      .orderBy(desc(F.createdAt))
      .limit(500);
  }

  async review(id: string, review: schema.FeedbackReview) {
    const [row] = await this.db.update(F).set({ review, updatedAt: new Date() }).where(eq(F.id, id)).returning({ id: F.id, review: F.review });
    if (!row) throw new NotFoundException("Item not found");
    return row;
  }

  /**
   * Status and the public note. Moving to planned, done or declined e-mails
   * the author once per status; enqueue_feedback_status_email re-checks
   * the opt-out, the verified address and that it was not mailed before.
   */
  async setStatus(id: string, status: schema.FeedbackStatus, note: string | null | undefined) {
    const [current] = await this.db.select({ status: F.status }).from(F).where(eq(F.id, id));
    if (!current) throw new NotFoundException("Item not found");
    const changed = current.status !== status;
    const [row] = await this.db
      .update(F)
      .set({
        status,
        ...(note !== undefined && { adminNote: note || null }),
        ...(changed && { statusChangedAt: new Date() }),
        updatedAt: new Date(),
      })
      .where(eq(F.id, id))
      .returning();
    const mailed = changed && isMailStatus(status) ? await this.mailStatus(row!).catch((error) => this.logMailError(error)) : false;
    return { id: row!.id, status: row!.status, adminNote: row!.adminNote, mailed: Boolean(mailed) };
  }

  private logMailError(error: unknown) {
    this.logger.warn(`Feedback status e-mail not queued: ${(error as Error).message}`);
    return false;
  }

  private async mailStatus(row: typeof F.$inferSelect): Promise<boolean> {
    if (!row.userId || !isMailStatus(row.status)) return false;
    const secret = unsubscribeSecret();
    if (!secret) throw new BadRequestException("unsubscribe_unavailable");
    const locale = emailLocaleOf(row.locale);
    const token = signFeedbackUnsubscribeToken(row.userId, secret);
    // Bug reports and items still in review are not on the board, so no link for them.
    const boardUrl = isPublic(row) ? appUrlOf(siteUrl(), locale, "/feedback") : null;
    const mail = renderFeedbackStatusEmail({
      locale,
      status: row.status,
      subject: row.subject,
      note: row.adminNote,
      boardUrl,
      unsubscribeUrl: unsubscribePageUrl(token, locale),
    });
    const [res] = await this.dbService.sql<{ id: string | null }[]>`
      SELECT enqueue_feedback_status_email(${row.id}, ${row.status}, ${mail.subject}, ${mail.html}, ${mail.text},
        ${JSON.stringify(listUnsubscribeHeaders(token))}::jsonb) AS id`;
    return Boolean(res?.id);
  }

  async remove(id: string) {
    const [row] = await this.db.delete(F).where(eq(F.id, id)).returning({ id: F.id });
    if (!row) throw new NotFoundException("Item not found");
    return { deleted: true };
  }
}
