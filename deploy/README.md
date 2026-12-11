# Deploying Billanta to the VPS

The VPS (`ssh voxelrank`) also runs VoxelRank and TicketSmith behind the
host's Caddy. Billanta lives in `/opt/billanta`:

- `deploy/docker-compose.prod.yml` runs Postgres, Redis, backend and frontend,
  plus `ai-service` under the `ai` profile. Each container has a memory cap
  and rotated logs. Only loopback ports are published: frontend on 3110,
  backend on 3111, AI on 3112.
- `deploy/Caddyfile.billanta` is the block added to `/etc/caddy/Caddyfile`.
  It serves `https://billanta.com` behind Cloudflare (Full strict and
  Authenticated Origin Pulls). The old `http://149.56.99.247:8090` only
  redirects there, except the webhook paths, which still proxy.
- `.env` is written once by `deploy/init-env.sh` with random secrets. It is
  never committed. Third-party keys (Resend, Stripe, Anthropic, OAuth…) are
  added by hand, followed by `docker compose … up -d`.

## Deploy

```bash
deploy/deploy.sh
```

This builds the images locally (the VPS is too small to build Next.js) and
streams them over SSH. It then runs `migrate`, which applies the Drizzle
migrations, then the RLS policies (safe to re-run), then the grants.
Finally it restarts the stack and deletes the migrate image (about 2.6 GB),
because the disk is small and every deploy ships that image again.

`SKIP_BUILD=1` ships the images that are already built. `WITH_AI=1` also
builds and ships `ai-service`.

`NEXT_PUBLIC_*` values are baked into the frontend image at build time, so
they come from the environment of the machine running `deploy.sh`, not
from the server `.env`. Set the public contact address that way, e.g.
`NEXT_PUBLIC_CONTACT_EMAIL=hello@billanta.com deploy/deploy.sh` (empty: the
contact page shows no e-mail). Put the same value in the server `.env` too,
where the backend reads it for the Fakturoid import User-Agent.

Port 8090 is opened in ufw for access by IP. Once there is a domain behind
Cloudflare, switch to the Cloudflare block described in
`Caddyfile.billanta` and remove that rule.

## Checking the API keys

Run this after editing `.env` (and the `up -d` that follows). It checks
every key the backend container sees:

```bash
cd /opt/billanta
docker cp src/deploy/check-keys.mjs billanta-backend-1:/tmp/k.mjs && docker exec billanta-backend-1 node /tmp/k.mjs
```

It prints one line per key: `OK`, `FAIL <reason>` or `off (empty)`, and
exits with 1 if a filled key fails. It never prints a key or a response
body, only short error codes such as `invalid-input-secret`.

- Every variable named `*KEY*`, `*TOKEN*`, `*SECRET*`, `*PASSWORD*` or
  `*CLIENT_ID*` is checked for paste junk: terminal bracketed-paste markers
  (`ESC[200~`), control or invisible characters, surrounding whitespace or
  quotes. In Dec 2026 such markers broke the Turnstile secret for a week.
- Turnstile, Resend, Paddle (the API that `PADDLE_ENV` picks), Stripe,
  OpenAI, Anthropic, Telegram, WhatsApp and Companies House get one
  read-only request each (10 s timeout). Nothing sends mail or messages,
  writes or charges.
- OAuth client pairs, webhook secrets and internal secrets cannot be tested
  without a user or a signed request, so they only get the format check
  (`format ok (not live-tested)`). A pair with only one half filled fails.

Tests: `node --test deploy/check-keys.test.mjs < /dev/null`.

## Cleanup

`deploy/maintenance.sh` runs daily from the `ubuntu` crontab:

```
15 3 * * * /opt/billanta/deploy/maintenance.sh >> /opt/billanta/logs/maintenance.log 2>&1
```

Each run:

- takes a `pg_dump` into `backups/` and keeps 14 days of dumps (`KEEP_DAYS`).
  With `BACKUP_AGE_RECIPIENT` (an [age](https://age-encryption.org) public
  key) in `.env` the dump is encrypted for that key and saved as
  `.dump.age`. With `BACKUP_REMOTE` (an rclone `remote:path`) too, it is
  copied there and remote copies older than 60 days are deleted
  (`REMOTE_KEEP_DAYS`). The private key never goes on the server; restore
  with `age -d -i billanta-backup.key billanta-….dump.age | pg_restore …`;
- deletes logs older than 30 days;
- prunes unused Docker images, build cache and stopped containers older
  than 3 days.

The image and cache prune covers all three apps on the box.
