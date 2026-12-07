import { createHash } from "node:crypto";
import { join } from "node:path";
import { PgDialect } from "drizzle-orm/pg-core";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// The signup "confirm your email" flow lives in the frontend (apps/frontend has
// no test runner of its own). Its Postgres client is swapped for a small
// in-memory stand-in that runs the rendered WHERE clauses against a token list,
// so dropping a condition from the real query changes what these tests see.
const frontend = join(__dirname, "../../../frontend");
const dialect = new PgDialect();

interface TokenRow {
  identifier: string;
  token: string;
  expires: Date;
}
interface UserRow {
  id: string;
  email: string;
  emailVerified: Date | null;
  isDemo: boolean;
}

let tokens: TokenRow[] = [];
let userRows: UserRow[] = [];
let queued: { sql: string; params: unknown[] }[] = [];
let failEnqueue = false;

function render(where: unknown): { sql: string; params: unknown[] } {
  return dialect.sqlToQuery(where as Parameters<PgDialect["sqlToQuery"]>[0]);
}

/** Evaluates the handful of predicate shapes the flow uses, only those present in the SQL. */
function tokenMatches(row: TokenRow, where: unknown): boolean {
  const { sql, params } = render(where);
  const strings = params.filter((p): p is string => typeof p === "string");
  const dates = params.filter((p): p is string | Date => p instanceof Date || (typeof p === "string" && /^\d{4}-\d{2}-\d{2}T/.test(p)));
  if (/"token" = \$/.test(sql) && !strings.includes(row.token)) return false;
  if (/"identifier" like \$/.test(sql)) {
    const pattern = strings.find((p) => p.endsWith("%"))!;
    if (!row.identifier.startsWith(pattern.slice(0, -1))) return false;
  }
  if (/"identifier" = \$/.test(sql) && !strings.includes(row.identifier)) return false;
  const at = dates.length ? new Date(dates[0]) : null;
  if (/"expires" > \$/.test(sql) && at && !(row.expires > at)) return false;
  if (/"expires" < \$/.test(sql) && at && !(row.expires < at)) return false;
  return true;
}

function userMatches(row: UserRow, where: unknown): boolean {
  const { sql, params } = render(where);
  const strings = params.filter((p): p is string => typeof p === "string");
  if (/"id" = \$/.test(sql) && !strings.includes(row.id)) return false;
  if (/"email" = \$/.test(sql) && !strings.includes(row.email)) return false;
  if (/lower\("users"\."email"\) = \$/.test(sql) && !strings.includes(row.email.toLowerCase())) return false;
  if (/"email_verified" is null/.test(sql) && row.emailVerified !== null) return false;
  return true;
}

function thenable<T>(run: () => T) {
  return { then: (ok: (v: T) => unknown, err?: (e: unknown) => unknown) => Promise.resolve().then(run).then(ok, err) };
}

const fakeDb = {
  delete: () => ({
    where: (where: unknown) => {
      const run = () => {
        const gone = tokens.filter((r) => tokenMatches(r, where));
        tokens = tokens.filter((r) => !gone.includes(r));
        return gone;
      };
      return { ...thenable(run), returning: () => thenable(() => run().map((r) => ({ identifier: r.identifier }))) };
    },
  }),
  insert: () => ({ values: (row: TokenRow) => thenable(() => void tokens.push(row)) }),
  update: () => ({
    set: (patch: Partial<UserRow>) => ({
      where: (where: unknown) => ({
        returning: () =>
          thenable(() =>
            userRows
              .filter((u) => userMatches(u, where))
              .map((u) => {
                // `coalesce(email_verified, now())` arrives as SQL, not a Date.
                const v = patch.emailVerified;
                u.emailVerified = v instanceof Date ? v : (u.emailVerified ?? new Date());
                return { id: u.id };
              }),
          ),
      }),
    }),
  }),
  select: () => ({
    from: () => ({ where: (where: unknown) => ({ limit: () => thenable(() => userRows.filter((u) => userMatches(u, where))) }) }),
  }),
  execute: (query: unknown) =>
    thenable(() => {
      if (failEnqueue) throw new Error("db down");
      queued.push(render(query));
      return [];
    }),
};

