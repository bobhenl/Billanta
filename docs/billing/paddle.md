# Paddle billing

Paddle can take over card payments for Billanta's own subscriptions (start,
plus, business) as merchant of record. Paddle then sells to the customer,
issues the invoice and handles VAT. Stripe stays the default. Paddle is off
until the env keys below are set, so without them nothing changes.

Scope today: the plan subscription itself. Add-ons, credit packs and
switching month/year from the dashboard still need Stripe. A Paddle customer
changes the card, billing details or cancels in the Paddle portal (the
"Manage subscription" button) or with the cancel button on our billing page.

## Env keys

All in the root `.env` (every container reads it). Names only here; the
values come from the Paddle dashboard.

| Key | Used by | What |
|---|---|---|
| `BILLING_PROVIDER` | backend | `paddle` switches card checkout to Paddle. Empty or anything else keeps Stripe. |
| `PADDLE_ENV` | backend, frontend | `sandbox` or `live` (default `live`). Picks the API host and the Paddle.js environment. |
| `PADDLE_API_KEY` | backend | Server-side API key. |
| `PADDLE_WEBHOOK_SECRET` | backend | Secret key of the notification destination. Also signs the tenant reference we put in `custom_data`. |
| `PADDLE_PRICE_IDS` | backend | JSON map of our plans to Paddle price ids (see below). |
| `PADDLE_CLIENT_TOKEN` | frontend | Client-side token for Paddle.js on the checkout page. Public by design, read at runtime. |

Paddle is used only when `BILLING_PROVIDER=paddle` **and** the API key,
webhook secret and at least one price id are set. If any is missing, card
checkout is reported as not configured.

### PADDLE_PRICE_IDS

A flat JSON object. Key: `plan.interval.CURRENCY`, value: a `pri_…` id.

- plan: `start`, `plus`, `business`
- interval: `month` or `year`
- currency: `CZK`, `EUR`, or one of the extra card currencies when those are
  turned on
- for a regional price tier, add `.high` or `.low` (`plus.month.USD.high`).
  A tier without its own key is not offered; we never fall back to the base
  price.

```json
{"start.month.CZK":"pri_…","start.year.CZK":"pri_…","plus.month.EUR":"pri_…"}
```

A plan/currency pair without a price id answers `currency_not_offered`.

## Webhook

Register one notification destination in Paddle (Developer tools >
Notifications):

- URL: `https://<site>/api/v1/billing/paddle/webhook`
- events: `subscription.created`, `subscription.updated`,
  `subscription.activated`, `subscription.past_due`, `subscription.paused`,
  `subscription.resumed`, `subscription.canceled`, `transaction.completed`,
  `adjustment.created`, `adjustment.updated`

The backend checks the `Paddle-Signature` header (HMAC-SHA256 over
`ts:raw body`, 60 s tolerance, constant-time compare) and stores each event
id in `subscription_events`, so Paddle retries are applied only once.

## Checkout flow

1. The billing page asks the backend for a checkout. The backend creates a
   Paddle transaction for the plan's price and returns its checkout URL.
2. That URL is `https://<site>/<locale>/pay?_ptxn=txn_…`. The page loads
   Paddle.js and opens the overlay checkout.
3. After payment the customer lands on `/<locale>/billing?checkout=success`.
   The plan switches when `subscription.created` / `transaction.completed`
   arrive.

The `/pay` page sits outside the dashboard, which keeps its strict CSP. No
change to `next.config.mjs` is needed.

## What the owner does in Paddle

1. Create the Paddle account (sandbox first) and finish the seller
   verification.
2. Approve the website domain (Checkout > Website approval) and set the
   default payment link to `https://<site>/cs/pay`.
3. Create one product per plan (start, plus, business) and a monthly and a
   yearly price per currency you want to sell in. Put the ids into
   `PADDLE_PRICE_IDS`.
4. Create a server API key (permissions: transactions, subscriptions,
   customers, customer portal sessions) and a client-side token.
5. Add the notification destination above and copy its secret key.
6. Put the keys into the server `.env` and restart the backend and frontend.

## Testing in the sandbox

1. Set `PADDLE_ENV=sandbox` and the sandbox key, token, secret and price ids.
2. The sandbox needs an approved domain too, and Paddle can't call
   `localhost`. Use a tunnel (e.g. `cloudflared tunnel --url
   http://localhost:3100`) and set the site URL to the tunnel address, or
   test on a staging host.
3. Start a checkout from the billing page and pay with a Paddle test card
   (see Paddle's "Test payment methods" docs, e.g. `4242 4242 4242 4242`,
   any future date, CVC `100`).
4. Check that the plan changes, that "Manage subscription" opens the Paddle
   portal and that cancelling shows the end date of the paid period.
5. In Notifications you can replay an event; the second delivery must be
   skipped as a duplicate.
