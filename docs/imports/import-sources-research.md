# Import sources: banks and payout platforms

File imports only. Billanta reads what the user downloads from their bank
or platform; nothing here logs in anywhere. API connections that would be
worth building later are listed at the end.

Status: **built** means a parser, a fictitious fixture and a spec exist.
**Needs a sample** means the export columns are not documented publicly, so
no parser was written; a real export (buyer data faked) is enough to add it.

## Bank statement formats

| Format | Who uses it | Shape | Status |
|---|---|---|---|
| camt.053 (ISO 20022 XML) | Every SEPA bank, CZ/SK default | XML, UTF-8, ISO dates, dot decimals | built before |
| camt.052 / camt.054 | Intraday reports and credit notifications (DE, AT, NL, CZ business banking) | Same XML family, `Rpt` / `Ntfctn` instead of `Stmt` | **built** (shares the camt053 source, so a report and a later statement dedupe) |
| GPC / ABO | CZ and SK banks | Fixed width, windows-1250 | built before |
| MT940 | DE, AT, NL, PL, HU, RO business banking, DATEV users | SWIFT text, `:61:` lines `YYMMDD[MMDD]C/D amount,dd`, `:86:` details (German `?20`–`?33` subfields, Dutch `/NAME/…/REMI/`) | **built** (`.sta`, `.mt940`, `.940`, `.txt`) |
| OFX / QFX | US and UK banks, Quicken / YNAB users, some FR banks | SGML (1.x) or XML (2.x), `STMTTRN` with signed `TRNAMT` and `FITID` | **built** (new `ofx` bank source, migration 0150) |
| CFONB 120 | FR banks | Fixed width, 120 chars | research only: little demand among current users |
| Norma 43 | ES banks | Fixed width | research only |

Detection is by content first (XML root, `:20:`/`:61:` tags, `OFXHEADER` or
`<OFX>`), then by extension, in `detectBankStatementFormat`
(`packages/cz-compliance/src/bank-statements.ts`).

## Foreign bank CSV exports

CSV exports have no standard, so each bank gets a layout keyed on its exact
headers (`apps/backend/src/bank-reconciliation/bank-csv-layouts.ts`), and
generic header aliases in DE, PL, ES, IT, FR and HU catch the rest.

| Bank | Country | Delimiter / encoding | Dates, decimals | Sign | Status |
|---|---|---|---|---|---|
| N26 | DE, AT, ES, IT, FR | `,` UTF-8 | ISO, dot | signed amount; headers in EN, DE or FR | **built** |
| bunq | NL, DE | `;` or `,` UTF-8 | ISO, dot | signed | **built** |
| ING | NL | `;` or `,` | `YYYYMMDD`, comma | `Af`/`Bij` column | **built** |
| ING | DE | `;` with a preamble | `DD.MM.YYYY`, comma | signed | **built** |
| Deutsche Bank | DE | `;` with a preamble, DE or EN headers | DE `DD.MM.YYYY`, EN `MM/DD/YYYY`; comma or dot | Soll/Haben columns | **built** |
| Sparkasse (CSV-CAMT) | DE | `;` | `DD.MM.YY`, comma | signed; pending rows skipped | **built** |
| Commerzbank | DE | `;` | `DD.MM.YYYY`, comma | signed | **built** |
| George (Erste) | AT | `;` or `,` | `DD.MM.YYYY`, comma | signed | **built** |
| mBank | PL | `;`, windows-1250 or UTF-8, preamble | ISO, comma, `PLN` suffix | signed | **built** |
| Monzo | UK | `,` UTF-8 | `DD/MM/YYYY`, dot | signed | **built** |
| Starling | UK | `,` UTF-8 | `DD/MM/YYYY`, dot | signed, currency in the amount header | **built** |
| Chase | US | `,` | `MM/DD/YYYY`, dot | signed | **built** |
| Bank of America | US | `,` with a summary block | `MM/DD/YYYY`, dot | signed | **built** |
| Revolut, Wise, Stripe | all | – | – | – | built before |
| Raiffeisen ELBA, OTP | AT, HU | no header row | – | – | needs a sample: positional columns change between versions |
| Santander, BBVA, Intesa Sanpaolo | ES, IT | XLSX only | – | – | needs a sample; MT940 or camt.053 is the better path |
| PKO BP, Česká spořitelna George CSV | PL, CZ | – | – | – | needs a sample: headers not published |

UTF-16 exports (some Windows banking tools) are now decoded by BOM, and the
preamble scan goes up to 60 lines for exports with a long account summary.

## Payout platforms

All the platforms below are merchants of record (MoR): they sell to the
buyer in their own name and buy from the creator. The creator's income is
one invoice per month to the platform for the net amount.

