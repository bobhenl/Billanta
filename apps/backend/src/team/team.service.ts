import { createHash, randomBytes } from "node:crypto";
import { assertStepUp, stepUpChange } from "../auth/step-up";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from "@nestjs/common";
import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "../../drizzle/schema";
import { assertCanSendEmail, recordEmailSent } from "../abuse/sending-guard";
import { AuditService } from "../audit/audit.service";
import { addonExtra } from "../billing/plan-limits";
import { loadPlanSummary } from "../billing/plan.guard";
import { DbService } from "../db/db.service";
import { appUrlOf, emailLocaleOf } from "../email/email-render";
import { EmailService } from "../email/email.service";
import { accessSummary } from "../tenancy/permissions";
import { NotificationsService } from "../notifications/notifications.service";
import type { StoredPermissions } from "../tenancy/permissions";
import type { AuthenticatedUser } from "../tenancy/tenant-context.middleware";
import type { CreateInvitationDto } from "./dto/create-invitation.dto";
import { seatRefusal } from "./seats";

type Db = PostgresJsDatabase<typeof schema>;

const INVITATION_TTL_DAYS = 7;

export function hashInvitationToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function requireManager(user: AuthenticatedUser) {
  if (user.role !== "owner" && user.role !== "admin") {
    throw new ForbiddenException("Only the owner or an admin can manage the team");
  }
}

/** The areas a member's scope is set for, with their tenant_memberships columns. */
export const SCOPE_AREAS = { contacts: "contactScope", invoices: "invoiceScope", expenses: "expenseScope" } as const;
export type ScopeArea = keyof typeof SCOPE_AREAS;
export type MemberScopes = Record<ScopeArea, schema.RecordScope>;
type ScopedMember = { role: string } & Record<(typeof SCOPE_AREAS)[ScopeArea], string>;
type ScopeChange = { role?: string; scopes?: Partial<MemberScopes>; removed?: boolean };

// How much a scope lets the member do, from the least.
const SCOPE_REACH: Record<string, number> = { own: 0, edit_own: 1, all: 2 };

export function scopesOf(member: ScopedMember): MemberScopes {
  return { contacts: member.contactScope, invoices: member.invoiceScope, expenses: member.expenseScope } as MemberScopes;
}

/** The areas whose scope `next` actually changes. */
export function changedScopes(member: ScopedMember, next: Partial<MemberScopes> | undefined): ScopeArea[] {
  const now = scopesOf(member);
  return (Object.keys(SCOPE_AREAS) as ScopeArea[]).filter((a) => next?.[a] !== undefined && next[a] !== now[a]);
}

/**
 * What a member sees and edits is the company owner's call alone. Admins
 * manage the team, so they may not lift a limit the owner set, neither by
 * switching a scope nor by making a limited member an admin (admins always
 * see the whole company) or by removing and re-inviting them. The trigger
 * in migrations/0122 holds the same line in the database.
 */
export function scopeChangeRefused(actorRole: string, member: ScopedMember, next: ScopeChange): boolean {
  return actorRole !== "owner" && touchesScopes(member, next);
}

/**
 * Whether a change moves the line of what a member sees or edits: a scope
 * itself, or one of the side doors around it. Only the owner may do it.
 */
export function touchesScopes(member: ScopedMember, next: ScopeChange): boolean {
  return changedScopes(member, next.scopes).length > 0 || widensScopes(member, next);
}

/**
 * Whether the change lets a limited member see or edit more: a scope
 * opened up, or a side door (made admin, removed to be invited back
 * unlimited). That needs a step-up (src/auth/step-up.ts); limiting a member
 * does not.
 */
export function widensScopes(member: ScopedMember, next: ScopeChange): boolean {
  const now = scopesOf(member);
  const limited = Object.values(now).some((s) => s !== "all");
  if (limited && (next.removed === true || (next.role === "admin" && member.role !== "admin"))) return true;
  return changedScopes(member, next.scopes).some((a) => SCOPE_REACH[next.scopes![a]!]! > SCOPE_REACH[now[a]]!);
}

