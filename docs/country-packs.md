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
| `PLAN_COUNTRY_TIERS` | backend and frontend (runtime) | Country price tiers outside the EU/EEA, tier and currency locked to the registered country. Off. See "Prices" below. |
| `PLAN_EUR_HIGH_TIER` | backend and frontend (runtime) | The old higher euro list. Its country list is empty (Regulation (EU) 2018/302); it only keeps subscriptions sold on it at their price. See "Prices" below. |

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
- `countryHolidayOn`, `isCountryWorkingDay`, `nextCountryWorkingDay`, each
  with an optional holiday region; `packHolidayRegions`,
  `isPackHolidayRegion`.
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
  currency come from that currency's official list (`homeRateSource` in
  rate-sources.ts: NBP, HMRC, Riksbank, ESTV for CHF…), else the ECB cross
  rate (`home-rates.ts`). A new source needs a stored mode in
  `exchange-rate-mode.ts`, the DB check constraint and `invoice-ui.ts`.
- NZD, SGD and HKD stay on the ECB cross rate (checked 2026-12-07):
  - RBNZ B1 (`hb1-daily.xlsx`) is behind Cloudflare and answers 403 to plain
    clients. Its terms of use ask automated clients for an
    `RBNZ-Automated-Agent/<org>/<app>` User-Agent, at most 120 requests an
    hour, and allow cutting access without notice. The file is XLSX only
    (a new parser dependency) and holds WM/Refinitiv fixes, not an RBNZ rate.
  - MAS retired its keyless API; the APIMG gateway answers 401 without a key
    (Corppass sign-up), and the statistics page is an ASP.NET form, so only
    scraping would work.
  - HKMA's `er-eeri-daily` API is keyless and its terms allow commercial use
    with attribution, but on 2026-12-07 the newest record was 2026-11-30
    (published about a week late), and the figures are Hang Seng Bank
    closing mid-rates, not an official fixing. Too late for same-day
    conversion.
- Invoice form: the pack's VAT rates in force today and its standard rate as
  the default; due-date holiday warning from the pack's holidays (plus the
  company's Land / canton, below); Czech
  reverse charge codes (§ 92a) are offered to CZ companies only (not SK, not
  packs); new documents default to the country's language (`countryDocumentLanguage`), English where Billanta has none.
  The pack sets it in `invoice.language.default`, the one place to change it:
  CH and LI start in German, LU in French, GB and IE in English. When a
  company changes its tax country, its document language follows the new
  country unless the company had picked another one by hand
  (`documentLanguageAfter` in `tenants/country-change.ts`). Each document
  can still be switched to any language in the form.
- Drafts, API and AI drafts, templates, recurring invoices, time-tracking
  invoices, expenses and the guest invoice default to the home currency, the
  document language and the standard rate of the tax country, not CZK, Czech
  and 21 %. Rates are date-aware (SK 23 / 19 / 5 % since 2025, the old set
  before).
- Document currencies: one shared list, `INVOICE_CURRENCIES` in
  cz-compliance (`invoice-currencies.ts`). It is the union of the ČNB daily
  list, the ECB reference list and every pack's home currency, so each code
  has a rate on some official list. The backend DTOs (`common/invoice-currency.ts`)
  and the frontend pickers (`invoiceCurrencyOptions`) use the same list. The
  picker shows the home currency first, then EUR, USD, GBP, CZK, PLN, then
  the rest by name (`Intl.DisplayNames` in the UI language). An imported
  document keeps a currency outside the list (e.g. BGN) when edited, but
  cannot be switched to one. To add a currency, add it to the list and its
  official rate source must quote it.
- Contacts: a customer's IDs are checked against the customer's own country
  (`contacts/contact-ids.ts`): CZ/SK need an 8-digit IČO, a pack country goes
  through its checksum, a country without a pack is taken as typed. A
  customer without a country gets the company's tax country. ARES/RPO lookup
  is offered only for CZ/SK customers.
- Document languages (`DOCUMENT_LANGUAGES` in cz-compliance): cs, sk, en,
  de, pl, fr, es, it, nl, pt, hu, ro, uk, bg, sl, hr. The PDF labels
  (`invoices/invoice-pdf-labels.ts`), the invoice / reminder / credit-note
  e-mails (`email/invoice-email-labels.ts`) and the file names follow it.
  DejaVu Sans covers every glyph, Cyrillic included (`invoice-pdf-languages.spec.ts`).
  The links in them (invoice page, client portal, brand credit) open the
  site in cs / sk / en only: English for the other languages.
- PDF and e-mail placeholders: numbers and dates follow the document language
  (`common/doc-format.ts`, `DOCUMENT_INTL_LOCALE`: cs-CZ, sk-SK, en-GB with
  "5 Oct 2026", de-DE "05.10.2026", fr-FR "05/10/2026", hu-HU "2026. 10. 05."…).
- XRechnung 3.0 (UBL) download for a company taxed in Germany, and the
  ZUGFeRD / Factur-X hybrid PDF where the pack lists it (DE, FR; below).
- Public profile orders are priced in the home currency of the tax country
  (`get_public_profile` returns `tax_country`; it falls back to the address
  until `rls-policies.sql` is re-applied on deploy).
- Invoice list VAT filter offers the tax country's rates; time tracking
  defaults projects and rates to the home currency.
- PDF: the pack's ID labels and extra IDs, the small-business note
  (e.g. § 19 UStG), EU reverse charge wording when the buyer is in another EU
  country and has a VAT ID, EPC QR for EUR, no SPAYD / PAY by square / QR
  Faktura.
- Public invoice page: EPC QR for EUR, no QR otherwise
  (`get_public_invoice_supplier_info` now returns `tax_country`).
- Issuing, numbering, payments, reminders, client portal and CSV exports are
  unchanged and country-neutral.
- Accounting files of the country's own software, on the `accounting_export`
  plan gate like Pohoda/Money S3, refused (`country_not_supported`) for any
  other tax country:
  - DE: DATEV Buchungsstapel, `GET v1/exports/datev.csv` (EXTF 700,
    Windows-1252, SKR03/SKR04, 3-digit Steuerschlüssel). Builder and sources in
    `packages/cz-compliance/src/datev.ts`.
  - NL: e-Boekhouden.nl Mutaties import, `GET v1/exports/e-boekhouden.xlsx`.
    Builder and sources in `packages/cz-compliance/src/eboekhouden.ts`.
    Exact Online, Twinfield and SnelStart publish no import spec outside a
    login, and Moneybird has only an API, so they are not built.
  - Both refuse documents with sealed amounts; there is no browser fallback.

## Tax calendar and invoice content of a pack

