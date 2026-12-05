# Payout imports from creator platforms

Settings → Výplaty z platforem (`/settings/payout-imports`, backend
`src/payout-imports/`). A creator uploads the export of a platform that pays
them out, sees a preview, and confirms. Billanta creates **drafts only**
(`pending_review` invoices with `needs_attention`, expenses with
`needs_review`), one set per calendar month and currency. Every transaction
id goes into `payout_import_rows`, so a second upload of the same export, or
an overlapping one, creates nothing for rows already imported.

The research below was done on 2026-12-05 from the platforms' public pages.
None of them documents the column layout of its export, so the parsers read
columns by name with several aliases each (see `payout-csv.ts`) and the
fixtures in `src/payout-imports/fixtures/` are made up. Check the first real
export of each platform against them.

## Who sells to whom

| Platform | Model | Who the creator supplies | Documents Billanta creates |
|---|---|---|---|
| Tebex | Merchant of record, self-billing | Tebex Limited (UK) | Income draft to Tebex Limited, marked self-billed: it is never issued under the company's own number; the user records it with Tebex's invoice number |
| BuiltByBit | Merchant of record is Tebex | Tebex Limited (UK) | Same as Tebex |
| voxel.shop | **Unclear** | Buyers or Voxel Game Services LLC (US) | Income draft (summary of sales) and an expense draft for the platform and processor fees, both with a review note |
| Herohero | Not a merchant of record | Subscribers (B2C) | Income draft (monthly summary of subscriber payments) and an expense draft for Herohero's commission |
| Forendors | Not a merchant of record | Supporters (B2C) | Income draft (monthly summary) and an expense draft for Forendors' commission |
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
  settings page, `POST /v1/payout-imports/self-billed/:id`, needs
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
   invoice) is not covered by Banka. Needed?