type PreviewRow = { company_name: string; role: string; email: string; expired: boolean; accepted: boolean; permissions: unknown };

/**
 * Tenant team: who has access, pending invitations, and the pre-tenant
 * invitation preview/accept pair (those two go through the SECURITY DEFINER
 * functions in rls-policies.sql, since the invitee has no membership yet).
 */
@Injectable()
export class TeamService {
  private readonly logger = new Logger(TeamService.name);

  constructor(
    private readonly dbService: DbService,
    private readonly emailService: EmailService,
    @Optional() private readonly notifications?: NotificationsService,
    @Optional() private readonly audit?: AuditService,
  ) {}

  async list(db: Db) {
    const members = await db
      .select({
        id: schema.tenantMemberships.id,
        userId: schema.users.id,
        email: schema.users.email,
        name: schema.users.name,
        image: schema.users.image,
        role: schema.tenantMemberships.role,
        permissions: schema.tenantMemberships.permissions,
        contactScope: schema.tenantMemberships.contactScope,
        invoiceScope: schema.tenantMemberships.invoiceScope,
        expenseScope: schema.tenantMemberships.expenseScope,
        createdAt: schema.tenantMemberships.createdAt,
      })
      .from(schema.tenantMemberships)
      .innerJoin(schema.users, eq(schema.users.id, schema.tenantMemberships.userId))
      .orderBy(schema.tenantMemberships.createdAt);

    const invitations = await db
      .select({
        id: schema.tenantInvitations.id,
        email: schema.tenantInvitations.email,
        role: schema.tenantInvitations.role,
        permissions: schema.tenantInvitations.permissions,
        expiresAt: schema.tenantInvitations.expiresAt,
        createdAt: schema.tenantInvitations.createdAt,
      })
      .from(schema.tenantInvitations)
      .where(isNull(schema.tenantInvitations.acceptedAt))
      .orderBy(desc(schema.tenantInvitations.createdAt));

    const now = Date.now();
    return {
      members,
      invitations: invitations.map((i) => ({ ...i, expired: i.expiresAt.getTime() < now })),
    };
  }

  async invite(db: Db, user: AuthenticatedUser, dto: CreateInvitationDto) {
    requireManager(user);

    const [existingMember] = await db
      .select({ id: schema.tenantMemberships.id })
      .from(schema.tenantMemberships)
      .innerJoin(schema.users, eq(schema.users.id, schema.tenantMemberships.userId))
      .where(sql`lower(${schema.users.email}) = ${dto.email}`)
      .limit(1);
    if (existingMember) throw new ConflictException("This person is already a member");
    await this.assertSeatFree(db, user.tenantId, { email: dto.email }, dto.role);

    // Invitations go to any address with the company name in the subject, so
    // they share the invoice e-mail caps and the suspended/paused checks.
    await assertCanSendEmail(db, user.tenantId);

    // A fresh invite to the same address replaces any pending one.
    await db
      .delete(schema.tenantInvitations)
      .where(and(eq(schema.tenantInvitations.email, dto.email), isNull(schema.tenantInvitations.acceptedAt)));

    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + INVITATION_TTL_DAYS * 24 * 60 * 60 * 1000);
    const [invitation] = await db
      .insert(schema.tenantInvitations)
      .values({
        tenantId: user.tenantId,
        email: dto.email,
        role: dto.role,
        permissions: dto.role === "admin" ? null : dto.permissions ?? null,
        tokenHash: hashInvitationToken(token),
        invitedByUserId: user.id,
        expiresAt,
      })
      .returning();
    await this.audit?.record(db, user.tenantId, {
      entityType: "member",
      entityLabel: dto.email,
      action: "invited",
      changes: [{ field: "role", from: null, to: dto.role }],
    });

    const [tenant] = await db
      .select({ companyName: schema.tenants.companyName, locale: schema.tenants.defaultLocale })
      .from(schema.tenants)
      .where(eq(schema.tenants.id, user.tenantId));