- **Calendar** (`pack.deadlines(year)`, `pack-tax-deadlines.ts`): DE, AT, NL,
  SE, DK, FI, EE, LV, LT, LU, MT, CY, CH and LI. A deadline is shown only when
  it has a `source` and a `checked` date (the contract test fails on one
  without the other). `hasPackTaxCalendar(country)` is the capability check;
  CZ/SK keep `tax-deadlines.ts`. Keys are `<cc>.<kind>`
  (e.g. `de.vat_return_monthly`) and stay stable for mark-done / mute.
  `audience` decides who sees an item (VAT payers by default, `ec_sales_list`
  also for identified persons, `sole_trader`, `everyone`). Billanta does not
  know the filing frequency, so every frequency is listed.
- Shown on the dashboard deadline card (`components/pack-tax-deadlines.tsx`,
  with the source link) and in the weekly digest (`packDigestDeadlines`).
  Legal entities are recognised by the name suffix (`isPackLegalEntityName`).
- **Invoice content** (`checkPackRequirements` in `invoice-requirements.ts`):
  a document of a pack company is checked against the pack's
  `invoice.requirements` (§ 14 UStG, § 11 UStG AT, Art. 26 MWSTG…), with
  `minTotal` / simplified thresholds compared in the pack currency (an unknown
  total or another currency counts as above), Steuernummer-or-USt-IdNr. via
  `tenant.taxIds`, and the cross-border buyer VAT number as an error. Shown in
  the invoice detail banner, and since 2026-12-08 issuing refuses a
  document that misses an item with a legal rule (see below). The PDF
  prints the pack IDs.
- **Swiss QR-bill** (`swiss-qr-bill.ts`, SIX Implementation Guidelines
  QR-bill v2.4): packs with `payments.qr: ['swiss_qr']` (CH, LI) print the
  receipt and payment part (210 × 105 mm) at the bottom of the last PDF page
  for an issued, unpaid CHF or EUR invoice paid by bank transfer. With a
  QR-IBAN the reference is a QRR built from the variable symbol or the
  invoice number; with a normal IBAN it is an RF reference from the invoice
  number. A QR-IBAN only works in CHF, so an EUR invoice on a QR-IBAN gets no
  slip. The company IBAN and the extra bank accounts refuse a CH/LI IBAN
  that is not 21 characters with valid check digits.
- **Not done**: the read-only VAT return summary (box mapping per country);
  for the QR-bill a bank-assigned QRR prefix (BESR-ID), the slip on the
  public invoice page and in e-mails, a slip for sealed amounts and a blank
  amount box.

## Mandatory invoice items, EU packs (checked 2026-12-08)

Checked for a company registered in AT, CY, DE, DK, EE, FI, IE, LT, LU, LV,
MT, NL and SE against VAT Directive art. 226 (with 220a / 226b simplified
invoices, 230 currency, 238 and the art. 196 reverse-charge wording) and the
national rule each pack cites. Tests: `invoice-requirements-eu-packs.test.ts`
and `tax-currency.test.ts` (cz-compliance), `issue-requirements.spec.ts`
and the issue tests in `invoices.service.spec.ts` (backend).

**What changed**

- **Issuing is blocked** (`issueRefusal` in
  `apps/backend/src/invoices/issue-requirements.ts`) for a pack company when
  `checkInvoiceRequirements` reports an error with a legal `rule`. The
  check runs before the number is allocated, so a refused document takes no
  number and no plan quota. Warnings (NL KvK number, EE/LT/LV domestic buyer
  without a VAT number, AT buyer UID) still only show in the banner. This
  applies to every pack, also outside the EU. CZ and SK keep the banner only.
  The frontend shows the missing fields and rules (`lib/issue-refusal.ts`).
- **Art. 230**: a VAT payer of a pack with `homeCurrencyTaxRequired` cannot
  issue a foreign-currency invoice with VAT when no rate could be loaded
  (`exchange_rate_unavailable`, message `doc.requirements.rateMissing`).
  Sealed amounts count as VAT, since the server cannot see them.
- **E-invoices** now carry the VAT in the home currency: UBL / Peppol and
  XRechnung get BT-6 `TaxCurrencyCode` and a second `TaxTotal` (BT-111);
  CII (ZUGFeRD / Factur-X) gets `TaxCurrencyCode` and a second
  `TaxTotalAmount`. Only for a VAT payer, a rate above 0 and a currency
  other than the home one (`vatAccountingCurrency`). This also changes the
  UBL export of a CZ/SK company invoicing in EUR: § 29 (2)(i) ZDPH and
  § 74 (1)(i) ZoDPH require the VAT in CZK / EUR, which the PDF already
  printed and the XML lacked.
- **DK**: the CVR number counts as the seller's identification
  (Momsbekendtgørelsen § 58 stk. 1 nr. 3, which takes either), so a company
  that typed only its CVR is no longer told its VAT number is missing.
- **LU**: a simplified invoice (up to 100 EUR, art. 226b) need not name the
  buyer; before, the pack asked for the buyer's name and address on every
  invoice although it already had the threshold.
- **Identified persons** (art. 226(3)–(4)): an identified person invoicing an
  EU service must state its own VAT number and the buyer's. EE, LT and LV
  asked for the buyer's only from a B2B buyer, and IE, LU, NL and SE asked
  for the seller's only from a registered company, so these checks were
  skipped. Now both are errors for an identified person in every pack.

**Per country**

| Pack | Result |
|---|---|
| AT | OK. Open: buyer UID above 10,000 EUR gross is a warning only |
| CY | OK |
| DE | OK (USt-IdNr. or Steuernummer). Open: § 34a UStDV wording |
| DK | Fixed (CVR) |
| EE | Fixed (identified person). Open: Estonian document language |
| FI | OK. Open: Finnish document language |
| IE | Fixed (identified person). Open: no small-business note |
| LT | Fixed (identified person). Open: language, title, series |
| LU | Fixed (simplified invoice, identified person) |
| LV | Fixed (identified person). Open: Latvian document language |
| MT | OK. Open: Maltese document language (English is official too) |
| NL | Fixed (identified person) |
| SE | Fixed (identified person). Open: Swedish document language |

All 13: home-currency VAT added to the e-invoices, issuing blocked on a
missing item.

**Open items (need a legal answer or a feature)**

- **Intra-EU supply of goods** (art. 138): the invoice has no goods/services
  flag, so the PDF prints the reverse-charge wording (art. 196) for an
  exempt goods supply too. It needs the art. 138 exemption note instead.
- **Cash accounting** (art. 226(7a), "Kassenbuchung", "méthode de caisse"):
  a company on cash accounting must say so on the invoice. There is no
  setting for it.
- **Document languages**: there are no sv, da, fi, et, lv, lt, el or mt
  document languages. Estonian, Latvian and Lithuanian law asks for the state
  language on invoices to local buyers (a second language is allowed). DK, FI
  and SE accept English in practice.
- **LT**: the title "PVM sąskaita faktūra" and a series code before the
  number are expected by VMI practice; not modelled.
- **DE Kleinunternehmer**: § 34a UStDV (simplified invoice wording for small
  businesses since 2025) is covered only by the pack's note; check the exact
  wording against the BMF letter.
