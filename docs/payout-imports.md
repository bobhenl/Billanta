# Payout imports from creator platforms

Bank → Výplaty z platforem (`/bank/payouts`; the old `/settings/payout-imports` redirects there; backend
`src/payout-imports/`). A creator uploads the export of a platform that pays
them out, sees a preview, and confirms. Billanta creates **drafts only**
(`pending_review` invoices with `needs_attention`, expenses with
`needs_review`), one set per calendar month and currency. Every transaction
id goes into `payout_import_rows`, so a second upload of the same export, or
an overlapping one, creates nothing for rows already imported.

The research below was done on 2026-12-05 and 2026-12-06 from the platforms'
public pages. Paddle and Gumroad document the columns of their export, so
their parsers read those exact columns (`payout-layouts.ts`) and refuse a
file without them. The other platforms don't, so their parsers read columns
by name with several aliases each (`payout-csv.ts`). All fixtures in
`src/payout-imports/fixtures/` are made up; check the first real export of
each platform against them.

## Who sells to whom

| Platform | Model | Who the creator supplies | Documents Billanta creates |
|---|---|---|---|
| Tebex | Merchant of record, self-billing | Tebex Limited (UK) | Income draft to Tebex Limited, marked self-billed: it is never issued under the company's own number; the user records it with Tebex's invoice number |
| BuiltByBit | Merchant of record is Tebex | Tebex Limited (UK) | Same as Tebex |
| voxel.shop | **Unclear** | Buyers or Voxel Game Services LLC (US) | Income draft (summary of sales) and an expense draft for the platform and processor fees, both with a review note |
| Herohero | Not a merchant of record | Subscribers (B2C) | Income draft (monthly summary of subscriber payments) and an expense draft for Herohero's commission |
| Forendors | Not a merchant of record | Supporters (B2C) | Income draft (monthly summary) and an expense draft for Forendors' commission |
| Paddle | Merchant of record (reseller), self-billing | Paddle.com Market Limited (UK), Paddle.com Inc. (US) for US buyers | Income draft to Paddle, marked self-billed, like Tebex |
| Gumroad | Merchant of record (reseller) since 2025 | Gumroad, Inc. (US) | Income draft to Gumroad, Inc. at the net amount in USD, issued by the creator |
| PayNow | Merchant of record (commercial agent) | PayNow Services, Inc. (US) | None yet: needs a sample export |
| CraftingStore | Not a merchant of record; money goes straight to the creator's own gateway | Buyers | None: sales come through the creator's PayPal, Stripe or Mollie |
| Lemon Squeezy | Merchant of record, closing on 2027-03-31 | – | None: the export has no fee or net column |
| Stripe, PayPal | Payment providers | – | Already covered by Banka (API sync and CSV upload, `src/bank-reconciliation`) |

### Tebex

- Tebex is the merchant of record. Tebex's guidance for accountants says EU
  creators sell the content only to Tebex Limited, a UK company, that the
  place of supply is therefore the UK and no VAT is charged by the creator,
  and that the creator's income is the trade price charged to Tebex, not the
  value of the sales to players. Tebex prepares the invoices for it in the
  Tebex Wallet on the creator's behalf.
  <https://docs.tebex.io/store/tebex-checkout/vat/information-for-accountants>
- Platform and gateway fees are deducted at the time of purchase; the rest
  settles into the wallet after about 14 days. Withdrawals to PayPal or a bank
  have their own fee. <https://docs.tebex.io/creators/tebex-checkout/how-payments-work>,
  <https://docs.tebex.io/creators/tebex-checkout/wallet>
- The payment export is a CSV, in UTC. Its columns are not documented.
  <https://docs.tebex.io/creators/tebex-control-panel/payments/payment-exports>

What Billanta does:

- Income = the sum of the net amounts (what reached the wallet) per month and
  currency, as one income draft to Tebex Limited (GB). Tebex buys and
  resells, so its platform and gateway fees are its margin, not a service
  to the creator: no expense is created for them. The preview still shows
  gross, tax and fees.
