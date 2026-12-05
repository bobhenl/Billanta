import { BadRequestException, Injectable, ServiceUnavailableException } from "@nestjs/common";
import { and, eq, ne } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "../../drizzle/schema";
import { DbService } from "../db/db.service";
import { drizzleTx } from "../db/drizzle-tx";
import { mergeNotificationPrefs, notificationPrefsOf } from "../notifications/notification-prefs";
import { isUnsubscribed, unsubscribePatch } from "./email-types";
import { verifyFeedbackUnsubscribeToken } from "../feedback/feedback-email";
import { verifyNewsletterUnsubscribeToken } from "../newsletter/newsletter-token";
import { unsubscribeSecret, verifyUnsubscribeToken, type UnsubscribeClaims } from "./unsubscribe-token";

/**
 * The public unsubscribe link. The signed token names the tenant, member and
 * e-mail type, so the change runs inside that tenant's RLS context like any
 * other prefs write; nothing here can touch another tenant or member.
 *
 * Newsletter footers use the same page with their own token kind (it names a
 * subscriber of the global newsletter_subscribers table, not a member), and
 * so do feedback status e-mails (it names a user; users has no RLS).
 */
@Injectable()
export class EmailUnsubscribeService {
  constructor(private readonly dbService: DbService) {}

  private claimsOf(
    token: string,
  ): UnsubscribeClaims | { type: "newsletter"; subscriberId: string } | { type: "feedback_status"; userId: string } {
    const secret = unsubscribeSecret();
    if (!secret) throw new ServiceUnavailableException("unsubscribe_unavailable");
    const claims = verifyUnsubscribeToken(token, secret);
    if (claims) return claims;
    const subscriberId = verifyNewsletterUnsubscribeToken(token, secret);
    if (subscriberId) return { type: "newsletter", subscriberId };
    const userId = verifyFeedbackUnsubscribeToken(token, secret);
    if (userId) return { type: "feedback_status", userId };
    throw new BadRequestException("invalid_unsubscribe_link");
  }

  private inTenant<T>(tenantId: string, fn: (db: PostgresJsDatabase<typeof schema>) => Promise<T>): Promise<T> {
    return this.dbService.sql.begin(async (tx) => {
      await tx`SELECT set_config('app.current_tenant_id', ${tenantId}, true)`;
      return fn(drizzleTx(tx, schema));
    }) as Promise<T>;
  }

  /** What the page shows before the click: which e-mails, for which company, and whether they're already off. */
  async preview(token: string) {
    const claims = this.claimsOf(token);
    if (claims.type === "newsletter") {
      const [row] = await this.dbService.db
        .select({ status: schema.newsletterSubscribers.status })
        .from(schema.newsletterSubscribers)
        .where(eq(schema.newsletterSubscribers.id, claims.subscriberId))
        .limit(1);
      return { type: claims.type, companyName: null, unsubscribed: !row || row.status === "unsubscribed" };
    }
    if (claims.type === "feedback_status") {
      const [row] = await this.dbService.db
        .select({ on: schema.users.feedbackEmails })
        .from(schema.users)
        .where(eq(schema.users.id, claims.userId))
        .limit(1);
      return { type: claims.type, companyName: null, unsubscribed: !row?.on };
    }
    return this.inTenant(claims.tenantId, async (db) => {
      const [row] = await db
        .select({ prefs: schema.tenantMemberships.notificationPrefs, role: schema.tenantMemberships.role, companyName: schema.tenants.companyName })
        .from(schema.tenantMemberships)
        .innerJoin(schema.tenants, eq(schema.tenants.id, schema.tenantMemberships.tenantId))
        .where(and(eq(schema.tenantMemberships.tenantId, claims.tenantId), eq(schema.tenantMemberships.userId, claims.userId)))
        .limit(1);
      // No longer a member: nothing is sent to them from this company anyway.
      if (!row) return { type: claims.type, companyName: null, unsubscribed: true };
      return { type: claims.type, companyName: row.companyName, unsubscribed: isUnsubscribed(notificationPrefsOf(row.prefs, row.role), claims.type) };
    });
  }

  /** Turns the e-mail type off. Repeating it is harmless (mail clients may POST twice). */
  async unsubscribe(token: string) {
    const claims = this.claimsOf(token);
    if (claims.type === "newsletter") {
      // Global table, so the pool. Issues already queued for the address are dropped by claim_email_outbox.
      const now = new Date();
      const T = schema.newsletterSubscribers;
      await this.dbService.db
        .update(T)
        .set({ status: "unsubscribed", unsubscribedAt: now, confirmTokenHash: null, updatedAt: now })
        .where(and(eq(T.id, claims.subscriberId), ne(T.status, "unsubscribed")));
      return { type: claims.type, unsubscribed: true };
    }
    if (claims.type === "feedback_status") {
      await this.dbService.db.update(schema.users).set({ feedbackEmails: false }).where(eq(schema.users.id, claims.userId));
      return { type: claims.type, unsubscribed: true };
    }
    await this.inTenant(claims.tenantId, async (db) => {
      const where = and(eq(schema.tenantMemberships.tenantId, claims.tenantId), eq(schema.tenantMemberships.userId, claims.userId));
      const [row] = await db
        .select({ prefs: schema.tenantMemberships.notificationPrefs, role: schema.tenantMemberships.role })
        .from(schema.tenantMemberships)
        .where(where)
        .limit(1)
        .for("update");
      if (!row) return;
      await db
        .update(schema.tenantMemberships)
        .set({ notificationPrefs: mergeNotificationPrefs(row.prefs, unsubscribePatch(claims.type), row.role) })
        .where(where);
    });
    return { type: claims.type, unsubscribed: true };
  }
}