- **IE**: no small-business (below the registration threshold) note; Irish
  law has none mandatory, but confirm.
- **AT**: the buyer's UID above 10,000 EUR gross (§ 11 Abs. 1 Z 2 UStG) is a
  warning, because we cannot tell a business buyer from a private one for
  sure. Should it block?
- **Packs written from memory**: DK, EE, FI, LV, LT and LU have rule
  citations that were not checked against the official text. Check them.
- **CZ/SK**: a foreign-currency invoice without a loaded rate still issues,
  and its PDF then lacks the CZK / EUR VAT line. Should CZ/SK also block
  issuing on a missing item, as packs now do?
- The frontend message for a refused issue has no tests (the frontend has no
  test runner); it was typechecked only.

## What stays CZ/SK-only (hidden or refused for packs)

| Feature | Where | How it is kept away |
|---|---|---|
| ARES / RPO / RÚZ lookup of the own company | company form | `countryFeatures().registryLookup` |
| VAT filing XML (DPH, KH, SH; SK DPH/KV) | `exports.controller.ts`, settings/exports | `assertLegacyCountry`, page sections hidden |
| DPFO, ČSSZ, ZP annual files, EPO guide | settings/exports | hidden |
| Pohoda / Money S3 XML | `exports.controller.ts`, export picker | refused, buttons hidden |
| ISDOC | invoice detail, e-mail attachment, `invoices.service.ts` | refused; menu entry and attachment skipped |
| SPAYD, QR Faktura, PAY by square | PDF, public page | `paymentQrSchemeFor` |
| Czech forms (DPHDP3, KH, SH, DPFO…) | `exports.controller.ts` `czTenant` | CZ only, an SK company gets `country_not_supported` too |
| Datová schránka | company form | `countryFeatures().dataBox` (CZ only) |
| EET | settings hub, EET page, `eet.service.ts` | CZ only; the service sends nothing once the company moved out of CZ |
| VAT filing reminders | `vat-filing-reminders.ts`, notification settings | CZ/SK only |
| CZ/SK tax deadlines, tax return nudge, ČNB FX card, flat tax link | dashboard, reports, weekly digest | hidden; `relevantTaxDeadlineKinds` returns []. A pack with a reviewed calendar shows its own (below) |
| ISDOC | e-mail settings toggle and preview | hidden for packs |
| Tax advances, OSVČ annual, flat tax calculator, net income | company form, palette, reports | hidden (net income only for a CZK home) |

Contact lookup (ARES for a Czech customer) stays: it depends on the buyer's
country, not the company's.

## Regional holidays (DE, CH)

A pack can declare `holidayRegions` (DE: the 16 Länder, CH: the 26
cantons). Settings → Company then shows a "Regional holidays" picker
(capability check via `packHolidayRegions`, not a country code); the choice
is stored in `tenants.holiday_region` (migration 0145, e.g. `DE-BY`,
`CH-GE`) and checked by the backend against the pack (`invalid_holiday_region`).
A tax-country change drops a region that no longer fits. Unset = national
holidays only, as before.

The region feeds the invoice-form due-date warning and "move to next
working day", the dashboard tax calendar, the weekly digest and the
calendar feed. Data: `countries/de/holidays.ts` (Länder Feiertagsgesetze)
and `countries/ch/holidays.ts` (BJ list under SR 0.221.122.3, Stand 2011),
computed from rules (Easter offsets, "Wednesday before 23 November", Jeûne
genevois, Näfelser Fahrt…). Holidays of single municipalities (Mariä
Himmelfahrt in Catholic parts of Bayern, Augsburg, SO Josefstag, AI
Mauritiustag…) are left out. No DE deadline from 2026 to 2040 falls on a
regional holiday, so in practice the region changes CH deadlines only (e.g.
Q4 2026 MWST in Neuchâtel: 2 March 2027 instead of 1 March). The public
due-date calculator stays national. LI has no regions.

## Known gaps (not done here)

- **Arabic** documents (OM, SA) need a right-to-left font stack the PDF
  renderer does not have. Thai and Japanese print since 2026-12-07 (below).