- The draft is flagged self-billed. `POST /invoices/:id/issue` refuses it
  (`self_billed_by_platform`); the user records it with Tebex's invoice
  number instead (list "Čeká na číslo faktury od platformy" on the same
  page, `POST /v1/payout-imports/self-billed/:id`, needs
  `invoices.issue`), which stores it as an issued,
  paid document with that number (`source = import`), CNB rate of the
  taxable date. No second invoice is ever issued for the same supply.
- VAT wording (CZ, payer or identified person): place of supply outside the
  Czech Republic, § 9 odst. 1 ZDPH. An identified person does not report a
  service to a non-EU business at all; a payer reports it in ř. 26.
- Review note: Tebex's page does not call the wallet invoices "self-billing".
  The user should check that the wallet invoice names them as the supplier
  and that its amount matches the draft.
- Withdrawal fees are not imported (they are on the bank side, and as a
  payment service they are probably exempt, § 54 ZDPH).

### BuiltByBit

- BuiltByBit's creator documentation says Tebex is the merchant of record for
  sales on BuiltByBit; buyers check out through Tebex and see Tebex on their
  statement. Each payment has a platform fee and a gateway fee.
  <https://creators.builtbybit.com/Sales-Tax-Compliance-c2e4f9845f1d45f29956867df4d56339>,
  <https://creators.builtbybit.com/fees>
- Treated like Tebex, with an extra review note: the pages don't say whether
  the creator's wallet invoices come from Tebex for BuiltByBit sales too.

### voxel.shop

- The Merchant Agreement is with Voxel Game Services LLC (governed by Arizona
  law). It charges a platform fee (2 % of the pre-tax product total by
  default, 4 % or 8 % optional) and a processor fee, and says the seller is
  solely responsible for taxes on income from sales. Payouts go through
  Stripe Connect or PayPal. <https://voxel.shop/merchant-agreement>
- The Purchase Agreement is between the buyer and Voxel, and Voxel must
  accept every order, but it also says Voxel does not control the products
  and creators support them. It does not say who the seller of record is or
  who collects VAT. <https://voxel.shop/purchase-agreement>
- The developer API only lists the buyers of one resource; there is no
  payout or transaction endpoint. <https://voxel.shop/wiki/api>

What Billanta does: the agent model as the default (income = gross before
fees, minus any tax Voxel collected; fees = expense from a US supplier), both
as drafts with a review note that explains the other reading (Voxel resells:
then the income is the net amount, invoiced to Voxel, and there is no fee
expense). The fee expense is a service from outside the EU: for a payer or
identified person it is marked reverse charge at the standard rate (DPHDP3
ř. 12/13); for a non-payer the note says that buying a service from abroad
can make them an identified person (§ 6h ZDPH).

Sales to consumers abroad as the seller of record would mean OSS or foreign
VAT above the EU threshold of EUR 10 000 a year (§ 10i ZDPH). The review note
says so.

### Herohero

- The creator sells to the subscribers; the income is from the subscribers,
  not from Herohero, which connects them. Herohero charges 10 % + VAT and
  issues a monthly invoice for it (page 1) together with a "doklad o příjmu"
  for the subscriber payments (page 2), which is not a tax document.
  Creators must never issue an invoice to Herohero. App Store sales are the
  exception (Herohero is the buyer there).
  <https://help.herohero.co/cs/articles/9681333-uctovani-a-dane>
- Payouts through Stripe on the first business day of the month. The
  payments of a payout are in a report that opens in Google Sheets (Settings
  → Payout → Invoices), which can be downloaded as CSV.
  <https://help.herohero.co/cs/articles/9685708-prijimani-plateb>

What Billanta does: an income draft per month and currency (gross subscriber
payments) to a summary customer "Herohero – předplatitelé (souhrn)", and an
expense draft for the commission from Herohero a.s. at 21 % VAT included.
The review note asks to match the expense to Herohero's commission invoice
(number, amount) and mentions that the commission is deductible only with
actual expenses, not with flat-rate expenses or the flat tax.

### Forendors

