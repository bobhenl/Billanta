/**
 * Real signup endpoint backing `signup-form.tsx` (replaces its previous
 * `console.log`-only placeholder). Creates a `users` row with a bcrypt
 * password hash — never plaintext, never delegated to Auth.js's adapter
 * (which never reads/writes `password_hash`; see `lib/auth-schema.ts`) —
 * and, in the SAME transaction, bootstraps the user's first tenant via the
 * `bootstrap_tenant_for_user` SECURITY DEFINER function (see
 * `apps/backend/drizzle/rls-policies.sql`'s doc comment on that function for
 * the full safety reasoning). This closes the gap this file previously
 * documented: `TenantsService.signup()` remains a stub (it can't run before
 * a tenant context exists either, by construction — bootstrapping correctly
 * requires exactly this kind of one-shot SECURITY DEFINER escape hatch, not
 * a normal RLS-scoped service method), and `tos_acceptances` is now
 * genuinely recorded, not silently skipped.
 *
 * Wrapping both inserts in one `db.transaction` means a failure in the
 * bootstrap step (e.g. an empty company name reaching the DB despite
 * client-side validation) rolls back the user row too — never leaves a
 * login-capable user with no tenant behind it.
 */
import { eq, sql } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { ATTRIBUTION_COOKIE, signupAttributionColumns } from "@/lib/attribution";
import { clientIp } from "@/lib/client-ip";
import { db } from "@/lib/db";
import { sendEmailVerification } from "@/lib/email-verification";
import { hashInviteToken, invitationPreview } from "@/lib/invitation";
import { passwordProblem } from "@/lib/password";
import { AUTH_LIMITS, allow } from "@/lib/rate-limit";
import { TOS_VERSION } from "@/lib/tos";
import { captchaFailedResponse, checkTurnstile } from "@/lib/turnstile";
import { users } from "@/lib/auth-schema";

const BCRYPT_COST_FACTOR = 12;

export async function POST(request: Request): Promise<NextResponse> {
  const ip = clientIp(request);
  if (ip && !allow(`register:ip:${ip}`, AUTH_LIMITS.registerPerIp)) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }
  const body = await request.json().catch(() => null);

  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : undefined;
  const password = typeof body?.password === "string" ? body.password : undefined;
  const companyName = typeof body?.companyName === "string" ? body.companyName.trim() : undefined;
  const tosVersionAccepted = typeof body?.tosVersionAccepted === "string" ? body.tosVersionAccepted : undefined;
  // The signup checkbox confirms the user is 18+ and acts as a business;
  // the service is not for children (COPPA / GDPR art. 8) or consumers.
  const adultConfirmed = body?.adultConfirmed === true;
  // Optional "about you" boxes (migration 0079); anything but a true is no.
  const managesClients = body?.managesClients === true;
  const isTeacher = body?.isTeacher === true;
  // Signing up from a team invitation: the new user joins that company
  // instead of founding one, so no company name and no business statement.
  const inviteToken = typeof body?.inviteToken === "string" ? body.inviteToken : undefined;
  const name = typeof body?.name === "string" ? body.name.trim().slice(0, 120) || null : null;

  // An invitation link already proves a real person was asked to join (the
  // token is checked below), so only an open sign-up needs the bot check.
  if (!inviteToken) {
    const captcha = await checkTurnstile(body?.turnstileToken, ip, "signup");
    if (!captcha.ok) return captchaFailedResponse(captcha);
  }

  if (
    !email ||
    !email.includes("@") ||
    !password ||
    passwordProblem(password) !== null ||
    (!companyName && !inviteToken) ||
    // Only the current text: bootstrap_tenant_for_user creates the tos_versions
    // row for an unknown version, so any other string would log acceptance of
    // terms that were never published.
    tosVersionAccepted !== TOS_VERSION ||
    !adultConfirmed
  ) {
    return NextResponse.json({ error: "invalid_input" }, { status: 400 });
  }

  if (inviteToken) {
    const invitation = await invitationPreview(inviteToken);
    // Only the invited address may use the link to sign up.
    if (!invitation || invitation.expired || invitation.accepted || invitation.email.toLowerCase() !== email) {
      return NextResponse.json({ error: "invite_invalid" }, { status: 400 });
    }
  }

  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
  if (existing) {
    return NextResponse.json({ error: "email_taken" }, { status: 409 });
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_COST_FACTOR);

  // Best-effort only, per this app's other request-handling conventions —
  // not load-bearing for auth/authorization, just an audit-trail field.
  const ipAddress =
    clientIp(request) || null;

  // Where the visitor first came from (lib/attribution.ts; only set with consent), for signups per source.
  const attribution = signupAttributionColumns((await cookies()).get(ATTRIBUTION_COOKIE)?.value);

  try {
    const { tenantId, userId } = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(users)
        .values({ email, passwordHash, name, managesClients, isTeacher, ...attribution })
        .returning({ id: users.id, email: users.email });

      if (!created) {
        throw new Error("user insert returned no row");
      }

      const [bootstrapped] = inviteToken
        ? await tx.execute<{ tenant_id: string | null }>(
            sql`SELECT join_tenant_by_invitation(${hashInviteToken(inviteToken)}, ${created.id}, ${tosVersionAccepted}, ${ipAddress}) AS tenant_id`,
          )
        : await tx.execute<{ tenant_id: string | null }>(
            sql`SELECT bootstrap_tenant_for_user(${created.id}, ${companyName}, ${tosVersionAccepted}, ${ipAddress}) AS tenant_id`,
          );

      if (!bootstrapped?.tenant_id) {
        throw new Error("bootstrap_tenant_for_user returned no tenant id");
      }

      return { tenantId: bootstrapped.tenant_id, userId: created.id };
    });

    // The account works right away; the link only confirms the address. A
    // failed enqueue must not undo the signup: the dashboard banner resends.
    try {
      await sendEmailVerification(userId, email, typeof body?.locale === "string" ? body.locale : "cs");
    } catch (error) {
      console.error("Failed to queue signup email verification", error);
    }

    return NextResponse.json({ id: userId, email, tenantId }, { status: 201 });
  } catch (error) {
    console.error("Signup failed", error);
    return NextResponse.json({ error: "signup_failed" }, { status: 500 });
  }
}
