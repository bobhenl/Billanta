import { dispatchWebhooks } from "../integrations/webhooks";
import { Injectable, Logger } from "@nestjs/common";
import { and, count, desc, eq, inArray, isNull, notInArray } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type { TransactionSql } from "postgres";
import * as schema from "../../drizzle/schema";
import { DbService } from "../db/db.service";
import { drizzleTx } from "../db/drizzle-tx";
import { planAllows } from "../billing/plan-access";
import { loadPlanSummary } from "../billing/plan.guard";
import { appUrlOf, emailLocaleOf, type EmailLocale } from "../email/email-render";
import { EmailOutboxService } from "../email/email-outbox.service";
import { emailTypesView, type EmailTypeInfo } from "../email/email-types";
import { EmailService, type BillingNoticeDetail, type EmailAttachment } from "../email/email.service";
import {
  NOTIFICATION_EVENTS,
  eventsHiddenFor,
  mergeNotificationPrefs,
  notificationPrefsOf,
  type NotificationEvent,
  type NotificationPrefsPatch,
} from "./notification-prefs";
import type { EmailPrefsPatch } from "./email-prefs.schema";

type TenantDb = PostgresJsDatabase<typeof schema>;

/** The signed-in member reading their bell: `req.user` has all three. */
export interface NotificationViewer {
  id: string;
  role?: string;
  permissions?: unknown;
}

/** Members who get an event: they can see the linked record and their role reads its area. */
export function recipientsOf<T extends { userId: string; role: string | null; permissions: unknown }>(
  members: T[],
  kind: NotificationEvent,
  notSeeing: ReadonlySet<string>,
): T[] {
  return members.filter((m) => !notSeeing.has(m.userId) && !eventsHiddenFor(m.role, m.permissions).includes(kind));
}

const hiddenKinds = (viewer: NotificationViewer) => {
  const hidden = eventsHiddenFor(viewer.role, viewer.permissions);
  return hidden.length ? [notInArray(schema.notifications.kind, hidden)] : [];
};

/** A link to one client, invoice or expense, which some members may not be allowed to see. */
export const linksToRecord = (link: string | null | undefined): link is string =>
  !!link && /^\/(invoices|contacts|expenses)\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.test(link);

/**
 * The members who can't see the record a notification links to (a private
 * client or invoice, a member limited to their own clients). They get
 * neither the bell entry nor the e-mail, which would name it. Asked of the
 * database as each member in turn (app_link_hidden in rls-policies.sql),
 * so the answer is exactly what their own requests would see.
 */
export async function membersNotSeeing(tx: TransactionSql, userIds: string[], link: string | null | undefined): Promise<Set<string>> {
  const hidden = new Set<string>();
  if (!linksToRecord(link)) return hidden;
  try {
    for (const userId of userIds) {
      await tx`SELECT set_config('app.current_user_id', ${userId}, true)`;
      const [row] = await tx<{ hidden: boolean }[]>`SELECT app_link_hidden(${link}) AS hidden`;
      if (row?.hidden) hidden.add(userId);
    }
  } finally {
    await tx`SELECT set_config('app.current_user_id', '', true)`;
  }
  return hidden;
}

async function tenantEmailLocale(db: TenantDb, tenantId: string): Promise<EmailLocale> {
  const [t] = await db.select({ locale: schema.tenants.defaultLocale }).from(schema.tenants).where(eq(schema.tenants.id, tenantId));
  return emailLocaleOf(t?.locale);
}

export interface NotificationPayload {
  title: string;
  body?: string | null;
  /** App path without locale, e.g. `/invoices/<id>`. */
  link?: string | null;
}

/** A notification worded for the company's stored locale: Czech, Slovak or English (any other locale). */
export function notificationPayloadFor(
  message: NotificationPayload | ((locale: EmailLocale) => NotificationPayload),
  storedLocale: string | null | undefined,
): NotificationPayload {
  return typeof message === "function" ? message(emailLocaleOf(storedLocale)) : message;
}

