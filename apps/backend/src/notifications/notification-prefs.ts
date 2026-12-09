import { z } from "zod";
import { effectivePermissions, type PermissionArea } from "../tenancy/permissions";

/**
 * Settings → Notifikace: which events reach a member and how. Stored per
 * member as `tenant_memberships.notification_prefs` (jsonb):
 * `{ events: { invoice_paid: { app: true, email: true }, … }, browserPopups: true,
 *   weeklyDigest: false, quietHours: { enabled: true, start: "21:00", end: "07:00", timeZone: "Europe/Prague" } }`.
 * "app" = the bell in the header (and a browser popup when allowed). The
 * e-mail half of each event, the weekly digest and quiet hours are also
 * edited on Settings → E-mailová upozornění (src/email/email-types.ts).
 */
export const NOTIFICATION_EVENTS = [
  "invoice_paid",
  "invoice_viewed",
  "invoice_overdue",
  "reminder_sent",
  "invoice_sent",
  "draft_ready",
  "bank_import",
  "member_joined",
  "quote_response",
  "buyer_details",
  // A visitor's message from the public profile ("Kontaktovat"). In-app only
  // unless the member opts into e-mail; nothing is ever sent to the visitor.
  "profile_message",
  // PSD2 bank access about to run out (a week ahead, on the last day) or gone.
  // E-mail on by default: missing it silently stops payment matching.
  "bank_consent",
  // A VAT return, control statement or EC sales list is due in a few days
  // (src/exports/vat-filing-reminders.cron.ts).
  "vat_filing_due",
] as const;
export type NotificationEvent = (typeof NOTIFICATION_EVENTS)[number];

/**
 * The area a member needs at least "read" in to get an event, like the
 * change history (src/audit/audit-visibility.ts): no invoice news for a
 * member without invoices, no bank imports without bank access. Null: anyone.
 */
export const NOTIFICATION_AREAS: Record<NotificationEvent, PermissionArea | null> = {
  invoice_paid: "invoices",
  invoice_viewed: "invoices",
  invoice_overdue: "invoices",
  reminder_sent: "invoices",
  invoice_sent: "invoices",
  draft_ready: "invoices",
  bank_import: "bank",
  member_joined: null,
  quote_response: "invoices",
  buyer_details: "invoices",
  profile_message: null,
  bank_consent: "bank",
  vat_filing_due: "reports",
};

/** Events the member's role has no access to. */
export function eventsHiddenFor(role: string | null | undefined, overrides?: unknown): NotificationEvent[] {
  const levels = effectivePermissions(role ?? "", overrides);
  return NOTIFICATION_EVENTS.filter((e) => {
    const area = NOTIFICATION_AREAS[e];
    return area !== null && levels[area] === "none";
  });
}
export const NOTIFICATION_CHANNELS = ["app", "email"] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

const EMAIL_ON_BY_DEFAULT: ReadonlySet<NotificationEvent> = new Set([
  "invoice_paid",
  "draft_ready",
  "quote_response",
  "buyer_details",
  "bank_consent",
]);

/**
 * Filing reminders e-mail the people who file by default; a viewer can turn
 * them on. Without a role the event stays off, so a caller that doesn't know
 * the role never switches it on for someone by accident.
 */
const FILING_ROLES: ReadonlySet<string> = new Set(["owner", "admin", "accountant"]);

function emailByDefault(event: NotificationEvent, role: string | null | undefined): boolean {
  if (event === "vat_filing_due") return !!role && FILING_ROLES.has(role);
  return EMAIL_ON_BY_DEFAULT.has(event);
}

export interface QuietHours {
  enabled: boolean;
  /** "HH:MM", local time in `timeZone`. */
  start: string;
  end: string;
  timeZone: string;
}

export const DEFAULT_QUIET_HOURS: QuietHours = { enabled: true, start: "21:00", end: "07:00", timeZone: "Europe/Prague" };