- **Japanese text mixed with Czech letters in one string** (e.g. "コンサル
  Novák ř") prints ř and č as boxes: the fallback to DejaVu works per string,
  not per character. A string in Japanese only, or in Latin only, is fine.
- **Korean** has no document language: it needs a Hangul font (Noto Sans KR,
  about 9.5 MB), left out while KR is not ready.
- **BE** has no single language: the document language follows the buyer's
  region (nl / fr / de), so a Belgian company picks it per invoice; the
  default is English.
- **Staff notices** (billing, integrations) of a company whose default
  document language is not cs / sk / en are in English.
- **Demo watermark and brand credit** of the new languages are English.
- **Contacts** keep one company ID (`ico`) and one VAT ID (`dic`); a third
  foreign ID (e.g. DE Handelsregister) has no column on contacts.
- **VAT rates by subdivision** (US states, CA provinces, ES Canarias, PT
  Açores/Madeira) are not chosen automatically; the company picks the rate.
- **Currencies without cents**: amounts are stored with two decimals. The
  PDF and e-mails print the ISO 4217 minor units (`currencyMinorUnits`:
  JPY, KRW, ISK, HUF whole, BHD and OMR three), but an amount that does have
  cents (259.14 JPY typed or imported) keeps them, so the lines still add
  up. Exports, ISDOC / UBL and the payment QR codes keep two decimals.
- **Tax rounding**: a pack can set its own rule (`taxRounding`). JP uses
  it: the tax is rounded down to whole yen once per rate per invoice (NTA
  Q&A 問57) on the PDF, the e-mail, the public invoice page, the payment QR,
  the UBL and the invoice list. Exports (CSV, accounting formats), the
  dashboard and net-income summaries, the sealed amounts in the browser PDF
  (`invoice-pdf-amounts.ts`) and the home-currency VAT of a JP invoice in
  a foreign currency still round to two decimals, half up. KRW has no
  minor unit but no rounding rule either (KR is not ready).
- **Holiday names**: pack holidays have dates only, so the due-date warning
  names the country instead of the holiday.
- **EPC QR** is not flagged for ES, GR and PT (not open yet); NL and CY got
  it on 2026-12-07.
- **Crypto tax guides** for LT and LI are missing: the official sites (VMI,
  e-seimas, llv.li / Steuerverwaltung) sit behind a bot check we could not
  pass, and the LI SteG does not mention crypto at all. Added only when the
  points can be checked on an official page.
- **Dashboard money formatting** follows the UI locale, not the country.
  PDFs follow the document language.
- **PL NIP** is stored without the `PL` prefix (the pack normalises it); the
  PDF prints the VAT ID with the prefix only if the pack's VAT field keeps it.
- **English documents of CZ/SK companies** now print English numbers and
  dates ("1,234.50 EUR", "5 Oct 2026") instead of Czech ones. Intended.
- Email/variable previews (`apps/frontend/lib/template-vars.ts`
  `sampleValues`) are a Czech sample on purpose (CZK, Czech names).
- The frontend has no test runner, so the UI gating above was typechecked,
  not mutation-tested. The backend rules all have tests.

## Readiness per pack (2026-12-06, JP, TH and KR 2026-12-07)

"Safe" = a company can sign up (once its code is in `EXTRA_COUNTRIES`) and
issue an invoice that is correct today: tax IDs, rates, reverse charge and
small-business notes from the pack, VAT in the home currency when an exchange
rate is set, a PDF in the country's language (or English). No pack has been reviewed by a native accountant
(`supportLevel: 'pack'`, see each pack's `caveats`); do that before marketing
a country.

Computed from the pack data (`einvoicing` mandates in force for B2B/B2C,
`invoice.language.required`), plus the pack caveats.

**Safe to open now**

| Pack | Notes |
|---|---|
| AT | No B2B mandate before ViDA. The recipient UID above 10 000 EUR gross is checked (warning). |
| CY, MT | No mandate. Wording of the small-business note is ours. |
| DE | German PDF and e-mails. XRechnung 3.0 and ZUGFeRD (PDF/A-3) downloads cover the e-invoice duty from 2027-01-01 (turnover > 800 000 EUR) and 2028 (all); Leitweg-ID on contacts for public buyers. Sending through a portal is not built (below). Länder holidays via Settings → Company (above). |
| DK | No sending mandate; the bookkeeping act wants a registered digital bookkeeping system (turnover > 300 000 DKK) – Billanta is not registered, so it is invoicing only. |
| EE, FI, IE, LV, LU, NL, SE | No mandate in force (LV, LU from 2028, NL 2030). LU documents start in French. LT also fine for invoicing; i.SAF reporting stays with the accountant. |
| GB | Invoicing fine; MTD VAT returns need HMRC recognition (not offered). |
| CH, LI | Ready: the PDF prints the Swiss QR-bill (QR-IBAN with QRR, or IBAN with RF reference). Documents start in German, QR-bill headings included. CH cantonal holidays via Settings → Company (above); LI uses its national list. |
| AU, NZ | Fine; state/regional holidays missing (no `holidayRegions` yet). |
| HK | No indirect tax; invoice content is common practice. |
| JP | Japanese PDF and e-mails (Noto Sans JP). Qualified invoice items (消費税法 art. 57-4, NTA Q&A 問54): 登録番号 of the seller, 取引年月日, totals and tax per rate, the reduced 8 % rate marked "※" with its legend. Tax rounded down once per rate per invoice (問57). The registration number is checked for format and check digit, not against the NTA publication site. Rendered and text-extracted 2026-12-07. Not reviewed by a Japanese accountant. |
| TH | Thai PDF and e-mails (Sarabun, shaped by fontkit, lines broken at words). Tax invoice items of Revenue Code s. 86/4, VAT 7 %, 13-digit tax ID with its check digit, head office / branch of the seller and of a buyer with a branch on file (DG Notification No. 199). Dates in the Buddhist era. e-Tax Invoice is voluntary and not built. A non-VAT-registered company may not issue tax invoices at all. Rendered and text-extracted 2026-12-07. Not reviewed by a Thai accountant. |

**Open with care** (works, but something important is manual)

| Pack | What is missing |
|---|---|
| US, CA | Sales tax / GST-HST-PST by state or province is picked by hand. |
| IS | Payment by bank claim (krafa) not possible. |
| BH, QA | No mandate in the pack; QA has no VAT yet. Arabic not required by the pack data – check locally. |
| SG | InvoiceNow reporting is required for new voluntary GST registrants (since 2025-11 / 2026-04); fine for others. Has sample parties, so `/invoicing-in/sg` is served when SG is open. |
| AE | E-invoicing from 2027-01-01 (large) / 2027-07-01 (others) in PINT AE through an MoF-accredited provider. Not built (see [peppol.md](peppol.md)); opening now gives a few months only. |
| NO | Peppol (EHF) B2B from 2027-01-01. Sending works through Recommand once the deployment has it configured (see [peppol.md](peppol.md)); open only then. |
| BE | Peppol B2B mandatory since 2026-01-01 (nl / fr / de PDFs done). Sending works through Recommand once configured (see [peppol.md](peppol.md)); do not open without it. |
| BG, SI | Language blocker gone (Bulgarian and Slovenian PDFs, 2026-12-06). No mandate in force in the pack data (SI B2B e-invoices from 2028). Have a native accountant read the labels first. |
| FR | French PDF and e-mails, with the pack's "TVA non applicable, art. 293 B du CGI" note for a franchise company. Every company must be able to receive e-invoices through a PA from 2026-09-01; SMEs must issue through one from 2027-09-01, so PDF invoicing has until then. |

**Not ready** (a company cannot issue a compliant invoice with Billanta today)

| Pack | Blocker |
|---|---|
| PL | KSeF clearance mandatory since 2026-02-01 / 2026-04-01. Billanta builds the FA(3) file for manual upload; no API sending yet. |
| HU | NAV Online Számla real-time reporting of every invoice; software must report machine to machine. Not built. |
| IT | SdI clearance (FatturaPA) for all B2B and B2C. Billanta builds the FatturaPA XML; the company uploads it itself (see below). Not tested by an Italian accountant yet. |
| RO | RO e-Factura clearance (SPV), B2B and B2C. Billanta builds the CIUS-RO XML; the company uploads it itself (see below). |
| GR | myDATA real-time reporting (MARK number on the invoice); B2B clearance since 2026. |
| HR | Fiskalizacija 2.0 since 2026-01-01 (VAT payers only through an information intermediary); Croatian language required. Documented, not built (see below). Croatian PDF done. |
| ES | SII / TicketBAI for some taxpayers now, VERI*FACTU software rules from 2027-01-01 (companies) and 2027-07-01 (autónomos). |
| PT | Certified invoicing software, series registration (ATCUD) and e-fatura reporting (Portuguese PDF done). |
| SA | ZATCA FATOORA clearance; Arabic required. |
| OM | Invoice language required (ar), which the PDF cannot print yet. Peppol from 2027-04. |
| KR | 전자세금계산서: every corporation, and every individual business with KRW 80M+ supply in the previous year, must issue electronic tax invoices and transmit them to the NTS by the day after issue (VAT Act art. 32(2)–(3), Decree art. 68). Late or missing transmission costs 0.3 % / 0.5 % of the supply value, a paper invoice where an e-invoice was due 1 % (art. 60(2)). Billanta cannot transmit. To integrate: register the software as an issuing system with the NTS (표준인증, Enforcement Rules art. 50(2) and (5): risk management plan, system description, security pledge), and as an ASP issuing for others hold KRW 200M equity (art. 50(6)); each issuer signs with its own certificate (공동인증서 or a business certificate). The cheaper path is an existing certified ASP's API. No Korean PDF. |

Countries safe to open today: **AT, CY, DE (small companies), DK, EE, FI,
IE, LT, LU, LV, MT, NL, SE, GB, CH, LI, AU, NZ, HK, JP, TH**, plus BG, SI and FR
(small companies, until 2027-09) with care.

Unblocked by the new document languages (2026-12-06): **BG, SI, FR** (no
other blocker for small companies). HR, BE, PT and RO now have their
language but stay blocked by their e-invoicing or reporting systems.

## English-speaking packs (US, GB, AU, NZ, CA, IE, HK, SG)

All the wiring is generic: it runs for any pack that sets the field, and
CZ / SK never reach it.

- **Tax calendar** (`pack.taxCalendar`, keys like `gb.vat_return`): it is
  shown on the dashboard deadlines card and in the weekly digest instead of
  the CZ calendar. Every deadline has a source and a `checked` date.
  `countries-english-tax.test.ts` pins the dates.
- **Invoice requirements** (`checkPackInvoiceRequirements`): they are
  checked when an invoice is issued, by the same code path as
  `checkInvoiceRequirements` (CZ / SK). The rule set is
  `pack.invoice.required`. A simplified threshold (AU, NZ, SG, CA) relaxes
  the rules under the amount; NZ and SG count the amount itself as
  simplified (`upToIncluding`). The PDF prints the title the law asks for
  (`packInvoiceTitle`: "Tax invoice" in AU and SG) and, in English, the
  local tax name ("GST summary").
- **Return summary** (`/reports/return-summary`,
  `GET v1/exports/pack-return[.csv]`): a read-only page and CSV of the
  form's boxes (GB VAT100, AU BAS, NZ GST101A, CA GST34, IE VAT3,
  SG GST F5, US sales tax by rate), with a link to the filing portal.
  Billanta files nothing.
- Gaps:
  - US: there is no per-line state, so sales tax is grouped by rate.
  - Exempt and zero-rated sales share one box.
  - Tax on reverse-charge purchases must be added by hand.
  - HK has no return, as there is no consumption tax.
  - CA uses one simplified threshold (CAD 100), although the CRA rules
    have a second tier at CAD 500.

### Invoice check for the non-EU packs (2026-12-08)

GB, AU, NZ, HK, US, CA, SG, CH, LI and JP were checked for the invoice a
registered and a non-registered seller can issue. Tests:
`countries-non-eu-invoices.test.ts` (one complete and one incomplete
invoice per country) and the "non-EU pack" block of
`invoice-pdf.service.spec.ts` (title, tax name, seller note, reverse
charge, home-currency VAT).

Fixed:

- A non-registered seller no longer prints the Czech "Not a VAT payer".
  `unregisteredSellerNote` prints the pack's own note (CA, CH, LI, JP) or
  "Not registered for VAT/GST." (GB, AU, NZ, SG), and nothing in the US and
  HK, where there is no such status to state.
- US and HK have no reverse charge (`countryFeatures().reverseCharge`):
  the form hides the option and the PDF prints no EU or Czech wording.
- CA in French says TPS/TVH and CH / LI in German say MWST in the tax
  column, the summary and the home-currency line (`indirectTax.shortName`).
- CH / LI have an Italian note for a supply taxed abroad.
- A GB seller invoicing an EU business without a VAT number gets a warning,
  not an error. The VAT number is needed only for some supplies (NI goods),
  which the form cannot tell apart from services outside the scope of UK VAT.
  With reverse charge ticked it is still an error.
- Settings → Company shows "Registered for {tax}" / "Not registered" outside
  the EU, without the identified person (an EU status), and a plain note in
  HK, which has no consumption tax.

Open items, not guessed (owner or tax adviser to confirm):

- **Issuing is not blocked.** The requirement check feeds the banner on the
  invoice detail page; `issue()` does not refuse an invoice with errors.
  This applies to CZ / SK too, so it is a product decision.
- **CA**: the law has two tiers, CAD 100 and CAD 500 (Input Tax Credit
  Information Regulations, since 2021); one threshold is modelled, so the
  buyer name and description are asked for from CAD 100. Provincial PST
  (BC, SK, MB) must be shown apart from GST; there is no per-line province.
- **SG**: on a foreign-currency tax invoice, is the net amount in SGD needed
  too, or only the GST in SGD (reg 11(2))? Only the GST and the total are
  printed in SGD today.
- **NZ**: the GST in NZD on a foreign-currency invoice is printed when a
  rate is set; confirm whether the IRD rate source is required.
- **CH**: is the "VAT" suffix acceptable after the UID, or must the number
  read "CHE-… MWST / TVA / IVA" in the document language? Goods exported
  have no 0 % rate in the pack (exports are exempt with credit, Art. 23
  MWSTG), so an export invoice needs the exemption note by hand.
- **LI**: the MWST number format (5–6 digits) is unconfirmed.
- **HK**: Cap. 622B may ask for the company name on invoices of a company
  in some cases; the BR number is not required. Nothing enforced.
- **JP**: the pack's cross-border note is about 特定課税仕入れ (the buyer's
  reverse charge), which a seller's invoice rarely needs. Kept as is.
