import { z } from "zod";
import { FEEDBACK_KINDS, FEEDBACK_REVIEWS, FEEDBACK_STATUSES } from "../../drizzle/schema";

/**
 * Pure rules of the feedback board, kept apart from Nest and the DB so the
 * privacy rules have a spec of their own: what a visitor may see, and the
 * shape of what a user may send.
 */

export const SUBJECT_MIN = 4;
export const SUBJECT_MAX = 120;
export const BODY_MIN = 10;
export const BODY_MAX = 4000;

/** Statuses that e-mail the author when staff set them. */
export const MAIL_STATUSES = ["planned", "done", "declined"] as const;
export const isMailStatus = (s: string): s is (typeof MAIL_STATUSES)[number] => (MAIL_STATUSES as readonly string[]).includes(s);

/** Statuses an item can still be voted on; done and declined are closed. */
export const VOTABLE_STATUSES = ["open", "planned"] as const;

/**
 * The only columns that leave the public endpoints. No email, no user_id,
 * no page_url (it may be a path with a token in it), no review state and
 * no mailed_status.
 */
export const PUBLIC_FIELDS = ["id", "kind", "subject", "body", "status", "votes", "adminNote", "statusChangedAt", "createdAt"] as const;
export type PublicFeedback = {
  id: string;
  kind: string;
  subject: string;
  body: string;
  status: string;
  votes: number;
  adminNote: string | null;
  statusChangedAt: Date | null;
  createdAt: Date;
};

/** Copies the public fields and nothing else, whatever the row carries. */
export function publicRow(row: PublicFeedback & Record<string, unknown>): PublicFeedback {
  return Object.fromEntries(PUBLIC_FIELDS.map((k) => [k, row[k] ?? null])) as PublicFeedback;
}

/** Whether a visitor may see the item at all: approved by staff, and never a bug report. */
export function isPublic(row: { review: string; kind: string }): boolean {
  return row.review === "approved" && row.kind !== "bug";
}

/**
 * The page the author was on, as a same-site path only. A full URL from
 * another site, a protocol-relative one or anything with control
 * characters is dropped rather than stored.
 */
export function safePath(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let path = raw.trim();
  try {
    if (/^https?:\/\//i.test(path)) path = new URL(path).pathname;
  } catch {
    return null;
  }
  if (!path.startsWith("/") || path.startsWith("//") || /[\u0000-\u001f\s\\]/.test(path)) return null;
  return path.slice(0, 500);
}

export const FEEDBACK_LOCALES = ["cs", "sk", "en", "de", "pl", "uk", "hu", "ro", "fr", "es", "it", "nl", "pt"] as const;

export const submitFeedbackSchema = z.object({
  kind: z.enum(FEEDBACK_KINDS),
  subject: z.string().trim().min(SUBJECT_MIN).max(SUBJECT_MAX),
  body: z.string().trim().min(BODY_MIN).max(BODY_MAX),
  page_url: z.string().max(2000).nullish(),
  locale: z.enum(FEEDBACK_LOCALES).default("cs"),
});
export type SubmitFeedbackInput = z.infer<typeof submitFeedbackSchema>;

export const reviewFeedbackSchema = z.object({ review: z.enum(FEEDBACK_REVIEWS) });

export const statusFeedbackSchema = z.object({
  status: z.enum(FEEDBACK_STATUSES),
  /** Shown on the public board under the item; null clears it. */
  admin_note: z.string().trim().max(2000).nullish(),
});

export const feedbackEmailsSchema = z.object({ enabled: z.boolean() });

export const publicListQuerySchema = z.object({
  status: z.enum(FEEDBACK_STATUSES).optional(),
  sort: z.enum(["votes", "new"]).default("votes"),
});
