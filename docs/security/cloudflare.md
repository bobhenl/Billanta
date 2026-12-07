# Cloudflare and bot protection

What we copied from VoxelRank, what Billanta already had, what the owner
has to click in the Cloudflare dashboard, and what changed in code.

## 1. What VoxelRank does

VoxelRank (`D:\Hry\Minecraft\Plugins\VotingSite`) sits behind the same
Cloudflare account and the same host Caddy. Useful parts:

- **Turnstile** on every unauthenticated form that writes something: vote,
  register, reviews, requests, suggest, bump. The widget uses
  `appearance: interaction-only`, so most visitors never see it.
  Verification (`src/services/turnstile.js`) fails closed, has a 5 s
  timeout, sends `remoteip`, and tells "expired" apart from "failed" so the
  visitor gets a useful message.
- **CSP** allows `https://challenges.cloudflare.com` in `script-src`,
  `connect-src` and `frame-src`, only on pages with a widget.
- **Real client IP** comes from `CF-Connecting-IP` (checked with
  `net.isIP`), then `req.ip`. This was added after a brute-force run where
  every request looked like it came from Caddy and the per-IP limiter did
  nothing.
- **Rate limiting lives in the app**, not in Cloudflare. The free plan's
  rate-limit rule can only Block, and the app wants a 429 with a message.
- **WAF custom rules**: a Managed Challenge on the vote path for
  non-browser clients, and a rule that blocks Meta crawlers (ASN 32934) on
  URLs with a query string, which they hammered.
- **Cache rule** for cookieless HTML (`s-maxage=60`,
  `stale-while-revalidate=600`), sitemaps and robots 1 h at the edge.
- **HSTS** with `includeSubDomains; preload`, sent only over HTTPS.
- Cloudflare Web Analytics, allowed in the CSP.

## 2. What Billanta already had

- SSL **Full (strict)** with **Authenticated Origin Pulls**: Caddy runs
  `client_auth require_and_verify`, so only Cloudflare can reach the origin.
  ufw allows ports 80/443 only from Cloudflare ranges.
- Caddy (`deploy/Caddyfile.billanta`) sets `X-Forwarded-For` from
  `CF-Connecting-IP` and strips any incoming `X-Guest-Ip`. The frontend's
  `clientIp()` takes the last XFF entry; the backend's `visitorAddress()`
  trusts `x-guest-ip` only from a private or loopback peer (the frontend
  container).
- Security headers: HSTS `max-age=31536000` (no preload), nosniff,
  Referrer-Policy, Permissions-Policy, `X-Frame-Options: SAMEORIGIN`
  (except `/embed`).
- CSP in `next.config.mjs`: `frame-ancestors 'self'; base-uri 'self';
  object-src 'none'` on public pages. There is no `script-src` or
  `frame-src`, so Turnstile works without a CSP change. The strict
  `connect-src 'self'` applies only to dashboard sections, which have no
  Turnstile form.
- Cache-Control set by the app for the edge, plus a custom 503 page.
- Rate limits: in-memory per email and per IP in the frontend
  (`lib/rate-limit.ts`), `SlidingWindowLimiter` in the backend.

What was missing: any bot check on the forms that create accounts or send
email.

## 3. Dashboard checklist for the owner

Do these in order. Nothing in code needs to change for any of them.

1. **SSL/TLS** (check only, should already be set): Full (strict),
   Always Use HTTPS on, Minimum TLS 1.2, Authenticated Origin Pulls on.
2. **Turnstile widget**: Turnstile -> Add widget. Name "Billanta",
   hostnames `billanta.com` and `www.billanta.com` (and the profile
   domain if forms run there), mode **Managed**, no pre-clearance.
   You get a site key and a secret key.