- **GB**: the title stays "Tax invoice"; HMRC calls it a VAT invoice but
  prescribes no heading.

## What each bigger market still needs

Sending through an authority's API needs a government registration or
certificate that only the owner can get, so that part is documented, not
built. Where the authority has a free portal for uploading a file by hand,
Billanta builds the file (Italy, Romania).

### Germany – XRechnung / ZUGFeRD

- B2G e-invoices (XRechnung) since 2020; B2B receiving since 2025-01-01,
  issuing e-invoices mandatory from 2027 (turnover > 800 000 €) and 2028 (all).
- **Done**: XRechnung 3.0 in UBL syntax (`cz-compliance/src/xrechnung.ts`,
  `GET /invoices/:id/xrechnung`, menu item "XRechnung" on an issued invoice
  or credit note of a company taxed in DE). CustomizationID
  `urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0`,
  Peppol billing profile. Covers BR-DE-2…9 (seller contact, addresses),
  BR-DE-14 (rate on every category), BR-DE-15 (buyer reference: Leitweg-ID,
  else order number, else invoice number), BR-DE-16 (USt-IdNr. or
  Steuernummer from `tax_ids.tax` as BT-32), BR-DE-23/24 (account; card as
  ZZZ), BT-34/BT-49 electronic addresses (VAT scheme, Leitweg-ID under 0204,
  else e-mail under EM), BT-72 Leistungsdatum, Kleinunternehmer as category E
  with the § 19 UStG reason. `GET /invoices/:id/xrechnung/check` lists what is
  missing.
- **Leitweg-ID** (BT-10, the routing ID of a public buyer): stored on the
  contact in `contacts.tax_ids.leitweg` (jsonb, no migration), entered in the
  contact form for a buyer whose pack lists XRechnung (`buyerHasLeitwegId`).
  Format and MOD 97-10 check digits per the KoSIT Formatspezifikation 2.0
  (`isValidLeitwegId`), 400 `invalid_tax_id` with `field: "leitweg"`.
  XRechnung and ZUGFeRD use it unless `?leitweg_id=` overrides it per order.
