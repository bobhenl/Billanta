# Countries beyond CZ and SK

Billanta was built for Czech and Slovak companies. This page lists where that
is still hard-coded, what already works for a company from any country that
has a pack (`packages/cz-compliance/src/countries`, 45 packs), and what each
bigger market still needs before it can open.

CZ and SK behave exactly as before. Every change below branches on
"is this a CZ/SK company?" first.

## Switching a country on

| Env | Read by | Meaning |
|---|---|---|
| `EXTRA_COUNTRIES` | backend and frontend (runtime) | Pack countries a company can really pick: `DE,PL` or `all`. Empty by default, so production offers CZ and SK only. |
| `COMING_SOON_COUNTRIES` | frontend (runtime) | Packs listed on the welcome screen as "coming soon", not selectable. |
| `PLAN_EXTRA_CURRENCIES` / `NEXT_PUBLIC_PLAN_EXTRA_CURRENCIES` | backend / frontend build | Shows the proposed prices in more currencies. Off. See "Prices" below. |

Both apps must get the same `EXTRA_COUNTRIES`. The backend refuses any other
country with `country_not_supported` (`tenants/country-change.ts`).

## The resolver

`packages/cz-compliance/src/country-profile.ts` is the one place that answers
"how does country X do this?". CZ and SK go to the old CZ/SK code, every other
code goes to its pack:

- `taxIdFields`, `taxIdLabel`, `normalizeTaxIds`: which IDs a company has, their
  labels and checksums. The company ID is stored in `ico`, the VAT ID in `dic`,
  anything else in `tenants.tax_ids` (jsonb).
- `vatRateChoices`, `standardVatRate`, `packRateSetOn`: rates in force on a date.
- `homeCurrencyForCountry` (`tenant-country.ts`): CZK / EUR for CZ / SK, the
  pack's currency otherwise.
- `countryHolidayOn`, `isCountryWorkingDay`, `nextCountryWorkingDay`.
- `reverseChargeWording`, `isEuCrossBorderReverseCharge`, `smallBusinessNote`,
  `indirectTaxName`: legal wording in the document language.
- `paymentQrSchemeFor` + `epcQrPayload` (`epc-qr.ts`): EPC (SEPA) QR for EUR
  when the pack lists it, nothing otherwise.
- `countryFeatures`: which CZ/SK-only features to show.

Backend: `tenantTaxCountry()` gives the real code, `assertLegacyCountry()`
refuses CZ/SK-only endpoints. `tenantCountry()` still collapses everything to
CZ/SK and is only used by CZ/SK code paths.

## What works now for a pack company (DE, PL, …)

- Welcome setup offers the countries in `EXTRA_COUNTRIES`; Settings → Company
  shows the tax country and links back there until the first issued invoice.
- Settings → Company: tax ID inputs with the pack's labels and checksum
  (DE USt-IdNr., Steuernummer, Handelsregister; PL NIP, REGON, KRS…). ARES,
  the trial hint, datová schránka, tax advances, the Czech account
  number/bank code and the CZ IBAN placeholder are hidden.
- Home currency is the pack's (PLN, HUF, EUR…) on the dashboard, invoices,
  expenses, exports and settings. Exchange rates to a non-CZK/EUR home
  currency use the ECB cross rate (`home-rates.ts`).
- Invoice form: the pack's VAT rates in force today and its standard rate as
  the default; due-date holiday warning from the pack's holidays; Czech
  reverse charge codes (§ 92a) are not offered; new documents default to
  English.
- PDF: the pack's ID labels and extra IDs, the small-business note
  (e.g. § 19 UStG), EU reverse charge wording when the buyer is in another EU
  country and has a VAT ID, EPC QR for EUR, no SPAYD / PAY by square / QR
  Faktura.
- Public invoice page: EPC QR for EUR, no QR otherwise
  (`get_public_invoice_supplier_info` now returns `tax_country`).
- Issuing, numbering, payments, reminders, client portal and CSV exports are
  unchanged and country-neutral.

## What stays CZ/SK-only (hidden or refused for packs)

| Feature | Where | How it is kept away |
|---|---|---|
| ARES / RPO / RÚZ lookup of the own company | company form | `countryFeatures().registryLookup` |
| VAT filing XML (DPH, KH, SH; SK DPH/KV) | `exports.controller.ts`, settings/exports | `assertLegacyCountry`, page sections hidden |
| DPFO, ČSSZ, ZP annual files, EPO guide | settings/exports | hidden |
| Pohoda / Money S3 XML | `exports.controller.ts`, export picker | refused, buttons hidden |
| ISDOC | invoice detail, e-mail attachment, `invoices.service.ts` | refused; menu entry and attachment skipped |
| SPAYD, QR Faktura, PAY by square | PDF, public page | `paymentQrSchemeFor` |
| Datová schránka, EET | company form, settings hub | hidden |
| Tax deadlines, tax return nudge, ČNB FX card, flat tax link | dashboard, reports | hidden; `relevantTaxDeadlineKinds` returns [] |
| Tax advances, OSVČ annual, flat tax calculator | company form, palette | hidden |

