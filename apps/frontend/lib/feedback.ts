const BACKEND_URL = (process.env.BACKEND_URL ?? 'http://localhost:3000').replace(/\/$/, '');

export const FEEDBACK_KINDS = ['idea', 'bug', 'other'] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];
export const FEEDBACK_STATUSES = ['open', 'planned', 'done', 'declined'] as const;
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];
export type FeedbackReview = 'pending' | 'approved' | 'rejected';

/** Limits of the backend's submitFeedbackSchema. */
export const FEEDBACK_SUBJECT = { min: 4, max: 120 };
export const FEEDBACK_BODY = { min: 10, max: 4000 };

/** Voting stays open while an item is open or planned. */
export const isVotable = (status: FeedbackStatus) => status === 'open' || status === 'planned';

export const FEEDBACK_STATUS_TONE: Record<FeedbackStatus, string> = {
  open: 'bg-muted text-muted-foreground',
  planned: 'bg-primary/10 text-primary',
  done: 'bg-success/15 text-success',
  declined: 'bg-destructive/10 text-destructive'
};

/** An item on the public board: the backend's PUBLIC_FIELDS and nothing else. */
export interface PublicFeedbackItem {
  id: string;
  kind: FeedbackKind;
  subject: string;
  body: string;
  status: FeedbackStatus;
  votes: number;
  adminNote: string | null;
  statusChangedAt: string | null;
  createdAt: string;
}

/** `GET /v1/me/feedback`. */
export interface MyFeedback {
  emails: boolean;
  items: { id: string; kind: FeedbackKind; subject: string; status: FeedbackStatus; review: FeedbackReview; adminNote: string | null; createdAt: string }[];
  votedIds: string[];
}

/** A row of `GET /v1/admin/feedback`. */
export interface AdminFeedbackItem extends PublicFeedbackItem {
  pageUrl: string | null;
  email: string;
  locale: string;
  review: FeedbackReview;
  mailedStatus: string | null;
}

/**
 * The public board, by votes, shared for a minute. An unreachable backend
 * shows an empty board rather than an error page.
 */
export async function fetchPublicFeedback(): Promise<PublicFeedbackItem[]> {
  try {
    const res = await fetch(`${BACKEND_URL}/api/v1/public/feedback?sort=votes`, { next: { revalidate: 60 }, signal: AbortSignal.timeout(3000) });
    return res.ok ? ((await res.json()) as PublicFeedbackItem[]) : [];
  } catch {
    return [];
  }
}
