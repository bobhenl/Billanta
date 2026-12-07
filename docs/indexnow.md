# IndexNow and webmaster verification

## What

[IndexNow](https://www.indexnow.org/documentation) lets us tell search
engines that a URL is new or changed instead of waiting for them to re-read
the sitemap. One POST to `api.indexnow.org` reaches Bing, Yandex, Seznam,
Naver and Yep. Google does not take part; it keeps using the sitemap.

The backend job (`apps/backend/src/indexnow/`) runs at :07 and :37 every
hour:

1. Reads `/sitemap.xml` and every shard it lists.
2. Keeps only https URLs on the site's own host.
3. Compares them with the `indexnow_sent` table (migration 0149): a URL is
   sent when it is new to the sitemap or its `lastmod` changed (blog posts,
   changelog pages). Static pages have no `lastmod`, so they go out once.
4. POSTs them in batches of up to 10,000, records each accepted batch, and
   drops URLs that left the sitemap from the table (so they go out again if
   they come back).

The first run sends the whole sitemap once (a few thousand URLs). That is a
one-time backfill; after it only changes go out. Removals are not reported:
the engines find a 404 on their own. There is no hook on publishing; a new
blog post goes out on the next run after the sitemap shows it.

Answers: 200 and 202 are success. 429 waits for `Retry-After` (at least a
minute, an hour without the header), 403 (key not verified yet) waits an
hour, 400/422 wait six hours, 5xx and network errors just retry on the next
run. Failures are logged as warnings and never crash anything.

## Switches

| Variable | Default | Meaning |
|---|---|---|
| `INDEXNOW_ENABLED` | `false` | Turns the job on. It also needs `NODE_ENV=production` and an https `NEXT_PUBLIC_SITE_URL` that is not localhost, so dev and staging never ping. |
| `INDEXNOW_SITEMAP_ORIGIN` | site URL | Where the sitemaps are read from. Production compose sets `http://frontend:3000` so the read skips Cloudflare. |

To turn it on in production, set `INDEXNOW_ENABLED=true` in `/opt/billanta/.env`
and restart the backend.

## Key

The key is `d656a5b395f86ff8ee4d1be66a1d12ba`, served as plain text at
`https://billanta.com/d656a5b395f86ff8ee4d1be66a1d12ba.txt` from
`apps/frontend/public/`. It is public by design. The same value is the
`INDEXNOW_KEY` constant in `apps/backend/src/indexnow/indexnow.ts`, and a spec
checks that the two agree. To rotate it, rename the file and change the
constant in one commit.

## Verification tags

`apps/frontend/lib/seo.ts` (`SITE_VERIFICATION`) puts these on every page
through the root `[locale]` layout:

- `msvalidate.01` for Bing Webmaster Tools
- `yandex-verification` for Yandex Webmaster

## How to check

- `curl https://billanta.com/d656a5b395f86ff8ee4d1be66a1d12ba.txt` returns
  the key, with no redirect.
- Backend log: `indexnow: N URL(s) in M batch(es)` after a run that sent
  something, a warning on any failure.
- Bing Webmaster Tools > IndexNow: submitted URLs appear within a day or so,
  with their source and status. Yandex Webmaster > Indexing > Recrawl
  pages shows IndexNow pings too.
- `SELECT count(*), max(sent_at) FROM indexnow_sent;` on the database.
