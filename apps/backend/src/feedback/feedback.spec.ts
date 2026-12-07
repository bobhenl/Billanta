import { readFileSync } from "node:fs";
import { join } from "node:path";
import { GUARDS_METADATA } from "@nestjs/common/constants";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it, vi } from "vitest";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import type { DbService } from "../db/db.service";
import { HiddenPlatformAdminGuard } from "../partners/platform-admin.guard";
import type { TenantScopedRequest } from "../tenancy/tenant-context.middleware";
import { renderFeedbackStatusEmail, signFeedbackUnsubscribeToken, verifyFeedbackUnsubscribeToken } from "./feedback-email";
import { isPublic, PUBLIC_FIELDS, publicRow, safePath, submitFeedbackSchema } from "./feedback-public";
import { AdminFeedbackController, MeFeedbackController, PublicFeedbackController } from "./feedback.controller";
import { FeedbackService } from "./feedback.service";
import { signNewsletterUnsubscribeToken, verifyNewsletterUnsubscribeToken } from "../newsletter/newsletter-token";

const dialect = new PgDialect();

/** A row as the database might hand it back if someone widened a select: every private field filled in. */
const leakyRow = {
  id: "11111111-1111-4111-8111-111111111111",
  kind: "idea",
  subject: "Dark mode PDF",
  body: "Please add a dark PDF.",
  status: "planned",
  votes: 3,
  adminNote: "On it",
  statusChangedAt: new Date("2026-12-01T10:00:00Z"),
  createdAt: new Date("2026-11-30T10:00:00Z"),
  email: "author@example.com",
  userId: "22222222-2222-4222-8222-222222222222",
  pageUrl: "/cs/invoices/abc?token=secret",
  review: "approved",
  mailedStatus: "planned",
  locale: "cs",
};

/**
 * A drizzle-like chain that records the selected columns and every WHERE,
 * and resolves to `rows` however the query ends.
 */
function fakeDb(rows: unknown[]) {
  const selects: Record<string, unknown>[] = [];
  const wheres: (SQL | undefined)[] = [];
  const chain: Record<string, unknown> = {};
  for (const m of ["from", "orderBy", "limit", "groupBy"]) chain[m] = () => chain;
  chain.where = (w: SQL | undefined) => {
    wheres.push(w);
    return chain;
  };
  chain.then = (ok: (v: unknown) => unknown, fail: (e: unknown) => unknown) => Promise.resolve(rows).then(ok, fail);
  const db = {
    select: (cols: Record<string, unknown>) => {
      selects.push(cols);
      return chain;
    },
  };
  return { service: new FeedbackService({ db } as unknown as DbService), selects, wheres };
}

const whereSql = (w: SQL | undefined) => {
  const q = dialect.sqlToQuery(w!);
  return { sql: q.sql, params: q.params };
};

describe("public feedback reads", () => {
  it("select only the public columns", async () => {
    const { service, selects } = fakeDb([leakyRow]);
    await service.listPublic({ sort: "votes" });
    await service.roadmap();
    for (const cols of selects) expect(Object.keys(cols).sort()).toEqual([...PUBLIC_FIELDS].sort());
  });

  it("never return private fields, even if the row carries them", async () => {
    const { service } = fakeDb([leakyRow]);
    const [item] = await service.listPublic({ sort: "new" });
    const road = await service.roadmap();
    for (const row of [item!, ...road.planned]) {
      expect(Object.keys(row).sort()).toEqual([...PUBLIC_FIELDS].sort());
      expect(JSON.stringify(row)).not.toMatch(/author@example\.com|22222222|token=secret|mailedStatus|review/);
    }
  });

  it("filter to approved items that are not bug reports", async () => {
    const { service, wheres } = fakeDb([]);
    await service.listPublic({ sort: "votes", status: "open" });
    await service.roadmap();
    await service.counts();
    expect(wheres).toHaveLength(3);
    for (const w of wheres) {
      const { sql, params } = whereSql(w);
      expect(sql).toMatch(/"feedback"\."review" = \$\d+/);
      expect(sql).toMatch(/"feedback"\."kind" <> \$\d+/);
      expect(params).toContain("approved");
      expect(params).toContain("bug");
    }
  });
});

