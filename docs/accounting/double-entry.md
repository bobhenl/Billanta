# Podvojné účetnictví (phase 1)

Status: preview, not live. Off for every company unless the deployment lists
it in `ACCOUNTING_PREVIEW` (comma-separated tenant ids, or `all`) **and** an
owner or admin turns it on. Only Czech companies with CZK as home currency.
Not mentioned on marketing pages, pricing or the changelog.

Code: `apps/backend/src/accounting/`, migration `0150_double_entry_ledger.sql`,
page `apps/frontend/app/[locale]/(dashboard)/reports/accounting/`.

## Principles

- **The ledger is derived from documents.** Invoices, expenses and bank
  transactions stay the source of truth. Posting only reads them; it never
  writes to an invoice, expense or bank transaction.
- **Entries are never edited or deleted.** The app role has no `UPDATE` or
  `DELETE` on `journal_entries` / `journal_lines` (only `reversed_by_entry_id`
  can be set once, by a trigger-checked update). A correction is a storno
  (same lines, minus amounts, i.e. červený storno) plus a new entry.
- **Every entry balances.** Checked in code (`assertBalanced`) and in the
  database: deferred constraint triggers refuse an entry with fewer than two
  lines or with Má dáti ≠ Dal. The posting run forces the check before it
  answers (`SET CONSTRAINTS … IMMEDIATE`).
- **Tenant isolation by RLS only**, like every other table (`ENABLE` +
  `FORCE` + `tenant_isolation` policy).

## Data model

| Table | What |
|---|---|
| `ledger_settings` | One row per company: `enabled_at` (the flag), `locked_through` (period lock, forward only, trigger-checked). |
| `ledger_accounts` | Účtový rozvrh: `code` (`221` or `221.001`), `synthetic`, `name`, `kind` (A/P/N/V/Z/U), `is_system` (seeded), `active`. |
| `journal_entries` | Header: per-company `number`, `entry_date`, `period` (YYYYMM, CHECK), `description`, `document_ref`, `source_type` + `source_id`, `fingerprint`, `reverses_entry_id` / `reversed_by_entry_id`. |
| `journal_lines` | `account_id`, `side` D/C, `amount` CZK, optional `currency` + `foreign_amount` + `rate` (all or none). |

The table name `accounts` is taken by NextAuth, hence `ledger_*`.

Relation to existing tables: `source_type` / `source_id` point at
`invoices.id` (issued invoice, credit note, or `cash_payment` for its cash
settlement), `expenses.id` and `bank_transactions.id`. No foreign key on
purpose: the ledger must outlive a deleted draft or a re-imported statement,
and a missing source simply gets a storno on the next run.

## Chart of accounts

Seeded from the směrná účtová osnova (vyhláška 500/2002 Sb.), classes 0–7,
with the analytics the posting rules need (`chart-of-accounts.ts`):
211.001 pokladna, 221.001/002/003/009 banka by currency, 311.001
odběratelé, 321.001 dodavatelé, 324 přijaté zálohy, 343.1xx DPH na vstupu
and 343.2xx na výstupu (21 %, 12 %, other), 343.900 vypořádání, 501.00x,
518.00x, 512, 563/663 kursové rozdíly, 602.001 tržby za služby. Seeding is
`ON CONFLICT DO NOTHING`, so later releases can add accounts. A company can
add its own analytics (`NNN.xxx`) under an existing synthetic account; they
inherit its kind. Seeded accounts cannot be renamed.

## Posting rules

All amounts in whole haléře; foreign documents carry currency, amount and rate
on each line.

| Source | Entry |
|---|---|
| Issued invoice (VAT payer) | 311.001 / 602.001 base, 311.001 / 343.2xx VAT by rate. DUZP (else issue day). |
| Issued invoice (not a payer), reverse charge | 311.001 / 602.001 whole amount, no 343. |
| Credit note | Same sides, minus amounts. |
| Expense, payer | cost (by category) / 321.001 base, 343.1xx / 321.001 VAT. |
| Expense, reverse charge, payer | cost / 321.001 base, 343.1xx / 343.2xx self-assessed VAT. |
| Expense, reverse charge, identified person | cost (base + VAT) / 321.001 base and / 343.2xx VAT. |
| Expense, not a payer | cost / 321.001 whole amount. |
| Bank payment of an invoice | 221.x / 311.001; bank side at the payment day's ČNB rate, receivable at the invoice's booking rate, difference 663 (gain) or 563 (loss). |
| Bank payment of a proforma | 221.x / 324 at the payment day's rate. |
| Bank payment of an expense | 321.001 / 221.x, same rate logic. |
| Cash invoice marked paid (CZK, no bank match) | 211.001 / 311.001 on the paid day. |

Booking rate: the rate stored on the document (it was issued with it; § 24
ZoÚ allows a daily or fixed rate), otherwise the ČNB rate of its day.

Not posted yet (reported as "skipped" and left as they are): sealed
(encrypted) amounts, a missing ČNB rate, expenses waiting for review and
their payments, payments in another currency than their document, payments
matched to a quote.

## Idempotency and corrections

`POST /v1/accounting/sync` (one run per company at a time, advisory lock):

1. Build the desired entry for every source; fingerprint = SHA-256 of the day
   and the lines (wording excluded).
2. A partial unique index allows one live entry per `(source_type, source_id)`.
3. Same fingerprint: nothing. Different: storno + new entry. Source gone
   (invoice cancelled, payment unmatched): storno. Skipped source: untouched.

Re-running posts nothing twice (`sync-plan.spec.ts`).

## Period locking

`locked_through` moves forward only (DB trigger) and only to a day that has
ended. Nothing may be inserted on or before it (DB trigger). A storno or a
posting that belongs to a locked day is booked on the first open day, which
is how corrections of a closed period are done in practice.

## Reports

`GET /v1/accounting/journal` (deník, paged), `/ledger?account=` (hlavní
kniha with opening balance and running balance; a synthetic code includes
its analytics), `/trial-balance` (obratová předvaha: opening, turnovers,
closing per synthetic and analytic account). Balance sheet accounts open
from the beginning, cost and revenue accounts from 1 January of the range's
year (until the year-end closing exists).

Access: reading follows the `reports` permission area, syncing needs
`reports` write, `settings/*` (enable, disable, lock) is owner/admin only.

## Phase 2 and later

- Rozvaha and výkaz zisku a ztráty from the trial balance.
- Roční uzávěrka: closing of 5xx/6xx to 710, 702/701, opening entries.
- Odpisy (majetek 0xx, 551) with a fixed-asset register.
- DPH přiznání tie-in: settle 343.1xx/343.2xx to 343.900 per period and check
  against the VAT export.
- Settling proforma advances (324) against the final invoice, payment fees
  (568), 604 vs 602 by item type, editable posting mapping, manual entries,
  opening balances for companies switching from another system.