- **ZUGFeRD / Factur-X** (done): "ZUGFeRD PDF" (DE) / "Factur-X PDF" (FR) in
  the More menu, `GET /invoices/:id/zugferd?profile=en16931|xrechnung`,
  offered where the company's pack lists `zugferd` / `facturx`
  (`countryFeatures().hybridPdf`). The invoice PDF is written as PDF/A-3b
  (pdfkit 0.15 `subset: 'PDF/A-3b'`: sRGB output intent, embedded fonts,
  pdfaid XMP) with the CII XML embedded (`/AF`, AFRelationship
  `Alternative` for ZUGFeRD, `Data` for Factur-X) and the Factur-X XMP
  extension schema (`cz-compliance/src/factur-x.ts`). The XML comes from
  `generateCiiXml` (`cii-generator.ts`, UN/CEFACT CII D16B) in two profiles:
  EN 16931 (`factur-x.xml`) and XRECHNUNG (`xrechnung.xml`, the default
  when there is a Leitweg-ID). No new dependency.
- **Validation**: `validate:peppol` (CI) also runs `validation/cii.validation.ts`:
  seven German CII fixtures (both profiles, Leitweg-ID, Kleinunternehmer,
  reverse charge to AT, discount and prepayment, credit note) against the
  CII D16B XSD, the CEN EN 16931 CII schematron 1.3.17 and the KoSIT
  XRechnung CII schematron 2.6.0 (XRechnung 3.0.2), with negative controls.
  The XSD is vendored in `cz-compliance/schemas/cii-d16b` (UN/CEFACT
  licence, see its README) and checked in the backend tests too.