    // The invitee has no account and so no language of their own yet: they
    // get the inviting company's, in the e-mail and on the page it opens.
    const locale = emailLocaleOf(tenant?.locale);
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3100";
    const acceptUrl = appUrlOf(siteUrl, locale, `/invite/${token}`);

    // Without a mail provider the invitation only waits in the outbox, so
    // the inviter is told to pass the link on themselves.
    let emailSent = this.emailService.isConfigured();
    try {
      await this.emailService.sendInvitationEmail(
        {
          to: dto.email,
          companyName: tenant?.companyName ?? "",
          role: dto.role,
          permissions: invitation!.permissions,
          acceptUrl,
          locale,
        },
        { tenantId: user.tenantId, db },
      );
      await recordEmailSent(db, user.tenantId, "invitation", dto.email);
    } catch (err) {
      emailSent = false;
      this.logger.warn(`Invitation email to ${dto.email} failed: ${(err as Error).message}`);
    }

    // The link is returned so the inviter can pass it on manually (and so
    // local dev without a mail provider still works).
    return { id: invitation!.id, email: invitation!.email, role: invitation!.role, expiresAt, acceptUrl, emailSent };
  }

  async revokeInvitation(db: Db, user: AuthenticatedUser, id: string) {
    requireManager(user);
    const deleted = await db
      .delete(schema.tenantInvitations)
      .where(and(eq(schema.tenantInvitations.id, id), isNull(schema.tenantInvitations.acceptedAt)))
      .returning({ id: schema.tenantInvitations.id, email: schema.tenantInvitations.email });
    if (deleted.length === 0) throw new NotFoundException("Invitation not found");
    await this.audit?.record(db, user.tenantId, { entityType: "member", entityLabel: deleted[0].email, action: "invitation_revoked" });
    return { ok: true };
  }

  async updateMember(
    db: Db,
    user: AuthenticatedUser,
    membershipId: string,
    role: "admin" | "accountant" | "viewer",
    permissions?: StoredPermissions | null,
    scopes?: Partial<MemberScopes>,
  ) {
    requireManager(user);
    const member = await this.requireMember(db, membershipId);
    if (member.role === "owner") throw new BadRequestException("The owner's role cannot be changed");
    if (scopeChangeRefused(user.role, member, { role, scopes })) throw new ForbiddenException("owner_only");
    const stepUp = widensScopes(member, { role, scopes }) ? assertStepUp(user) : null;
    // Turning an accountant into a member (or back) moves them between allowances.
    if ((member.role === "accountant") !== (role === "accountant")) await this.assertSeatFree(db, user.tenantId, { membershipId }, role);
    const changed = changedScopes(member, scopes);
    await db
      .update(schema.tenantMemberships)
      .set({ role, permissions: role === "admin" ? null : permissions ?? null, ...Object.fromEntries(changed.map((a) => [SCOPE_AREAS[a], scopes![a]])) })
      .where(eq(schema.tenantMemberships.id, membershipId));
    const changes = [
      ...(member.role !== role ? [{ field: "role", from: member.role, to: role }] : []),
      ...(JSON.stringify(member.permissions ?? null) !== JSON.stringify(role === "admin" ? null : permissions ?? null)
        ? [{ field: "permissions", from: null, to: null }]
        : []),
      ...changed.map((a) => ({ field: SCOPE_AREAS[a], from: member[SCOPE_AREAS[a]], to: scopes![a] })),
      ...(stepUp ? [stepUpChange(stepUp)] : []),
    ];
    if (changes.length > 0) {
      await this.audit?.record(db, user.tenantId, {
        entityType: "member",
        entityId: member.userId,
        entityLabel: await this.memberEmail(db, member.userId),
        action: "updated",
        changes,
      });
    }
    return { ok: true };
  }

  async removeMember(db: Db, user: AuthenticatedUser, membershipId: string) {
    const member = await this.requireMember(db, membershipId);
    // Anyone may leave; removing someone else needs owner/admin.
    if (member.userId !== user.id) requireManager(user);
    if (member.role === "owner") throw new BadRequestException("The owner cannot be removed");
    // Leaving is always possible; showing a limited member out (to invite them back unlimited) is not.
    if (member.userId !== user.id && scopeChangeRefused(user.role, member, { removed: true })) throw new ForbiddenException("owner_only");
    const stepUp = member.userId !== user.id && widensScopes(member, { removed: true }) ? assertStepUp(user) : null;
    const label = await this.memberEmail(db, member.userId);
    await db.delete(schema.tenantMemberships).where(eq(schema.tenantMemberships.id, membershipId));
    await this.audit?.record(db, user.tenantId, {
      entityType: "member",
      entityId: member.userId,
      entityLabel: label,
      action: member.userId === user.id ? "left" : "removed",
      ...(stepUp && { changes: [stepUpChange(stepUp)] }),
    });
    return { ok: true };
  }

  /** 403 `seat_limit` when the plan has no room for one more `role` (see `seats.ts`). */
  private async assertSeatFree(db: Db, tenantId: string, except: { email?: string; membershipId?: string }, role: string) {
    const summary = await loadPlanSummary(db, tenantId);
    if (!summary?.enforced) return;
    const members = await db
      .select({ id: schema.tenantMemberships.id, role: schema.tenantMemberships.role })
      .from(schema.tenantMemberships);
    const invitations = await db
      .select({ email: schema.tenantInvitations.email, role: schema.tenantInvitations.role })
      .from(schema.tenantInvitations)
      .where(and(isNull(schema.tenantInvitations.acceptedAt), gt(schema.tenantInvitations.expiresAt, new Date())));
    const taken = [
      ...members.filter((m) => m.id !== except.membershipId).map((m) => m.role),
      ...invitations.filter((i) => i.email !== except.email).map((i) => i.role),
    ];
    const extra = role === "accountant" ? 0 : await addonExtra(db, tenantId, summary.plan, "extra_user");
    const refusal = seatRefusal(summary.plan, taken, role, extra);
    if (refusal) throw new ForbiddenException({ error: "seat_limit", message: "seat_limit", ...refusal });
  }

  private async memberEmail(db: Db, userId: string) {
    const [row] = await db.select({ email: schema.users.email }).from(schema.users).where(eq(schema.users.id, userId)).limit(1);
    return row?.email ?? null;
  }

  private async requireMember(db: Db, membershipId: string) {
    const [member] = await db
      .select()
      .from(schema.tenantMemberships)
      .where(eq(schema.tenantMemberships.id, membershipId));
    if (!member) throw new NotFoundException("Member not found");
    return member;
  }

  async preview(token: string) {
    const rows = await this.dbService.db.execute<PreviewRow>(
      sql`SELECT * FROM get_tenant_invitation_preview(${hashInvitationToken(token)})`,
    );
    const row = rows[0];
    if (!row) throw new NotFoundException("Invitation not found");
    return {
      companyName: row.company_name,
      role: row.role,
      email: row.email,
      expired: row.expired,
      accepted: row.accepted,
      access: accessSummary(row.role, row.permissions),
    };
  }

  async accept(token: string, userId: string) {
    const rows = await this.dbService.db.execute<{ tenant_id: string | null }>(
      sql`SELECT accept_tenant_invitation(${hashInvitationToken(token)}, ${userId}) AS tenant_id`,
    );
    const tenantId = rows[0]?.tenant_id;
    if (!tenantId) {
      throw new BadRequestException(
        "The invitation is invalid, expired, already used, or addressed to a different email",
      );
    }
    const [user] = await this.dbService.db
      .select({ email: schema.users.email })
      .from(schema.users)
      .where(eq(schema.users.id, userId))
      .limit(1);
    this.notifications?.notify(tenantId, "member_joined", {
      title: "Do firmy se přidal nový člen",
      body: user?.email ?? null,
      link: "/settings/team",
    });
    return { tenantId };
  }
}