export interface NotificationPrefs {
  events: Record<NotificationEvent, Record<NotificationChannel, boolean>>;
  browserPopups: boolean;
  /** Monday-morning summary e-mail; opt-in. */
  weeklyDigest: boolean;
  /** Non-urgent e-mail waits until these end. */
  quietHours: QuietHours;
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function quietHoursOf(stored: unknown): QuietHours {
  const q = (stored ?? {}) as Partial<Record<keyof QuietHours, unknown>>;
  return {
    enabled: typeof q.enabled === "boolean" ? q.enabled : DEFAULT_QUIET_HOURS.enabled,
    start: typeof q.start === "string" && HHMM.test(q.start) ? q.start : DEFAULT_QUIET_HOURS.start,
    end: typeof q.end === "string" && HHMM.test(q.end) ? q.end : DEFAULT_QUIET_HOURS.end,
    timeZone: typeof q.timeZone === "string" && isTimeZone(q.timeZone) ? q.timeZone : DEFAULT_QUIET_HOURS.timeZone,
  };
}

const channelSchema = z.object({ app: z.boolean().optional(), email: z.boolean().optional() });
export const notificationPrefsSchema = z.object({
  events: z
    .object(
      Object.fromEntries(NOTIFICATION_EVENTS.map((e) => [e, channelSchema.optional()])) as Record<
        NotificationEvent,
        z.ZodOptional<typeof channelSchema>
      >,
    )
    .optional(),
  browser_popups: z.boolean().optional(),
  weekly_digest: z.boolean().optional(),
  quiet_hours: z
    .object({
      enabled: z.boolean().optional(),
      start: z.string().regex(HHMM).optional(),
      end: z.string().regex(HHMM).optional(),
      time_zone: z.string().max(64).refine(isTimeZone, "invalid_time_zone").optional(),
    })
    .optional(),
});
export type NotificationPrefsPatch = z.infer<typeof notificationPrefsSchema>;

/**
 * Stored prefs with defaults filled in (in-app on for everything, email for
 * payments and AI drafts, filing reminders by `role`). Pass the member's role
 * wherever prefs are written back: the merge stores the filled-in defaults.
 */
export function notificationPrefsOf(stored: unknown, role?: string | null): NotificationPrefs {
  const s = (stored ?? {}) as {
    events?: Record<string, Partial<Record<NotificationChannel, unknown>> | undefined>;
    browserPopups?: unknown;
    weeklyDigest?: unknown;
    quietHours?: unknown;
  };
  const events = Object.fromEntries(
    NOTIFICATION_EVENTS.map((e) => {
      const c = s.events?.[e] ?? {};
      return [
        e,
        {
          app: typeof c.app === "boolean" ? c.app : true,
          email: typeof c.email === "boolean" ? c.email : emailByDefault(e, role),
        },
      ];
    }),
  ) as NotificationPrefs["events"];
  return {
    events,
    browserPopups: typeof s.browserPopups === "boolean" ? s.browserPopups : true,
    weeklyDigest: typeof s.weeklyDigest === "boolean" ? s.weeklyDigest : false,
    quietHours: quietHoursOf(s.quietHours),
  };
}

export function mergeNotificationPrefs(current: unknown, patch: NotificationPrefsPatch, role?: string | null): NotificationPrefs {
  const base = notificationPrefsOf(current, role);
  for (const e of NOTIFICATION_EVENTS) {
    const p = patch.events?.[e];
    if (!p) continue;
    if (typeof p.app === "boolean") base.events[e].app = p.app;
    if (typeof p.email === "boolean") base.events[e].email = p.email;
  }
  if (typeof patch.browser_popups === "boolean") base.browserPopups = patch.browser_popups;
  if (typeof patch.weekly_digest === "boolean") base.weeklyDigest = patch.weekly_digest;
  const q = patch.quiet_hours;
  if (q) {
    base.quietHours = quietHoursOf({
      enabled: q.enabled ?? base.quietHours.enabled,
      start: q.start ?? base.quietHours.start,
      end: q.end ?? base.quietHours.end,
      timeZone: q.time_zone ?? base.quietHours.timeZone,
    });
  }
  return base;
}