Contact lookup (ARES for a Czech customer) stays: it depends on the buyer's
country, not the company's.

## Known gaps (not done here)

- **PDF labels**: invoices print in cs / sk / en only. A DE or PL company
  issues in English until de / pl document labels exist
  (`invoice-pdf.service.ts` label tables, `DocLanguage`).
- **Contacts**: the contact IČO field still accepts 8 digits only; a foreign
  buyer's VAT ID goes into DIČ. Foreign company IDs need a `tax_ids` column on
  contacts.
- **Public profile orders** take the currency from `address_country`,
  because `get_public_profile` does not return `tenants.country`. A CZ company
  with a foreign address would show the pack currency there. Needs the SQL
  function to return the tax country.
- **Settings → E-mails** still offers "attach ISDOC"; the backend skips it
  for packs, but the toggle should hide.
- **VAT rates by subdivision** (US states, CA provinces) are not chosen
  automatically; the company picks the rate by hand.
- **Holiday names**: pack holidays have dates only, so the due-date warning
  names the country instead of the holiday.
- **Number formats and the dashboard money formatting** follow the UI locale,
  not the country. Fine for now.
- **PL NIP** is stored without the `PL` prefix (the pack normalises it); the
  PDF prints the VAT ID with the prefix only if the pack's VAT field keeps it.
- Found on the way, CZ/SK behaviour left untouched on purpose:
  - the invoice form offers 21 / 12 / 0 % to Slovak companies too
    (`invoice-form.tsx`, `VAT_RATES`), while SK rates are 23 / 19 / 5 % since
    2025; `vatRateChoices('SK', …)` already knows the right ones;
  - time tracking bills Slovak companies 21 % VAT.

## What each bigger market still needs

These need a government registration or certificate that only the owner can
get, so they are documented, not built.

### Germany – XRechnung / ZUGFeRD

- B2G e-invoices (XRechnung) since 2020; B2B receiving since 2025-01-01,
  issuing e-invoices mandatory from 2027 (turnover > 800 000 €) and 2028 (all).
- Needs: an XRechnung (UBL or CII, CIUS XRechnung) export and a ZUGFeRD /
  Factur-X PDF/A-3 with embedded XML. No registration for B2B; B2G portals
  (ZRE, OZG-RE) need an account per sending company and a Leitweg-ID from
  the buyer.
- Also: German PDF labels, Kleinunternehmer note (done), § 14 UStG fields.

### Poland – KSeF

- Mandatory structured invoices through the KSeF platform: large taxpayers
  from 2026-02-01, the rest from 2026-04-01.
- Needs: FA(3) XML generation, the KSeF API (session, signing with a
  qualified seal or KSeF token), storing the KSeF number on the invoice and
  printing it, offline mode with QR codes. The owner must register the
  integration and test on the KSeF test environment with a real NIP.
- Also: split payment (MPP) wording above 15 000 PLN, Polish PDF labels.

### Hungary – NAV Online Számla

- Every invoice to a domestic taxable person (and since 2021 to anyone) is
  reported in real time to NAV in the Online Számla 3.0 XML.
- Needs: a NAV technical user per company (created by the company in the NAV
  portal), signing keys, the reporting API with retries and status polling.

### Romania – RO e-Factura

- B2G and B2B e-invoices through the ANAF SPV system (UBL CIUS-RO), B2B
  mandatory since 2024; B2C reporting since 2025.
- Needs: OAuth with a qualified certificate per company in ANAF SPV, upload
  and status polling, storing the ANAF index.

### Italy – SDI

- All domestic invoices go through the Sistema di Interscambio as FatturaPA
  XML, B2G since 2015 and B2B / B2C since 2019.
- Needs: FatturaPA XML, an SDI channel (accreditation with the Agenzia delle
  Entrate, or an intermediary), the buyer's Codice Destinatario or PEC, and
  handling of SDI receipts.

## Prices

`apps/backend/src/billing/plan-currencies.ts` (and the frontend copy
`apps/frontend/lib/plan-currencies.ts`) hold **proposed, unapproved** prices
for PLN, HUF, RON, GBP, CHF, SEK, NOK, DKK and USD. They are derived from the
EUR prices at fixed reference rates and moved to local price points; a spec
keeps them within 10 % of EUR and the two copies equal. Nothing shows them
until the flag is on, and checkout still charges CZK / EUR only: Stripe needs
the prices first.