- Operated by NEBUDE s.r.o., IČO 09650504, Praha 7. Supporters contract
  directly with the creator; Forendors connects them and is not a party to
  that contract. The creator issues the invoices to supporters (optionally
  through Forendors' invoicing system). Forendors sends the creator a tax
  document for its commission. Payouts monthly, in arrears, only to a Czech
  account. <https://www.forendors.cz/vop>
- Commission 15 % on subscriptions and 20 % on one-off payments, VAT
  included, with minimum fees. <https://forendors.cz/cenik>

What Billanta does: like Herohero (summary income draft, commission expense
from NEBUDE s.r.o. at 21 % VAT included), with a note that supporters who got
an invoice from Forendors' system in the creator's name must not get a second
one.

### Paddle

- Paddle's terms make it a reseller: the supplier appoints Paddle to resell
  its products, Paddle is the seller to the buyer, and the supplier must not
  invoice buyers (§ 2.1, § 4.1, § 10.1). The reselling company is Paddle.com
  Inc. (US) for US buyers, Paddle Payments Limited (Ireland, 572448) for
  suppliers in the UK and Isle of Man, and Paddle.com Market Limited
  (England and Wales, 08172165, 30 Old Bailey, London EC4M 7AU) otherwise.
  § 7.3 agrees to self-billed invoicing of the supplier fees. Payouts in USD,
  EUR, GBP, CAD or AUD. <https://www.paddle.com/legal/terms>
- The creator does not invoice Paddle: Paddle issues a "reverse invoice" for
  every payout, and the creator should not charge Paddle VAT.
  <https://www.paddle.com/help/manage/get-paid/do-i-need-to-invoice-paddle-for-my-payout>,
  <https://www.paddle.com/help/manage/get-paid/should-i-charge-paddle-vattax-for-payouts>
- The payout reconciliation report is documented column by column: one row
  per balance movement (`sale`, `refund`, `credit`, `chargeback`,
  `chargeback_reverse`, `chargeback_warning`, `chargeback_warning_reverse`,
  `rebate`, `swift_fee`), a `direction` of `in` or `out`, amounts in the
  balance currency, dates in UTC.
  <https://developer.paddle.com/build/reports/payout-reconciliation>

What Billanta does: like Tebex. The amount is `balance_movement_in_balance_currency`
with the sign from `direction`; gross is `total_gross_in_balance_currency`,
tax `tax_in_balance_currency`, and the fee is what is left. `rebate` and
`swift_fee` rows belong to the payout, not to a sale, and are skipped. A
refund shares its sale's `transaction_id`, so the row id adds the
`adjustment_id` (or the movement type). The customer is Paddle.com Market
Limited; the review note says to change it if the reverse invoice comes from
Paddle.com Inc.

### Gumroad

- Gumroad, Inc. (548 Market St, PMB 41309, San Francisco, CA 94104). Under
  its terms the creator appoints Gumroad as a reseller, Gumroad is the
  merchant of record and the creator must not invoice buyers (§ 1.1, § 6.1);
  Gumroad keeps its fee and pays the rest in USD (§ 6.4, § 9). Nothing says
  that Gumroad issues invoices on the creator's behalf, so the creator
  invoices Gumroad. <https://gumroad.com/terms>
- Merchant of record since 1 January 2025; creators report the sales as
  sales to a retailer for resale. Gumroad handles EU and UK VAT.
  <https://gumroad.com/taxes>, <https://gumroad.com/help/article/10-dealing-with-vat>
- Each payout on the Payouts page has a CSV, with dates in UTC.
  <https://gumroad.com/help/article/269-balance-page>. Its columns are
  `Type, Date, Purchase ID, Item Name, Buyer Name, Buyer Email, Taxes ($),
  Shipping ($), Sale Price ($), Gumroad Fees ($), Net Total ($)`, followed by
  subtotal and total rows. Gumroad's own source code is public and defines
  them: <https://github.com/antiwork/gumroad> (`app/services/exports/payouts/`).

What Billanta does: an income draft per month to Gumroad, Inc. at the net
amount (`Net Total ($)`), not self-billed. Refunds, chargebacks and credits
are separate rows with their own id (type + purchase + date). PayPal and
Stripe Connect payout rows are skipped as withdrawals; "Payout Fee" and
"Technical Adjustment" belong to the payout and are skipped too. The
`Taxes ($)` column is the creator's own sales tax from before 2025, so tax is
taken as zero. Sales from before 2025 (creator as the seller) get a note to
check them separately.

### Polar, FastSpring, Google Play, App Store

All four are merchants of record. Parsers and fixtures are in
`apps/backend/src/payout-imports/payout-layouts.ts`; the research behind
them is in [imports/import-sources-research.md](imports/import-sources-research.md).

- **Polar** (Polar Software, Inc., US): Finance → Income export. Polar
  issues a reverse invoice for each payout, so the draft is self-billed.
  Tax and fees come negative; fees are read as absolute values because
  their sign is not documented.
- **FastSpring** (Bright Market, LLC, US): Line Item Detail report, Income
  as gross and Amount as net. The date format and delimiter are not
  documented; the fixture uses ISO dates. Confirm with a real export.
- **Google Play** (Google Commerce Limited, IE): monthly Earnings CSV. One
  order is several rows (charge, Google fee, tax), added up per order.
- **App Store** (Apple Distribution International Ltd, IE): financial
  report, tab-separated `.txt`. Extended Partner Share is the net; total
  rows are skipped.

The creator invoices Google, Apple and FastSpring. Outside the EU (and to
Polar and FastSpring in the US) the draft says the customer accounts for
the tax; to the Irish entities it carries the EU reverse-charge and EC
Sales List note.

### Researched, not imported

- **PayNow** (paynow.gg): PayNow Services, Inc., a Pennsylvania corporation
  (West Chester, PA, US). The creator agreement makes PayNow the merchant of
  record and the creator's commercial agent, and PayNow collects and remits
  the taxes. Nothing mentions self-billing. Payouts settle in the store's
  currency. <https://paynow.gg/legal/creator-agreement>. The dashboard
  exports transactions as CSV (Billing → Payouts → Transactions → Export),
  but the columns are not documented; the screen shows ID, Type,
  Description, Amount, Completed At and a breakdown into gross, taxes,
  gateway fees, platform fees and net.
  <https://docs.paynow.gg/guides/payments-and-payouts/transactions/>.
  Needs a sample export before a parser is written.
- **CraftingStore** (craftingstore.net): CloudProtected, trading as
  CraftingStore, Netherlands, KvK 73584088. Payments go straight to the
  creator's own PayPal, Stripe or Mollie account; CraftingStore is never in
  the middle and charges a monthly plan, not a commission.
  <https://craftingstore.net/terms>,
  <https://craftingstore-docs.pages.dev/payment-gateways/how-do-payments-work>.
  Nothing to import: the sales are in Banka through the gateway, and the plan
  is an ordinary expense.
- **Lemon Squeezy**: merchant of record, but closed to new sign-ups and
  shutting down on 2027-03-31. The orders export lists price, discount, tax
  and total, but no fees, net or refund status, so the income can't be
  worked out from it. <https://docs.lemonsqueezy.com/help/orders/exporting-orders>
- **Creem** (Armitage Labs OÜ, Estonia): merchant of record with a reverse
  invoice per payout, but no CSV export is documented. Needs a sample
  export.
- **Ko-fi, Patreon**: not researched yet. Ko-fi pays into the creator's own
  PayPal or Stripe, so its sales are probably already in Banka.

### API connections

None was built. Tebex's plugin API lists gross payments, not the trade price
or wallet invoices; voxel.shop's API only lists buyers; Herohero and
Forendors have no documented API for creators. Stripe and PayPal are already
connected in Banka.

## Open questions for the owner

1. Tebex wallet invoices: please check one. Does it name you as the supplier
   and carry its own number? If yes, the self-billing flow is right; if not,
   the draft should be issued as your own invoice to Tebex Limited.
2. Cash basis: Billanta treats the money credited to the Tebex wallet as
   received on the last day of the month. If your tax adviser wants the
   withdrawal date instead, the payment date should move.
3. voxel.shop: ask Voxel who the seller of record is (and whether they
   collect VAT). The import defaults to the agent reading.
4. Stripe Managed Payments (Stripe as merchant of record, with a self-billed
   invoice) is not covered by Banka. Needed? It is also where Lemon Squeezy
   sellers are moving.
5. PayNow: a real transactions export (fake the buyer data if needed) would
   let us add PayNow the same way as Paddle.
6. Paddle: check one reverse invoice. Which Paddle company issues it, and
   does it carry its own number?