| Platform | Legal party | Export | Columns used | Self-billed | Status |
|---|---|---|---|---|---|
| Tebex, BuiltByBit, Paddle, Gumroad | – | – | – | – | built before |
| Polar (polar.sh) | Polar Software, Inc., US | Finance → Income, CSV | Created At, Type, Gross, Net, Currency, Tax, Fees, Order ID | yes, reverse invoice per payout | **built** |
| FastSpring | Bright Market, LLC, US | Reports → Line Item Detail, CSV | Income (gross), Amount (net), Currency, Reference, Product, Type | no | **built**; date format and delimiter not documented, fixture uses ISO |
| Google Play | Google Commerce Limited, IE | Download reports → Financial → Earnings, monthly ZIP with CSV | Description (order id), Transaction Date, Transaction Type, Amount (Merchant Currency), Merchant Currency | no | **built**; rows summed per order |
| App Store | Apple Distribution International Ltd, IE | Payments and Financial Reports, tab-separated `.txt` per region | Start/End Date, Extended Partner Share, Partner Share Currency, Sales or Return, Apple Identifier, Country Of Sale | no | **built**; total rows skipped |
| PayNow (paynow.gg) | PayNow Services, Inc., US | Billing → Payouts → Transactions → Export | not documented; screen shows ID, Store, Type, Description, Net Amount, Completed At, Settles In | no | needs a sample |
| Lemon Squeezy | Lemon Squeezy, LLC (Stripe), US | orders CSV by e-mail | no fee, net or refund columns | yes | research only: the net can't be worked out, and the service closes on 2027-03-31 |
| Creem | Armitage Labs OÜ, EE | none documented | – | yes | needs a sample |
| Shopify Payments | – | payouts CSV | – | – | research only: Shopify is not MoR, needs a fee-only model |
| Etsy, eBay, Amazon | marketplace facilitators for VAT/sales tax only | monthly statements | – | – | research only: the seller stays the seller, so it needs a sales + fees model, not MoR |
| Upwork, Fiverr | the client is the customer, platform takes a service fee | earnings CSV | – | – | research only |
| Patreon, Ko-fi, Buy Me a Coffee | Patreon is MoR for some regions; Ko-fi and BMC pay straight to the creator's PayPal/Stripe | – | – | – | research only; Ko-fi and BMC sales are already in Banka through Stripe/PayPal |
| Steam, itch.io, Udemy, YouTube, Twitch | Steam and itch.io act as MoR or agent depending on settings | monthly reports | – | – | research only |
| Booking, Airbnb, Bolt, Uber, Wolt | commissionaire or agent models | statements | – | – | research only |
| Shoptet, WooCommerce, Heureka, Alza, Allegro | own shop or marketplace, no MoR | order exports | – | – | research only; overlaps with the migration importer |

## Priority (users × ease)

1. **MT940 and camt.052/054** – every German, Austrian and Dutch business
   account can export one; one parser covers hundreds of banks. Done.
2. **N26, bunq, ING, Revolut, Wise CSV** – the banks freelancers abroad
   actually open. Done (Revolut and Wise before).
3. **Polar, Google Play, App Store** – developer audience, clear columns.
   Done.
4. **OFX** – US and UK users, and anyone migrating from Quicken/YNAB. Done.
5. **Deutsche Bank, Sparkasse, Commerzbank, George, mBank** – large
   domestic banks with fixed headers. Done.
6. **FastSpring** – done; needs one real export to confirm dates.
7. **PayNow** – high interest among Minecraft creators, but needs a sample.
8. **Creem** – needs a sample.
9. **Shopify Payments, Etsy, Amazon** – big, but they need a different
   model (seller of record plus platform fees). Worth a separate design.
10. **CFONB, Norma 43, Raiffeisen ELBA, OTP** – small demand so far.

## API integrations for later

1. **Shopify** – a Shopify Partner account and a public app (or a custom
   app per store) with `read_shopify_payments_payouts` and `read_orders`.
2. **Google Play** – a Google Cloud service account invited in Play
   Console with financial data access; reports are read from the
   developer's Cloud Storage bucket.
3. **App Store Connect** – an API key (Issuer ID, Key ID, `.p8`) with the
   Finance role, created by the account holder; the Sales and Finance
   Reports API returns the same files.
4. **Polar and Paddle** – an organisation access token (Polar) or an API
   key with read permission on reports and payouts (Paddle Billing).
5. **eBay and Amazon** – an eBay developer account (Finances API, OAuth
   user token) and Amazon SP-API developer registration with the Finance
   role. Etsy would need an app key from the Etsy developer portal.