// Typed by hand: a computed import path keeps the frontend files out of the backend's tsc program.
interface Mod {
  sendEmailVerification(userId: string, email: string, locale: string): Promise<void>;
  confirmEmailVerification(raw: string): Promise<"verified" | "invalid">;
  resendEmailVerification(userId: string, locale: string): Promise<string>;
  verifyLinkLocale(value: string): string;
  providerVerifiedEmail(provider: string, profile: unknown): boolean;
  markProviderVerified(user: { id: string }, provider: string, profile: unknown): Promise<boolean>;
}
interface EmailMod {
  EMAIL_VERIFY: Record<string, Record<string, string>>;
}
let mod: Mod;
let email: EmailMod;
let locales: readonly string[];

const UID = "11111111-1111-4111-8111-111111111111";
const tokenFromMail = () => {
  const link = String(queued.at(-1)!.params.find((p) => typeof p === "string" && p.includes("verify-email?token=")));
  return new URL(link.match(/https?:\/\/\S+?(?=[\s"<]|$)/)![0].replace(/&amp;/g, "&")).searchParams.get("token")!;
};

beforeAll(async () => {
  vi.doMock(join(frontend, "lib/db.ts"), () => ({ db: fakeDb }));
  mod = (await import(join(frontend, "lib/email-verification.ts"))) as Mod;
  email = (await import(join(frontend, "lib/email.ts"))) as EmailMod;
  locales = Object.keys(((await import(join(frontend, "i18n/locales.ts"))) as { LOCALE_INFO: object }).LOCALE_INFO);
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

beforeEach(() => {
  tokens = [];
  queued = [];
  failEnqueue = false;
  userRows = [{ id: UID, email: "jana@example.cz", emailVerified: null, isDemo: false }];
});

describe("signup email verification", () => {
  it("stores only the hash of the link token and queues an email_verify mail valid for 24 hours", async () => {
    await mod.sendEmailVerification(UID, "jana@example.cz", "sk");
    expect(tokens).toHaveLength(1);
    const raw = tokenFromMail();
    expect(tokens[0].token).toBe(createHash("sha256").update(raw, "utf8").digest("hex"));
    expect(tokens[0].token).not.toBe(raw);
    expect(tokens[0].identifier).toBe(`email-verify:${UID}:jana@example.cz`);
    expect(Math.abs(tokens[0].expires.getTime() - (Date.now() + 24 * 3600_000))).toBeLessThan(5000);
    const { params } = queued[0];
    expect(params[0]).toBe("email_verify");
    expect(params).toContain(1440);
    expect(params[2]).toBe("Potvrďte svoj e-mail");
  });

  it("verifies once: the second click on the same link is refused", async () => {
    await mod.sendEmailVerification(UID, "jana@example.cz", "cs");
    const raw = tokenFromMail();
    expect(await mod.confirmEmailVerification(raw)).toBe("verified");
    expect(userRows[0].emailVerified).toBeInstanceOf(Date);
    userRows[0].emailVerified = null;
    expect(await mod.confirmEmailVerification(raw)).toBe("invalid");
    expect(userRows[0].emailVerified).toBeNull();
  });

  it("refuses an expired link", async () => {
    await mod.sendEmailVerification(UID, "jana@example.cz", "cs");
    const raw = tokenFromMail();
    tokens[0].expires = new Date(Date.now() - 1000);
    expect(await mod.confirmEmailVerification(raw)).toBe("invalid");
    expect(userRows[0].emailVerified).toBeNull();
  });

  it("refuses an email-change token and a link for an address the account no longer has", async () => {
    await mod.sendEmailVerification(UID, "jana@example.cz", "cs");
    const raw = tokenFromMail();
    tokens[0].identifier = `email-change:${UID}:jana@example.cz`;
    expect(await mod.confirmEmailVerification(raw)).toBe("invalid");

    await mod.sendEmailVerification(UID, "jana@example.cz", "cs");
    const second = tokenFromMail();
    userRows[0].email = "nova@example.cz";
    expect(await mod.confirmEmailVerification(second)).toBe("invalid");
    expect(userRows[0].emailVerified).toBeNull();
  });

  it("a new link replaces the old one", async () => {
    await mod.sendEmailVerification(UID, "jana@example.cz", "cs");
    const first = tokenFromMail();
    await mod.sendEmailVerification(UID, "jana@example.cz", "cs");
    expect(tokens).toHaveLength(1);
    expect(await mod.confirmEmailVerification(first)).toBe("invalid");
  });

  it("drops the token when the mail cannot be queued", async () => {
    failEnqueue = true;
    await expect(mod.sendEmailVerification(UID, "jana@example.cz", "cs")).rejects.toThrow();
    expect(tokens).toHaveLength(0);
  });

  it("rate limits the banner's resend per user and skips verified accounts", async () => {
    const other = "22222222-2222-4222-8222-222222222222";
    userRows.push({ id: other, email: "petr@example.cz", emailVerified: new Date(), isDemo: false });
    expect(await mod.resendEmailVerification(other, "cs")).toBe("already_verified");
    expect(queued).toHaveLength(0);

    const results = [];
    for (let i = 0; i < 4; i++) results.push(await mod.resendEmailVerification(UID, "cs"));
    expect(results).toEqual(["sent", "sent", "sent", "rate_limited"]);
    expect(queued).toHaveLength(3);
  });

  it("falls back to Czech for a locale that is not routed", () => {
    expect(mod.verifyLinkLocale("xx")).toBe("cs");
    expect(mod.verifyLinkLocale("en")).toBe("en");
  });

  it("has the e-mail text in every UI language, Slovak not a copy of Czech", () => {
    for (const l of locales) {
      const t = email.EMAIL_VERIFY[l];
      expect(t, l).toBeDefined();
      for (const v of Object.values(t)) expect(v.trim(), l).not.toBe("");
    }
    expect(email.EMAIL_VERIFY.sk.intro).not.toBe(email.EMAIL_VERIFY.cs.intro);
  });
});

describe("Google sign-in", () => {
  it("trusts only Google's email_verified flag", () => {
    expect(mod.providerVerifiedEmail("google", { email_verified: true })).toBe(true);
    expect(mod.providerVerifiedEmail("google", { email_verified: false })).toBe(false);
    expect(mod.providerVerifiedEmail("google", {})).toBe(false);
    expect(mod.providerVerifiedEmail("github", { email_verified: true })).toBe(false);
  });

  it("sets email_verified when it is empty and the address matches", async () => {
    expect(await mod.markProviderVerified({ id: UID }, "google", { email: "Jana@Example.cz", email_verified: true })).toBe(true);
    expect(userRows[0].emailVerified).toBeInstanceOf(Date);
  });

  it("keeps an earlier verification time and ignores another address", async () => {
    const earlier = new Date("2026-01-01T00:00:00Z");
    userRows[0].emailVerified = earlier;
    expect(await mod.markProviderVerified({ id: UID }, "google", { email: "jana@example.cz", email_verified: true })).toBe(false);
    expect(userRows[0].emailVerified).toBe(earlier);

    userRows[0].emailVerified = null;
    expect(await mod.markProviderVerified({ id: UID }, "google", { email: "someone@else.cz", email_verified: true })).toBe(false);
    expect(await mod.markProviderVerified({ id: UID }, "google", { email: "jana@example.cz", email_verified: false })).toBe(false);
    expect(userRows[0].emailVerified).toBeNull();
  });
});
