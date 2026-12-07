/**
 * One-time links that prove a user reads an inbox: the change of sign-in
 * e-mail (`email-change:`) and the address check after signup
 * (`email-verify:`). Both live in Auth.js's `verification_tokens` table as
 * `<prefix><userId>:<email>` + the SHA-256 of the token, like the password
 * reset. Only the hash is stored, so a leaked table holds no working link.
 */
import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt, like, lt } from 'drizzle-orm';
import { verificationTokens } from './auth-schema';
import { db } from './db';

export const EMAIL_CHANGE_PREFIX = 'email-change:';
export const EMAIL_VERIFY_PREFIX = 'email-verify:';

export function hashUserToken(raw: string): string {
  return createHash('sha256').update(raw, 'utf8').digest('hex');
}

/** Stores a fresh token for `userId` and `email`; any older one of the same kind stops working. Returns the raw token for the link. */
export async function issueUserToken(prefix: string, userId: string, email: string, ttlMs: number): Promise<string> {
  // The table is shared with Auth.js's own flows: clean up by expiry only.
  await db.delete(verificationTokens).where(lt(verificationTokens.expires, new Date()));
  await revokeUserTokens(prefix, userId);
  const raw = randomBytes(32).toString('base64url');
  await db.insert(verificationTokens).values({
    identifier: `${prefix}${userId}:${email}`,
    token: hashUserToken(raw),
    expires: new Date(Date.now() + ttlMs)
  });
  return raw;
}

export async function revokeUserTokens(prefix: string, userId: string): Promise<void> {
  await db.delete(verificationTokens).where(like(verificationTokens.identifier, `${prefix}${userId}:%`));
}

/**
 * Redeems a link once. The delete and the lookup are one statement, so two
 * clicks at the same moment cannot both succeed. Null for an unknown,
 * expired or already used token, or one of another kind.
 */
export async function redeemUserToken(prefix: string, raw: string): Promise<{ userId: string; email: string } | null> {
  if (!raw) return null;
  const [row] = await db
    .delete(verificationTokens)
    .where(and(eq(verificationTokens.token, hashUserToken(raw)), like(verificationTokens.identifier, `${prefix}%`), gt(verificationTokens.expires, new Date())))
    .returning({ identifier: verificationTokens.identifier });
  if (!row) return null;
  const rest = row.identifier.slice(prefix.length);
  const sep = rest.indexOf(':');
  if (sep <= 0) return null;
  return { userId: rest.slice(0, sep), email: rest.slice(sep + 1) };
}
