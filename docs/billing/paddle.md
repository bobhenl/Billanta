# Paddle billing

Paddle can take over card payments for Billanta's own subscriptions (start,
plus, business) as merchant of record. Paddle then sells to the customer,
issues the invoice and handles VAT. Stripe stays the default. Paddle is off
until the env keys below are set, so without them nothing changes.

Scope: the plan subscription, monthly/yearly switching, recurring add-ons
and credit packs. A Paddle customer changes the card, billing details or
cancels in the Paddle portal (the "Manage subscription" button) or with the
cancel button on our billing page.

- **Packs** are one-time Paddle transactions. The pack is credited only by
  the verified `transaction.completed` webhook, from the items Paddle
  charged (not from `custom_data`), at most 20 of one pack per order. The
  `tenant_packs.reference` is `paddle:<txn id>:<pack>` and unique, so a
  redelivery credits nothing.
- **Recurring add-ons** are extra items on the plan's Paddle subscription,
  on the add-on price for the subscription's interval and currency. More
  units are charged at once (`prorated_immediately`, and
  `on_payment_failure: prevent_change` keeps the subscription as it was
  when the payment is declined). Fewer units, or removing one, are credited
  on the next bill (`prorated_next_billing_period`). More units need an
  active subscription, not a trial. The subscription webhooks keep
  `tenant_addons` in step with what Paddle bills; the row is keyed
  `paddle:<sub id>:<add-on>` in `stripe_item_id`.
- **Monthly/yearly switch** replaces the plan item with the plan's price for
  the other interval (same currency and price tier) and moves every add-on
  to its price for that interval, charged at once with proration. A
  scheduled cancellation or a past-due subscription has to be resolved
  first.
- **Refunds**: see "Refunds" below.

A missing price key never falls back to another price: the backend answers
`price_not_configured` (HTTP 503), nothing changes, and the dashboard says
the item can't be bought by card yet.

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

A flat JSON object, value a `pri_…` id. Three kinds of key:

- plan: `plan.interval.CURRENCY` (below)
- pack: `pack.<pack>.<CZK|EUR>` (one-time price)
- add-on: `addon.<add-on>.<month|year>.<CZK|EUR>` (recurring price)

Keys are case-sensitive and the currency is upper case. An unknown key or a
value that is not a `pri_…` id is dropped, which means "not configured".

For plans:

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

The full key list for CZK and EUR (set only what exists in Paddle; packs
and add-ons are priced in CZK and EUR only):

```text
start.month.CZK     start.year.CZK     start.month.EUR     start.year.EUR
plus.month.CZK      plus.year.CZK      plus.month.EUR      plus.year.EUR
business.month.CZK  business.year.CZK  business.month.EUR  business.year.EUR

pack.documents.CZK          pack.documents.EUR
pack.ai_credits.CZK         pack.ai_credits.EUR
pack.api_requests.CZK       pack.api_requests.EUR
pack.vat_filings.CZK        pack.vat_filings.EUR
pack.accounting_export.CZK  pack.accounting_export.EUR

addon.extra_user.month.CZK     addon.extra_user.year.CZK
addon.extra_user.month.EUR     addon.extra_user.year.EUR
addon.extra_partner.month.CZK  addon.extra_partner.year.CZK
addon.extra_partner.month.EUR  addon.extra_partner.year.EUR
addon.company_slots.month.CZK  addon.company_slots.year.CZK
addon.company_slots.month.EUR  addon.company_slots.year.EUR
```

## Paddle catalog

Create these in Paddle (Catalog > Products). Every price **excludes tax**
("Tax: Excludes tax", API `tax_mode: external`): our list prices are
without VAT and Paddle adds the buyer's VAT on top. Tax category:
**Software as a service** (`saas`) for all of them, the same as the plans.
If the account does not have `saas` enabled, use **Standard digital goods**
(`standard`) and ask Paddle to enable `saas`. The prices are `PLAN_PRICES_MINOR`,
`PACKS` and `RECURRING_ADDONS` in `apps/backend/src/billing/plans.ts`; when
those change, change Paddle too. Set each price's quantity limit as given,
so the overlay can't sell more than our order cap.

### Plans (recurring, quantity 1 to 1)

One product per plan; a monthly and a yearly price per currency. A yearly
price is the per-month rate times 12.

| Product | Description | CZK month | CZK year | EUR month | EUR year |
|---|---|---|---|---|---|
| Billanta Start | Billanta subscription, Start plan. | 149 | 1 428 | 5.99 | 59.88 |
| Billanta Plus | Billanta subscription, Plus plan. | 289 | 2 868 | 11.99 | 119.88 |
| Billanta Business | Billanta subscription, Business plan. | 579 | 5 748 | 23.99 | 239.88 |