- Sources: KoSIT "Spezifikation XRechnung 3.0" and the Leitweg-ID
  Formatspezifikation 2.0 (https://xeinkauf.de/xrechnung/), ZUGFeRD 2.x /
  Factur-X 1.0 (FeRD, https://www.ferd-net.de/), § 14, § 14a, § 13b,
  § 19 and § 27 Abs. 38 UStG, § 33 UStDV, BMF-Schreiben zur E-Rechnung of
  15 October 2024.
- **Not done**: no veraPDF / Mustang check of the PDF/A-3 file in CI (it
  would need another download); the PDF/A structure is covered by backend
  tests only. A CMYK JPEG logo would break PDF/A (sRGB output intent). The
  French BR-FR rules of Factur-X are not checked. The UBL XRechnung is not
  yet run through the KoSIT UBL schematron. B2G portals (ZRE, OZG-RE) need
  an account per sending company.

### Poland – KSeF

- Mandatory structured invoices through the KSeF platform: large taxpayers
  from 2026-02-01, the rest from 2026-04-01.
- **Built: the FA(3) file.** An issued invoice or credit note of a company
  whose tax country is PL has a "KSeF FA(3)" download
  (`GET /v1/invoices/:id/ksef`, `generateKsefFa3Xml` in cz-compliance).
  The company uploads it itself in the free Aplikacja Podatnika KSeF
  ("Wczytaj fakturę", user manual section 5.2.3,
  https://ksef.podatki.gov.pl/aplikacja-podatnika-ksef-20/). Billanta sends
  nothing and holds no KSeF token.
- Schema: FA (3), wersjaSchemy 1-0E, namespace
  `http://crd.gov.pl/wzor/2025/06/25/13775/`, vendored with checksums in
  `packages/cz-compliance/schemas/ksef-fa3/`. Backend tests validate the
  generated files against it (`apps/backend/src/invoices/ksef-input.spec.ts`).
- Mapped: seller and buyer (NIP, EU VAT number, foreign tax ID or none),
  lines, rates 23 / 8 / 5 / 0 (KR, WDT or EX by the buyer's country) / zw
  (art. 113 small business) / oo (domestic reverse charge) / np I and np II
  (foreign reverse charge), currency with the VAT converted to PLN, payment
  (due date, paid date, method, bank account), order number, and
  corrections (KOR) for credit notes. A correction names the corrected
  invoice's KSeF number when the person types it in; otherwise the file
  says the invoice was issued outside KSeF.
- Refused with a code: no lines, an invalid seller NIP, an unknown VAT rate,
  a foreign currency without an exchange rate, a credit note without its
  invoice, a malformed KSeF number, documents other than invoices and
  credit notes, and companies outside PL. Sealed (confidential) documents
  get no download.
- Still needed: the KSeF API (session, signing with a qualified seal or
  KSeF token), storing the KSeF number on the invoice and printing it,
  offline mode with KOD I / KOD II QR codes, Polish PDF labels, split
  payment (MPP) above 15 000 PLN, GTU and procedure markers, JST / GV
  buyers, advance invoices (ZAL / ROZ), margin schemes, cash accounting and
  reverse-charge supplies of goods to EU buyers (treated as services). The
  owner must register the API integration and test on the KSeF test
  environment with a real NIP.

### Hungary – NAV Online Számla

- Every invoice is reported in real time to NAV in the Online Számla 3.0
  XML (domestic B2B since 2018, all invoices since 2021).
- **Not built, by decision.** An invoice made in invoicing software must be
  reported by that software, machine to machine (23/2014 NGM rendelet
  § 13/A and § 13/B, https://njt.jog.gov.hu/jogszabaly/2014-23-20-2X).
  There is no manual upload of a software-made invoice; the manual web form
  is only for invoices written by hand. So the Polish approach (a file the
  company uploads itself) does not work here.
- Needs: a NAV technical user per company (created by the company in the
  NAV portal,
  https://nav.gov.hu/Elethelyzetek-adozasa/vallalkozas/Regisztracio-az-Online-Szamla-rendszerben),
  its signing and exchange keys stored by Billanta, the reporting API with
  retries and status polling.

### Romania – RO e-Factura (file built, upload by hand)

- B2G and B2B e-invoices through the ANAF SPV system (UBL CIUS-RO), B2B
  mandatory since 2024; B2C reporting since 2025.
- **Built**: "e-Factura (XML)" in the invoice's More menu for a company whose
  tax country is RO (`GET /invoices/:id/ro-efactura`,
  `generateCiusRoXml` in `packages/cz-compliance/src/ubl-cius-ro.ts`, on top
  of the shared `ubl-generator.ts`). The company uploads it itself with the
  free MF application in SPV (OMF 1365/2021) and can check it first in
  ANAF's validator. No API, no stored certificate.
- Format: UBL 2.1 with CIUS-RO 1.0.1 (OMF 4092/2022), CustomizationID
  `urn:cen.eu:en16931:2017#compliant#urn:efactura.mfinante.ro:CIUS-RO:1.0.1`,
  no ProfileID.
- Mapped: county (ISO 3166-2:RO) from the postal code prefix, Bucharest as
  `RO-B` with `SECTOR1`–`SECTOR6` as the city (BR-RO-100/110); a non-RON
  invoice adds TaxCurrencyCode RON and a second TaxTotal in RON
  (BR-RO-030); a seller outside VAT is identified by its CUI (BT-32,
  BR-RO-065); a private buyer without a CNP gets 13 zeros (BT-47); item
  names cut at 100 characters, the full text goes to the description;
  CIUS-RO length limits checked before building (`checkCiusRo`).
- Refused with a translated message: missing street/city/name, a Romanian
  postal code that does not give a county, a buyer with no CUI/VAT number
  that is not marked as a private person, a foreign-currency invoice
  without a rate, the length limits above.
- Validation: UBL 2.1 XSD and the CEN EN 16931 schematron pass
  (`validation/national-einvoice.validation.ts`, run by `validate:peppol`).
  The CIUS-RO schematron itself is published only on mfinante.gov.ro, which
  failed with TLS errors every time; its rules are unit-tested instead.
- Open: confirm the sector spelling (`SECTOR1` vs `Sector 1`) against the
  CIUS-RO schematron once it can be downloaded; a CNP for private buyers is
  not stored; API upload (OAuth with a qualified certificate in SPV, status
  polling, the ANAF index) is not built.
- Sources: OMF 4092/2022
  (https://static.anaf.ro/static/10/Anaf/legislatie/OMF_4092_2022.pdf),
  ANAF e-Factura page and guide
  (https://www.anaf.ro/anaf/internet/ANAF/despre_anaf/strategii_anaf/proiecte_digitalizare/e.factura,
  https://static.anaf.ro/static/10/Anaf/AsistentaContribuabili_r/Ghid_RO_eFactura.pdf),
  ANAF validator (https://www.anaf.ro/uploadxmi/), technical page
  (https://mfinante.gov.ro/web/efactura/informatii-tehnice, unreachable).

### Italy – SDI (file built, upload by hand)

- All domestic invoices go through the Sistema di Interscambio as FatturaPA
  XML, B2G since 2015 and B2B / B2C since 2019.
- **Built**: "FatturaPA (XML)" in the invoice's More menu for a company
  whose tax country is IT (`GET /invoices/:id/fatturapa`,
  `generateFatturaPaXml` in `packages/cz-compliance/src/fatturapa-generator.ts`).
  The company uploads it itself in the Agenzia's free "Fatture e
  Corrispettivi" portal; SdI receipts arrive there. No SDI channel, no
  accreditation, no stored credentials. File name
  `IT<id>_<progressive>.xml`, the progressive is base 36 from the time
  (unique per second, 00002 duplicate-name check).
- Format: FPR12 (private buyers), schema v1.2.3 in force since 2025-04-01;
  the output also validates against v1.2.4 (from 2027-01-11).
- Mapped: seller Partita IVA from the company VAT ID, its codice fiscale
  from the company's tax ID (also used as transmitter id); buyer Partita IVA
  or codice fiscale (private person), CodiceDestinatario (7 characters)
  or 0000000 with the PEC, XXXXXXX and CAP 00000 for a foreign buyer.
  The buyer's codice fiscale / SDI code / PEC are entered on the contact
  (shown for an Italian contact, stored in the existing `contacts.tax_ids`
  jsonb, no migration). RegimeFiscale RF01, or RF19 with Natura N2.2 for a
  forfettario seller; for a supply abroad without Italian VAT N2.1
  (services) or N3.2 / N3.1 (EU goods / export), with RiferimentoNormativo;
  the dashboard asks "services or goods?" once when it matters. Virtual
  stamp duty (BolloVirtuale, 2 EUR) above 77.47 EUR outside VAT, N3.x
  exempt, a foreign currency converted with the invoice rate. Credit notes
  as TD04 with positive amounts and DatiFattureCollegate. Text cut to
  Latin-1 / ASCII and the field lengths. SdI checks 00417, 00313,
  00419/00443/00444, 00421, 00422, 00423, 00425 and 00471 are kept by
  construction and unit-tested.
- Refused with a translated message: a 6-character SDI code (public
  administration, FPA12 is not built), domestic reverse charge (N6.x needs
  the kind of supply), a domestic 0 % line (N1/N4 etc. need the exemption
  reason), a seller without an 11-digit Partita IVA, an Italian buyer
  without Partita IVA or codice fiscale, an Italian CAP that is not 5
  digits, a credit note without the original invoice, a foreign-currency
  invoice needing the stamp duty without a rate.
- Not covered: Provincia (optional for SdI, not stored), split payment
  (EsigibilitaIVA S) and deferred VAT, withholding tax (ritenuta), the
  pension fund contribution (cassa previdenziale), TD24 deferred invoices,
  signing (not needed for a portal upload).
- Validation: official XSD v1.2.3 and v1.2.4 pass, with negative controls
  (`validation/national-einvoice.validation.ts`, pinned by SHA-256 in
  `validation/artefacts.ts`). SdI's own checks have no published
  machine-readable rule set, so they are unit-tested.
- Sources: FatturaPA format page and schemas
  (https://www.fatturapa.gov.it/it/norme-e-regole/documentazione-fattura-elettronica/formato-fatturapa/),
  Agenzia's technical specification and SdI checks
  (https://www.agenziaentrate.gov.it/portale/web/guest/schede/comunicazioni/fatture-e-corrispettivi/faq-fe/specifiche-tecniche-fe),
  Fatture e Corrispettivi guides
  (https://www1.agenziaentrate.gov.it/web_app_entrate/fatturazione_elettronica.html/guide-gallery.html).

### Croatia – Fiskalizacija 2.0 (documented only)

- Since 2026-01-01 VAT payers exchange B2B e-invoices (EN 16931, HR CIUS)
  and report them to the Porezna uprava. That only works through an
  information intermediary (informacijski posrednik) with certificates and
  the AMS address register; there is no portal where a company uploads its
  own XML.
- The free MIKROeRAČUN application of the Porezna uprava is only for
  issuers outside VAT, and invoices are typed into its form, not uploaded.
- So a file Billanta could hand out would have no free place to go, and
  being an intermediary needs certification. Not built.
- Sources: Porezna uprava, Fiskalizacija 2.0 pages and FAQ
  (https://porezna-uprava.gov.hr/hr/Kategorija/9013,
  https://porezna-uprava.gov.hr/hr/pitanja-i-odgovori-9014/9014, and
  the pages 8149 and 8049 on MIKROeRAČUN and intermediaries).

### Finland – reference number, virtual bar code, Procountor and Netvisor

- Every invoice of a company taxed in Finland carries a payment reference made
  from its invoice number: the national viitenumero (7-3-1 check digit) or
  the RF reference (ISO 11649). Automatic picks the national one for a euro
  invoice to a Finnish or unknown buyer and RF otherwise; Settings → Country
  and documents can force either (`fiReference` in `country_prefs`). It is
  printed on the PDF and the public page, goes in the UBL PaymentID (BT-83)
  and, in RF form, in the EPC QR code's structured reference.
- The virtual bar code (pankkiviivakoodi, version 4 for a national reference,
  5 for RF) is printed as digits on the PDF and the public page for a euro
  amount still due to a Finnish IBAN. The Code 128 bars themselves are not
  drawn.
- Exports (Settings → Exports, `accounting_export` gate): `procountor.csv`
  for Procountor's invoice import and `netvisor-finvoice.zip` with one
  Finvoice 3.0 file per invoice for Netvisor's XML import. Sales only; sealed
  amounts are refused, as for Pohoda.
- Not verified against the products: whether Netvisor takes a ZIP or several
  invoices in one file, Procountor's 13.5 % row rate and its handling of
  the total column. No real import was tested.
- Sources: Finanssiala Bank Bar Code Guide 5.3
  (https://www.finanssiala.fi/wp-content/uploads/2021/03/Bank_bar_code_guide.pdf),
  Finvoice 3.0 schema (https://file.finanssiala.fi/finvoice/Finvoice3.0.xsd),
  Procountor invoice import
  (https://help.procountor.fi/en/articles/532417-invoice-data-import-file),
  Netvisor Finvoice import
  (https://support.netvisor.fi/en/articles/766916-finvoice-import).

## Prices

`apps/backend/src/billing/plan-currencies.ts` (and the frontend copy
`apps/frontend/lib/plan-currencies.ts`) hold **proposed, unapproved** prices
for PLN, HUF, RON, GBP, CHF, SEK, NOK, DKK, USD, AUD, NZD, CAD and SGD. They
are derived from the EUR prices at fixed reference rates and moved to local
price points; a spec keeps them within 10 % of EUR and the two copies equal.
Nothing shows them until the flag is on.

Card checkout is ready for them: with `PLAN_EXTRA_CURRENCIES=1` (backend)
and `NEXT_PUBLIC_PLAN_EXTRA_CURRENCIES=1` (frontend build) the billing panel
offers every currency the backend returns in `prices`, Checkout and the
monthly/yearly switch send the proposed price as inline `price_data` (no
Stripe Price objects needed), the webhook stores the currency, and referral
rewards convert it through EUR at the reference rate. Before flipping it:

- approve the price table;
- enable the currencies in the Stripe account (and in the payment method
  configuration, if one is set) – Stripe must support settlement for them;
- add-ons and credit packs stay CZK / EUR only: a subscription in another
  currency cannot add card add-ons (the backend refuses, the panel hides the
  button) until add-on prices exist in that currency;
- bank transfer (proformas) stays CZK only.

### One list for the EU and EEA

Every company registered in the EU, Iceland, Liechtenstein or Norway pays
the same base list, in whichever offered currency it picks. Geo-blocking
Regulation (EU) 2018/302, art. 4(1)(b), forbids different general
conditions of access, prices included, by a customer's nationality, place
of residence or place of establishment for electronically supplied
services, and Billanta is one. Its art. 4(2) lets prices differ only where
they are not tied to those three, and a list picked from the registered
country is tied to exactly that.

So the old higher euro list (DE, AT, NL, BE, LU, IE, FI and FR on Start
7.49 / 5.99 €, Plus 13.99 / 11.49 €, Business 27.99 / 22.99 €) is gone:
`EUR_HIGH_TIER_COUNTRIES` is empty and `eurPriceTierFor()` answers `base` for
any EU/EEA country, even one put back on the list. `PLAN_EUR_HIGH_TIER` and
its code path stay so a subscription sold on that list keeps its price: the
monthly/yearly switch still reads `priceTier: high` from its metadata. A
spec checks every EU/EEA country stays on the base list with every flag on.

### Country tiers outside the EU and EEA

`PLAN_COUNTRY_TIERS=1`, read at run time by both apps, prices companies
outside the EU/EEA on one of three lists by GDP per capita (PPP, World Bank
WDI `NY.GDP.PCAP.PP.CD`, 2025 values, AE 2024, read 2026-12-07). The EU
average is 65,503: at or above it `high`, below half of it (32,752) `low`,
the rest `base`. The table is `COUNTRY_PRICE_TIERS` in
`apps/backend/src/billing/plan-currencies.ts`; edit it there, the frontend
copy must match (a spec compares them). A country missing from it is `base`.

| Tier | Countries |
|---|---|
| high | SG, QA, CH, US, HK, AE, SA, AU, BH, CA |
| base | GB, KR, NZ, JP, OM (and any country not listed) |
| low | TH |

Monthly / yearly per month:

| List | Start | Plus | Business |
|---|---|---|---|
| high EUR | 7.49 / 5.99 | 13.99 / 11.49 | 27.99 / 22.99 |
| high USD | 11.99 / 9.99 | 21.99 / 17.99 | 41.99 / 34.99 |
| high GBP | 9.49 / 7.99 | 17.99 / 14.99 | 34.99 / 28.99 |
| high CHF | 11.90 / 9.50 | 22.90 / 18.90 | 41.90 / 34.90 |
| high AUD | 17.99 / 14.99 | 33.99 / 27.99 | 65.99 / 53.99 |
| high NZD | 18.99 / 15.99 | 35.99 / 29.99 | 69.99 / 58.99 |
| high CAD, SGD | 15.49 / 12.99 | 28.99 / 23.99 | 55.99 / 46.99 |
| base | the normal list (EUR, CZK and the proposed currencies) | | |
| low EUR | 3.49 / 2.99 | 6.99 / 5.99 | 13.99 / 11.99 |
| low USD | 3.99 / 3.49 | 7.99 / 6.49 | 15.99 / 12.99 |

These are fixed, rounded prices, not live exchange rates. With the flag on:

- tier and currency both follow the company's registered country
  (`tenants.country`), never the request or the visitor's IP. The currency
  is the country's own when plans are priced in it on that tier, else USD in
  the Americas when offered, else EUR. The company cannot pick another one
  (`currency_not_offered`), so a US company cannot buy the low list or a
  cheaper currency;
- Checkout writes `priceTier` and `priceCountry` on the subscription's
  metadata, and the monthly/yearly switch prices from `priceTier`, so a
  running subscription keeps the list it was sold at (one sold before has
  none and stays `base`). Nothing touches live subscriptions;
- bank-transfer proformas are koruna only, so a locked company cannot
  request one (`currency_not_offered`); the prepaid cron still renews a
  koruna period bought before;
- /pricing and the homepage and comparison "from" price use the same terms
  for the country the page opens with (from the locale and the open packs).
  Geo-IP is never used at checkout. On the public pages the CDN country header
  (`cf-ipcountry`) may pick the country the examples and prices are shown
  for, when no country was picked in the header and the country is open; the
  server-rendered HTML always uses the locale's country
  (`app/api/public/country-context`). An unknown country shows the base euro
  price;
- referral rewards are a share of what the company actually paid, so they
  follow the tier by themselves; platform insights still estimate MRR from
  the base list;
- add-ons and packs keep their one euro price everywhere.
