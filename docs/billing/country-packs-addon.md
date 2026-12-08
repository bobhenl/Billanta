# Country packs as a paid add-on (proposal)

Status: **proposal only, not implemented.** No code reads a
`COUNTRY_PACKS_PAID` flag yet, and nothing changes who can pick a country:
that stays `EXTRA_COUNTRIES` (see `docs/country-packs.md`). This page says
what a paid pack would contain, what it would cost and how it would plug into
the add-on code, so the owner can decide before anyone builds it.

## The legal frame

Regulation (EU) 2018/302 (geo-blocking), art. 4(1)(b), forbids different
general conditions of access, prices included, by a customer's nationality,
place of residence or place of establishment, for electronically supplied
services. Billanta is one. So:

- **One price for every pack and every buyer.** No "Germany costs more than
  Poland", and no price picked from the company's registered country.
- **Every company can buy every pack.** A Czech company that invoices German
  customers may want the German pack (XRechnung for a German public buyer),
  and a German company may want the Polish one. The add-on is a feature
  bundle named after a country, not a surcharge on companies from that
  country.
- **The free baseline is the same for everyone.** Whatever a pack company
  gets for free, a CZ/SK company gets too, and the other way round. The
  CZ/SK features are part of the base product for every buyer, wherever it
  is registered.

Outside the EU/EEA the regulation does not apply, but one price everywhere
keeps the add-on simple; country price tiers stay a plan matter
(`PLAN_COUNTRY_TIERS`).

This needs a short check by a lawyer before launch, mainly on the third
point: that free CZ/SK compliance next to paid foreign packs is product
scope and not a condition tied to the place of establishment.

## Free baseline (stays free for every company)

Everything a company needs to issue a correct invoice in its own country.
Taking any of it away would make the plan itself unfit for that country,
and features already shipped for free stay free.

- picking the country in the welcome setup (where `EXTRA_COUNTRIES` allows)
- tax ID fields, labels and checksums, on the company and on contacts
- VAT rates in force on the date, the standard rate as the default
- home currency, its official exchange-rate source, document language
- invoice content checks (`checkPackRequirements`) and the legal wording
  (reverse charge, small business note)
- payment QR where the pack lists one (EPC, Swiss QR-bill)
- public holidays for due dates, regional ones included
- the e-invoice **files** already downloadable today (XRechnung / ZUGFeRD
  for DE and FR, RO e-Factura and IT SDI XML)

## What a paid pack adds

Work that saves time or connects to a state system, beyond a correct
invoice. Per country, where it exists:

| Part | Example | Today |
|---|---|---|
| E-invoicing delivery | Sending through KSeF (PL), NAV Online Számla (HU), RO e-Factura upload, SDI, Peppol, instead of downloading a file and uploading it by hand | not built |
| Tax calendar and reminders | Pack deadlines on the dashboard and in the weekly digest, mark done / mute | built for 14 countries, free today |
| VAT return summary | The pack's return boxes filled from the period's documents, read-only | not built |
| Local bank formats | Statement import and payment orders in the country's bank formats | not built |
| Local accountant exports | Formats of the main local accounting programs (DATEV for DE, …) | not built |
| Priority fixes | Rate or rule changes in that country handled first | process, not code |

The tax calendar is free today. The proposal keeps it free for countries
that already have it (it shipped free) and puts only the new parts behind
the add-on. A pack with no paid part built yet is not sold.

## Price

**99 Kč / 4 € a month per pack, without VAT,** the same as
`company_slots`, and twelve times that a year, like every recurring
add-on. The same for every country and every buyer.

Why this level: a pack's paid parts replace hand uploads and a spreadsheet
of deadlines, worth a few euros a month to a small company, and it sits
under the Start plan (5.99 €) so it doesn't feel like a second plan. A
country with real e-invoicing delivery (KSeF, NAV) costs us more to run
than one with only reminders, but a different price per country is exactly
what the regulation forbids, so the one price has to carry the dearer
packs. If that doesn't add up, raise the single price for everyone.

Bank transfer adds `BANK_TRANSFER_SURCHARGE_PERCENT` as for any add-on.

## How it plugs into the code

Recurring add-ons live in `RECURRING_ADDONS` (`apps/backend/src/billing/plans.ts`),
keyed by add-on, with `units`, a CZK/EUR price and the plans that take it.
A country pack needs one more dimension, the country:

1. **Add-on key.** One entry, `country_pack`, priced 9900 CZK / 400 EUR,
   plans start, plus and business. Free is left out, like `extra_user`.
2. **Which country.** `tenant_addons` has no field for it. Options:
   - a `variant varchar(8)` column on `tenant_addons` (migration, part of
     the unique key with the add-on), holding the country code; or
   - one key per country (`country_pack_de`, …) generated from the pack
     list. No migration, but `RECURRING_ADDONS`, the frontend mirror,
     `PADDLE_PRICE_IDS` and the translations grow with every country.

   The column is cleaner; it is the only migration this needs.
3. **Card billing.** Stripe: an item with `metadata.addon=country_pack` and
   `metadata.country`. Paddle: one product "Billanta: country pack" with the
   usual four prices (`addon.country_pack.<month|year>.<CZK|EUR>`); the
   country goes into the item's `custom_data`, since every country shares
   the price. The interval switch and the webhook sync already handle any
   key in `RECURRING_ADDONS`.
4. **Gate.** A helper `hasCountryPack(db, tenantId, country)` next to
   `addonHoldings`, read by the paid features only. With
   `COUNTRY_PACKS_PAID` off (the default) it answers true for every company,
   so nothing changes until the owner turns it on.
5. **UI.** The add-ons panel lists the packs that have a paid part, for any
   company, with the company's own country first. Every string in all 13
   locales.

## Open questions for the owner

- Is the lawyer's check on "free CZ/SK, paid foreign pack" worth doing now,
  or only once the first paid part (most likely KSeF) is built?
- One price for all, as above, or no paid packs at all and the cost carried
  by the plans?
- Column or per-country keys (point 2)?