describe("feedback privacy rules", () => {
  it("publicRow copies the public fields only", () => {
    const out = publicRow(leakyRow);
    expect(out).toEqual({
      id: leakyRow.id,
      kind: "idea",
      subject: "Dark mode PDF",
      body: "Please add a dark PDF.",
      status: "planned",
      votes: 3,
      adminNote: "On it",
      statusChangedAt: leakyRow.statusChangedAt,
      createdAt: leakyRow.createdAt,
    });
  });

  it("keeps pending, rejected and bug items off the board", () => {
    expect(isPublic({ review: "approved", kind: "idea" })).toBe(true);
    expect(isPublic({ review: "approved", kind: "other" })).toBe(true);
    expect(isPublic({ review: "approved", kind: "bug" })).toBe(false);
    expect(isPublic({ review: "pending", kind: "idea" })).toBe(false);
    expect(isPublic({ review: "rejected", kind: "idea" })).toBe(false);
  });

  it("stores the page as a same-site path only", () => {
    expect(safePath("https://billanta.cz/cs/invoices?x=1")).toBe("/cs/invoices");
    expect(safePath("/cs/settings")).toBe("/cs/settings");
    expect(safePath("//evil.example/x")).toBeNull();
    expect(safePath("javascript:alert(1)")).toBeNull();
    expect(safePath("/a\nb")).toBeNull();
    expect(safePath(undefined)).toBeNull();
  });

  it("validates the submitted text", () => {
    expect(submitFeedbackSchema.safeParse({ kind: "idea", subject: "abc", body: "long enough body" }).success).toBe(false);
    expect(submitFeedbackSchema.safeParse({ kind: "idea", subject: "abcd", body: "too short" }).success).toBe(false);
    expect(submitFeedbackSchema.safeParse({ kind: "wish", subject: "abcd", body: "long enough body" }).success).toBe(false);
    expect(submitFeedbackSchema.parse({ kind: "bug", subject: " abcd ", body: "long enough body" })).toMatchObject({ subject: "abcd", locale: "cs" });
  });

  it("guards: the board is open, everything else needs a sign-in, moderation a platform admin", () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, PublicFeedbackController) ?? []).toEqual([]);
    expect(Reflect.getMetadata(GUARDS_METADATA, MeFeedbackController)).toEqual([JwtAuthGuard]);
    expect(Reflect.getMetadata(GUARDS_METADATA, AdminFeedbackController)).toEqual([JwtAuthGuard, HiddenPlatformAdminGuard]);
  });
});

describe("feedback status e-mail", () => {
  const sql = readFileSync(join(__dirname, "../../drizzle/migrations/0133_feedback.sql"), "utf8").replace(/\s+/g, " ");

  it("is queued only by the definer function, which re-checks everything", () => {
    expect(sql).toMatch(/SECURITY DEFINER SET search_path = public/);
    expect(sql).toMatch(/IF p_status NOT IN \('planned', 'done', 'declined'\) THEN RETURN NULL/);
    expect(sql).toMatch(/AND f\.status = p_status AND f\.mailed_status IS DISTINCT FROM p_status/);
    expect(sql).toMatch(/AND \(u\.email_verified IS NOT NULL OR EXISTS/);
    expect(sql).toMatch(/AND u\.feedback_emails/);
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION enqueue_feedback_status_email\([^)]*\) FROM PUBLIC/);
  });

  it("has an unsubscribe token that no other kind accepts", () => {
    const secret = "s".repeat(32);
    const user = "22222222-2222-4222-8222-222222222222";
    const token = signFeedbackUnsubscribeToken(user, secret);
    expect(verifyFeedbackUnsubscribeToken(token, secret)).toBe(user);
    expect(verifyFeedbackUnsubscribeToken(token, "other-secret")).toBeNull();
    expect(verifyNewsletterUnsubscribeToken(token, secret)).toBeNull();
    expect(verifyFeedbackUnsubscribeToken(signNewsletterUnsubscribeToken(user, secret), secret)).toBeNull();
  });

  it("escapes the subject and note and links the unsubscribe page", () => {
    const mail = renderFeedbackStatusEmail({
      locale: "sk",
      status: "done",
      subject: "<b>Export</b>",
      note: "Hotovo & nasadené",
      boardUrl: null,
      unsubscribeUrl: "https://billanta.example/sk/unsubscribe/t",
    });
    expect(mail.subject).toBe("Váš podnet je vyriešený");
    expect(mail.html).toContain("&lt;b&gt;Export&lt;/b&gt;");
    expect(mail.html).toContain("Hotovo &amp; nasadené");
    expect(mail.html).not.toContain("nástenku");
    expect(mail.text).toContain("https://billanta.example/sk/unsubscribe/t");
  });
});

describe("feedback moderation", () => {
  const req = (stepUpAt?: number) =>
    ({ user: { id: "staff-1", email: "staff@billanta.cz", stepUpAt, stepUpMethod: stepUpAt ? "totp" : undefined } }) as unknown as TenantScopedRequest;
  const ID = "00000000-0000-4000-8000-000000000001";

  it("needs a fresh step-up to approve, reject, change status or delete", async () => {
    const service = { review: vi.fn(async () => ({ id: ID })), setStatus: vi.fn(), remove: vi.fn() };
    const c = new AdminFeedbackController(service as unknown as FeedbackService);
    expect(() => c.review(req(), ID, { review: "approved" })).toThrow("step_up_required");
    expect(() => c.status(req(Date.now() - 10 * 60 * 1000), ID, { status: "planned", admin_note: null })).toThrow("step_up_required");
    expect(() => c.remove(req(), ID)).toThrow("step_up_required");
    expect(service.review).not.toHaveBeenCalled();
    expect(service.setStatus).not.toHaveBeenCalled();
    expect(service.remove).not.toHaveBeenCalled();
    await expect(c.review(req(Date.now()), ID, { review: "approved" })).resolves.toEqual({ id: ID });
  });
});
