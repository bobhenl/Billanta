/**
 * Canonical public origin for this app, used for absolute URLs in
 * `<link rel="canonical">`, hreflang alternates, `app/sitemap.ts`, and
 * `app/robots.ts`. No production domain has been decided/purchased yet
 * (nothing else in this scaffold sets one either – see the `/login`,
 * `/pricing` TODO placeholders in `components/marketing-navbar.tsx`), so
 * this falls back to a clearly-placeholder domain. Set `NEXT_PUBLIC_SITE_URL`
 * per environment – see `.env.example`.
 */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? 'https://billanta.com').replace(/\/$/, '');

/**
 * The product name, chosen for being globally unique and searchable
 * (".com/.cz/.sk/.eu/.app" all unregistered at the time of choosing, and no
 * existing product ranking for it) rather than a generic word like
 * "faktura". Use this constant in non-translated contexts (JSON-LD, robots,
 * sitemap, manifest); inside translated UI use the `app.name` message key.
 */
export const SITE_NAME = 'Billanta';

/**
 * Optional wildcard domain for public company profiles: with
 * `NEXT_PUBLIC_PROFILE_DOMAIN=billanta.com` (and a `*.billanta.com` DNS
 * record + certificate), `novak.billanta.com` serves `/p/novak` – see
 * `middleware.ts`. Unset, profiles live only at `/<locale>/p/<slug>`.
 */
export const PROFILE_DOMAIN = (process.env.NEXT_PUBLIC_PROFILE_DOMAIN ?? '').trim().toLowerCase().replace(/^\.+|\/+$/g, '');

/**
 * Public contact address for marketing pages. Optional: there is no shared
 * mailbox until a domain is set up, so callers fall back to sign-up.
 */
export const CONTACT_EMAIL = (process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? '').trim();

/**
 * Invite link of the community Discord, or '' when there is none. Only an
 * https discord.gg / discord.com invite counts, so a mistyped build variable
 * hides the link instead of pointing the footer and `sameAs` somewhere else.
 */
export function discordInvite(raw: string | undefined): string {
  const value = (raw ?? '').trim();
  if (!value) return '';
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    const invite =
      host === 'discord.gg' ? /^\/[\w-]{2,64}\/?$/ : host === 'discord.com' || host === 'www.discord.com' ? /^\/invite\/[\w-]{2,64}\/?$/ : null;
    if (url.protocol !== 'https:' || url.username || url.password || url.port || !invite?.test(url.pathname)) return '';
    return `https://${host}${url.pathname.replace(/\/$/, '')}`;
  } catch {
    return '';
  }
}

export const DISCORD_INVITE_URL = discordInvite(process.env.NEXT_PUBLIC_DISCORD_INVITE_URL);

/** The shareable address of a published profile. */
export function profileUrl(slug: string, locale = 'cs', origin = SITE_URL): string {
  return PROFILE_DOMAIN ? `https://${slug}.${PROFILE_DOMAIN}` : `${origin}/${locale}/p/${slug}`;
}

/** Link straight to the order form with one service picked, for the owner to share. */
export function profileOrderUrl(slug: string, serviceId: string, locale = 'cs', origin = SITE_URL): string {
  const base = profileUrl(slug, locale, origin);
  return `${base}${PROFILE_DOMAIN ? '/' : ''}?service=${encodeURIComponent(serviceId)}#order`;
}
/**
 * The one card every private token page (/i, /d, /c) shares. It says what
 * kind of link this is and nothing else: no number, amount or name, so a
 * link pasted into a chat cannot leak what the invoice is about. Not a real
 * route, so it never collides with a page.
 */
export const PRIVATE_CARD = '_private';