3. **Turn Turnstile on, in this order**, or the forms lock everyone out:
   1. GitHub repo -> Settings -> Variables -> Actions: add
      `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (a variable, not a secret; it ends
      up in the page anyway).
   2. Push or re-run the images workflow and deploy that build.
   3. Check that the sign-up page loads the widget
      (`challenges.cloudflare.com` in the network tab).
   4. Add `TURNSTILE_SECRET_KEY=...` to `/opt/billanta/.env` and restart
      the frontend and backend. Both containers read that file.
   To turn it off again, remove the secret first, then the variable.
4. **WAF custom rules** (Security -> WAF -> Custom rules):
   - Managed Challenge for `http.request.method eq "POST"` on
     `/api/auth/` when `not cf.client.bot` and the user agent looks like a
     script (curl, python, Go-http-client, empty). Optional; Turnstile
     already covers the forms.
   - Optional, copied from VoxelRank: block `ip.geoip.asnum eq 32934 and
     http.request.uri.query ne ""` if Meta crawlers start hitting query URLs.
   - **Skip rules for webhooks**: `/api/v1/billing/stripe/webhook`,
     `/api/v1/billing/gopay/webhook`, `/api/v1/webhooks/` (Resend,
     e-invoicing) and `/ai-webhook/` (Telegram, WhatsApp) must never get a
     challenge. Add a Skip rule above the others, or keep these paths out
     of every expression.
5. **Bot Fight Mode**: leave it off unless there is a real problem. On the
   free plan it cannot be scoped, and it challenges webhook senders
   (Stripe, Resend, Telegram) too.
6. **Rate limiting rule** (optional): one rule on POST `/api/auth/*`, for
   example 30 requests per 10 s per IP. The free plan only blocks, so set it
   well above what the app allows; the app's own 429 does the real work.
7. **Cache rules**: none needed. The app sends Cache-Control itself and
   Cloudflare respects it. Do not add "Cache Everything" on paths with a
   session cookie.
8. **HSTS**: the origin already sends it. Do not turn on preload or
   `includeSubDomains` in the dashboard until every subdomain (profile
   domain included) is HTTPS only; preload is hard to undo.
9. **Web Analytics**: optional. If turned on with the automatic snippet,
   check that the CSP still allows it (public pages have no `script-src`,
   so it should).

## 4. Code changes

- Shared verifier `verifyTurnstileToken` in
  `packages/cz-compliance/src/turnstile.ts`: off when the secret is empty,
  fail closed otherwise, 5 s timeout, sends `remoteip`, checks the
  `action`, and reports `missing`, `expired` or `failed`.
- Frontend: `components/turnstile.tsx` (`useTurnstile`, explicit render,
  interaction-only) and `lib/turnstile.ts` (server check, 403
  `captcha_failed`).
- Forms and their `action`:
  - sign-up (`signup`), except invite sign-ups, which already carry a token
  - sign-in (`login`), only after 3 failed attempts for the email or 10 for
    the IP in the current window
  - password reset request (`forgot_password`)
  - newsletter (`newsletter`)
  - public profile order form (`profile_order`) and message form
    (`profile_message`)
- Backend: `TurnstileGuard` (`src/common/turnstile.ts`) on the newsletter
  and the profile order/message endpoints, so a script that skips the
  frontend still needs a token. The frontend passes it in the
  `x-turnstile-token` header.
- Env names (no values in the repo): `NEXT_PUBLIC_TURNSTILE_SITE_KEY`
  (build time, GitHub variable, `images.yml`, Dockerfile, `deploy.sh`) and
  `TURNSTILE_SECRET_KEY` (runtime, server `.env`).
- Strings: `turnstile.*` in all 13 locales.

### Follow-ups, not done here

- Forms without Turnstile yet: demo start, guest invoice AI, classroom join,
  and token-based public invoice actions. They are rate-limited or need a
  token, but they are the next candidates.
- Browser requests that go straight to `/api/v1/public/*` reach the
  backend from the Docker gateway (a private address), and Express has no
  `trust proxy`. Those visitors may share one rate-limit bucket. Check it,
  and if so trust Caddy's `X-Forwarded-For` from private peers.