/**
 * Member notifications (Settings → Notifikace): the bell in the header, an
 * optional browser popup, and/or an email — per event, per member.
 * `notify` is fire-and-forget: a failing notification never breaks the
 * action that triggered it.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly dbService: DbService,
    private readonly emailService: EmailService,
    private readonly outbox: EmailOutboxService,
  ) {}

  /** A function payload is worded in the company's language (cs / sk / en, emailLocaleOf), like notifySecurity. */
  notify(tenantId: string, kind: NotificationEvent, payload: NotificationPayload | ((locale: EmailLocale) => NotificationPayload)): void {
    void this.deliver(tenantId, kind, payload).catch((err) =>
      this.logger.warn(`Notification ${kind} for tenant ${tenantId} failed: ${err instanceof Error ? err.message : err}`),
    );
  }

  /**
   * Writes the in-app rows and queues the e-mails (batched per member and
   * held over their quiet hours by the outbox); returns how many were made.
   */
  async deliver(tenantId: string, kind: NotificationEvent, message: NotificationPayload | ((locale: EmailLocale) => NotificationPayload)): Promise<number> {
    const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3100").replace(/\/$/, "");
    let emails = 0;
    let inApp = 0;
    let hooks: { webhooks: unknown; company: string; locale: string | null } | undefined;
    let webhooksOn = false;
    let payload!: NotificationPayload;
    await this.dbService.sql.begin(async (tx) => {
      await tx`SELECT set_config('app.current_tenant_id', ${tenantId}, true)`;
      const db = drizzleTx(tx, schema);
      const members = await db
        .select({
          userId: schema.tenantMemberships.userId,
          prefs: schema.tenantMemberships.notificationPrefs,
          role: schema.tenantMemberships.role,
          permissions: schema.tenantMemberships.permissions,
          email: schema.users.email,
        })
        .from(schema.tenantMemberships)
        .innerJoin(schema.users, eq(schema.users.id, schema.tenantMemberships.userId))
        .where(eq(schema.tenantMemberships.tenantId, tenantId));
      [hooks] = await db
        .select({ webhooks: schema.tenants.webhooks, company: schema.tenants.companyName, locale: schema.tenants.defaultLocale })
        .from(schema.tenants)
        .where(eq(schema.tenants.id, tenantId));
      payload = notificationPayloadFor(message, hooks?.locale);
      const notSeeing = await membersNotSeeing(tx, members.map((m) => m.userId), payload.link);
      // Webhooks fire on Start and up; a downgraded company keeps them stored.
      const plan = await loadPlanSummary(db, tenantId);
      webhooksOn = !plan || planAllows(plan, "webhooks");
      const rows: (typeof schema.notifications.$inferInsert)[] = [];
      for (const m of recipientsOf(members, kind, notSeeing)) {
        const prefs = notificationPrefsOf(m.prefs, m.role);
        const channels = prefs.events[kind];
        if (channels.app) {
          rows.push({
            tenantId,
            userId: m.userId,
            kind,
            title: payload.title.slice(0, 200),
            body: payload.body ?? null,
            link: payload.link?.slice(0, 300) ?? null,
          });
        }
        if (channels.email && m.email) {
          await this.outbox.enqueueNotification(
            {
              userId: m.userId,
              to: m.email,
              kind,
              title: payload.title,
              body: payload.body,
              url: payload.link ? appUrlOf(siteUrl, emailLocaleOf(hooks?.locale), payload.link) : null,
              quietHours: prefs.quietHours,
              locale: emailLocaleOf(hooks?.locale),
            },
            { tenantId, db },
          );
          emails++;
        }
      }
      if (rows.length) await db.insert(schema.notifications).values(rows);
      inApp = rows.length;
    });
    let hooked = 0;
    if (hooks && webhooksOn) {
      hooked = await dispatchWebhooks(hooks.webhooks, kind, payload, { company: hooks.company, siteUrl }).catch((err) => {
        this.logger.warn(`Webhook dispatch failed: ${err instanceof Error ? err.message : err}`);
        return 0;
      });
    }
    return inApp + emails + hooked;
  }

  /**
   * Security alerts (e.g. the payout bank account changed): every member gets
   * the bell entry and an email regardless of their notification preferences,
   * and no webhooks fire. Fire-and-forget like `notify`. A function payload
   * is worded in the company's language once that is known.
   */
  notifySecurity(tenantId: string, payload: NotificationPayload | ((locale: EmailLocale) => NotificationPayload)): void {
    void this.deliverSecurity(tenantId, payload).catch((err) =>
      this.logger.warn(`Security alert for tenant ${tenantId} failed: ${err instanceof Error ? err.message : err}`),
    );
  }

  async deliverSecurity(tenantId: string, message: NotificationPayload | ((locale: EmailLocale) => NotificationPayload)): Promise<number> {
    const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3100").replace(/\/$/, "");
    let members: { userId: string; email: string | null }[] = [];
    let payload!: NotificationPayload;
    await this.dbService.sql.begin(async (tx) => {
      await tx`SELECT set_config('app.current_tenant_id', ${tenantId}, true)`;
      const db = drizzleTx(tx, schema);
      const locale = await tenantEmailLocale(db, tenantId);
      payload = typeof message === "function" ? message(locale) : message;
      members = await db
        .select({ userId: schema.tenantMemberships.userId, email: schema.users.email })
        .from(schema.tenantMemberships)
        .innerJoin(schema.users, eq(schema.users.id, schema.tenantMemberships.userId))
        .where(eq(schema.tenantMemberships.tenantId, tenantId));
      for (const m of members) {
        if (!m.email) continue;
        await this.emailService.sendSecurityAlertEmail(
          {
            to: m.email,
            title: payload.title,
            body: payload.body,
            url: payload.link ? appUrlOf(siteUrl, locale, payload.link) : null,
            lang: locale,
          },
          { tenantId, db, userId: m.userId },
        );
      }
      if (members.length) {
        await db.insert(schema.notifications).values(
          members.map((m) => ({
            tenantId,
            userId: m.userId,
            kind: "security_alert",
            title: payload.title.slice(0, 200),
            body: payload.body ?? null,
            link: payload.link?.slice(0, 300) ?? null,
          })),
        );
      }
    });
    return members.length;
  }

  /**
   * Billing notices (trial ending, plan paid): the bell for owners and admins,
   * who are the ones who can pay, plus a transactional e-mail via the outbox.
   * Not tied to notification preferences, like security alerts.
   */
  async deliverBilling(
    tenantId: string,
    payload: NotificationPayload,
    email: { lang?: string; details?: BillingNoticeDetail[]; attachments?: EmailAttachment[]; idempotencyKey?: string } = {},
  ): Promise<number> {
    const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3100").replace(/\/$/, "");
    let members: { userId: string; email: string | null }[] = [];
    await this.dbService.sql.begin(async (tx) => {
      await tx`SELECT set_config('app.current_tenant_id', ${tenantId}, true)`;
      const db = drizzleTx(tx, schema);
      // The notices are worded in the company's language by their callers; the button and link follow it.
      const locale = email.lang ? emailLocaleOf(email.lang) : await tenantEmailLocale(db, tenantId);
      members = await db
        .select({ userId: schema.tenantMemberships.userId, email: schema.users.email })
        .from(schema.tenantMemberships)
        .innerJoin(schema.users, eq(schema.users.id, schema.tenantMemberships.userId))
        .where(and(eq(schema.tenantMemberships.tenantId, tenantId), inArray(schema.tenantMemberships.role, ["owner", "admin"])));
      for (const m of members) {
        if (!m.email) continue;
        await this.emailService.sendBillingNoticeEmail(
          {
            to: m.email,
            title: payload.title,
            body: payload.body,
            url: payload.link ? appUrlOf(siteUrl, locale, payload.link) : null,
            lang: locale,
            details: email.details,
            attachments: email.attachments,
          },
          // Per member, so a re-run of the same reminder queues nothing twice.
          { tenantId, db, userId: m.userId, ...(email.idempotencyKey ? { idempotencyKey: `${email.idempotencyKey}:${m.userId}` } : {}) },
        );
      }
      if (members.length) {
        await db.insert(schema.notifications).values(
          members.map((m) => ({
            tenantId,
            userId: m.userId,
            kind: "billing",
            title: payload.title.slice(0, 200),
            body: payload.body ?? null,
            link: payload.link?.slice(0, 300) ?? null,
          })),
        );
      }
    });
    return members.length;
  }

  /**
   * The member's own rows, minus events of areas their role has lost access
   * to since (delivery already skips them, this covers older rows).
   */
  listQuery(db: TenantDb, viewer: NotificationViewer, limit = 30) {
    return db
      .select()
      .from(schema.notifications)
      .where(and(eq(schema.notifications.userId, viewer.id), ...hiddenKinds(viewer)))
      .orderBy(desc(schema.notifications.createdAt))
      .limit(Math.min(Math.max(limit, 1), 100));
  }

  async list(db: TenantDb, viewer: NotificationViewer, limit = 30) {
    return this.listQuery(db, viewer, limit);
  }

  async unreadCount(db: TenantDb, viewer: NotificationViewer) {
    const [{ n }] = await db
      .select({ n: count() })
      .from(schema.notifications)
      .where(and(eq(schema.notifications.userId, viewer.id), isNull(schema.notifications.readAt), ...hiddenKinds(viewer)));
    return { unread: n };
  }

  /** One notification, or all unread ones when `id` is omitted. */
  async markRead(db: TenantDb, userId: string, id?: string) {
    await db
      .update(schema.notifications)
      .set({ readAt: new Date() })
      .where(
        and(
          eq(schema.notifications.userId, userId),
          isNull(schema.notifications.readAt),
          ...(id ? [eq(schema.notifications.id, id)] : []),
        ),
      );
    return { ok: true };
  }

  async getPrefs(db: TenantDb, tenantId: string, userId: string) {
    return (await this.storedPrefs(db, tenantId, userId)).prefs;
  }

  /** The member's prefs with defaults, and their role (some defaults depend on it). */
  private async storedPrefs(db: TenantDb, tenantId: string, userId: string) {
    const [m] = await db
      .select({ prefs: schema.tenantMemberships.notificationPrefs, role: schema.tenantMemberships.role })
      .from(schema.tenantMemberships)
      .where(and(eq(schema.tenantMemberships.tenantId, tenantId), eq(schema.tenantMemberships.userId, userId)))
      .limit(1);
    return { prefs: notificationPrefsOf(m?.prefs, m?.role), role: m?.role ?? null };
  }

  /** Settings → E-mailová upozornění: every e-mail type with its switch, the digest and quiet hours. */
  async getEmailPrefs(db: TenantDb, tenantId: string, userId: string) {
    return emailPrefsView(await this.getPrefs(db, tenantId, userId));
  }

  async setEmailPrefs(db: TenantDb, tenantId: string, userId: string, patch: EmailPrefsPatch) {
    const events: NonNullable<NotificationPrefsPatch["events"]> = {};
    let weeklyDigest = patch.weekly_digest;
    for (const [type, on] of Object.entries(patch.types ?? {})) {
      if (type === "weekly_digest") weeklyDigest = on;
      else if ((NOTIFICATION_EVENTS as readonly string[]).includes(type)) events[type as NotificationEvent] = { email: on };
      // Locked types (security, invitations, mail to customers) are ignored: they can't be switched off.
    }
    const next = await this.setPrefs(db, tenantId, userId, {
      events,
      ...(weeklyDigest === undefined ? {} : { weekly_digest: weeklyDigest }),
      ...(patch.quiet_hours ? { quiet_hours: patch.quiet_hours } : {}),
    });
    return emailPrefsView(next);
  }

  async setPrefs(db: TenantDb, tenantId: string, userId: string, patch: NotificationPrefsPatch) {
    const { prefs, role } = await this.storedPrefs(db, tenantId, userId);
    const next = mergeNotificationPrefs(prefs, patch, role);
    await db
      .update(schema.tenantMemberships)
      .set({ notificationPrefs: next })
      .where(and(eq(schema.tenantMemberships.tenantId, tenantId), eq(schema.tenantMemberships.userId, userId)));
    return next;
  }
}

function emailPrefsView(prefs: ReturnType<typeof notificationPrefsOf>): {
  types: (EmailTypeInfo & { enabled: boolean })[];
  weeklyDigest: boolean;
  quietHours: ReturnType<typeof notificationPrefsOf>["quietHours"];
} {
  return { types: emailTypesView(prefs), weeklyDigest: prefs.weeklyDigest, quietHours: prefs.quietHours };
}