### Credit packs (one-time, quantity 1 to 20)

One product per pack, one one-time price per currency.

| Product | Description | CZK | EUR | Keys |
|---|---|---|---|---|
| Billanta: 10 documents | 10 more issued documents on the Free plan. Kept until used. | 49 | 2.00 | `pack.documents.*` |
| Billanta: 50 AI credits | 50 AI credits. Kept until used. | 99 | 4.00 | `pack.ai_credits.*` |
| Billanta: 10,000 API requests | 10,000 more API requests. Kept until used. | 49 | 2.00 | `pack.api_requests.*` |
| Billanta: VAT filing download | One more VAT filing download. | 49 | 2.00 | `pack.vat_filings.*` |
| Billanta: accountant export | One more accountant export on the Free plan. | 19 | 1.00 | `pack.accounting_export.*` |

### Recurring add-ons (quantity 1 to 50)

One product per add-on, four prices: monthly ("every 1 month") and yearly
("every 1 year", 12 times the monthly price, no discount) in CZK and EUR.

| Product | Description | CZK month | CZK year | EUR month | EUR year | Keys |
|---|---|---|---|---|---|---|
| Billanta: extra user | One more team member over the plan's seats. | 79 | 948 | 3.00 | 36.00 | `addon.extra_user.*` |
| Billanta: extra net-income partner | One more partner in the net-income split. | 29 | 348 | 1.00 | 12.00 | `addon.extra_partner.*` |
| Billanta: 10 more companies | Room for ten more companies under one owner. | 99 | 1 188 | 4.00 | 48.00 | `addon.company_slots.*` |

Paddle wants one billing cycle per subscription, so an add-on always uses
the price for the plan's interval, and the switch moves both together.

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

## Refunds

Refunds are made in the Paddle dashboard. The backend applies an approved
refund or chargeback once, even when both `adjustment.created` and
`adjustment.updated` arrive approved (a second `subscription_events` row,
`adjustment-applied:<adj id>`, guards it). It first fetches the refunded
transaction from Paddle; if that fails, the delivery fails before it is
recorded and Paddle sends it again.

- **Pack**: the refunded units are taken back from what is left of that
  pack: all of them for a full refund, the refunded share rounded up for a
  partial one. Units already used stay used. (The app role may only raise
  `tenant_packs.used`, so a refunded pack is booked as used up.)
- **First plan payment, refunded in full** (the transaction our checkout
  created, `origin: web`): the subscription is cancelled in Paddle at once
  and the company drops to Free, as the refund policy says. If the cancel
  call fails, it is logged as an error and someone has to cancel it in
  Paddle by hand.
- **Anything else** (a renewal, a partial refund of the first payment): the
  subscription keeps running. A pending referral reward is voided for
  every approved refund, as before.

## Checkout flow

1. The billing page asks the backend for a checkout. The backend creates a
   Paddle transaction for the plan's price and returns its checkout URL.
2. That URL is `https://<site>/<locale>/pay?_ptxn=txn_…`. The page loads
   Paddle.js and opens the overlay checkout.
3. After payment the customer lands on `/<locale>/billing?checkout=success`.
   The plan switches when `subscription.created` / `transaction.completed`
   arrive.

A pack goes the same way through `/<locale>/pay/pack?_ptxn=txn_…` and
lands on `/<locale>/billing?pack=success#addons`; the pack shows once
`transaction.completed` arrives. Add-ons and the interval switch need no
checkout: they change the running subscription, charged to the card on
file.

The `/pay` page sits outside the dashboard, which keeps its strict CSP. No
change to `next.config.mjs` is needed.

## What the owner does in Paddle

1. Create the Paddle account (sandbox first) and finish the seller
   verification.
2. Approve the website domain (Checkout > Website approval) and set the
   default payment link to `https://<site>/cs/pay`.
3. Create the products and prices from "Paddle catalog" above and put the
   ids into `PADDLE_PRICE_IDS`.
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
6. Buy a pack: the overlay opens on `/pay/pack`, and after payment the pack
   shows in the add-ons section. Refund it in Paddle: nothing of it is left.
7. Add an extra user on an active monthly subscription: Paddle charges the
   prorated amount and the add-on shows on the billing page. Lower it: no
   charge now, a credit on the next bill.
8. Switch the subscription to yearly and back, with an add-on on it. Check
   in Paddle that the plan item and the add-on item both changed price.
   This has not been tried against the real API yet: replacing the items
   with prices of another billing cycle is what Paddle documents, but
   confirm it here first.
9. Refund the first payment of a new subscription in full: the
   subscription must end at once and the company must drop to Free.
