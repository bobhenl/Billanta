# Peppol sending for BE, NO (and later AE)

Research date: **2026-12-07**. Companion to [sk-peppol-providers.md](sk-peppol-providers.md)
(the Slovak 2027 mandate) and [country-packs.md](country-packs.md).

Billanta already builds Peppol BIS Billing 3.0 UBL. This page covers what was
missing to open Belgium and Norway: the right Peppol address per country, a
provider (access point) that sends for many companies through one API, and
the send button. Nobody has been contacted and no account was created; all
facts come from public pages, linked below.

## What each country needs

| | Belgium | Norway | UAE |
|---|---|---|---|
| Mandate | B2B e-invoices over Peppol since 2026-01-01 | B2B e-invoices over Peppol from 2027-01-01 (B2G already) | From 2027-01-01 (large) / 2027-07-01 (others), MoF "5-corner" model |
| Document | Peppol BIS Billing 3.0 | EHF Billing 3.0 = Peppol BIS Billing 3.0 plus Norwegian rules (NO-R-*) | PINT AE, a separate Peppol specification |
| Participant ID | `0208:<KBO number>` (10 digits, mod 97). `9925:BE…` (VAT) is optional | `0192:<organisasjonsnummer>` (9 digits, mod 11) | `0235:<TIN>` (first 10 digits of the TRN) |
| Billanta | **Sendable** | **Sendable** | Not sendable (see gaps) |

Sources:

- Peppol BIS Billing 3.0 and its rules: https://docs.peppol.eu/poacc/billing/3.0/bis/ and https://docs.peppol.eu/poacc/billing/3.0/rules/ubl-peppol/
- Participant identifier schemes (code list): https://docs.peppol.eu/edelivery/codelists/
- Belgium, which identifier to use (all companies get 0208 from the KBO/BCE; 9925 is optional): https://einvoice.belgium.be/en/FAQ/general-questions-about-peppol
- Norway, EHF / Peppol BIS Billing 3.0 (DFØ): https://anskaffelser.no/verktoy/veiledere/elektronisk-faktura
- UAE: PINT AE specification https://docs.peppol.eu/poac/ae/ and the MoF guidelines https://mof.gov.ae/wp-content/uploads/2026/10/UAE-Electronic-Invoicing-Guidelines_En.pdf; accredited providers https://mof.gov.ae/en/about-us/initiatives/einvoicing/einvoicing-accredited-service-providers-asps/

### Norwegian rules that bit us

- **NO-R-001**: a Norwegian seller's VAT number is `NO` + 9 digits + `MVA`.
  The UBL generator now writes it that way.
- **NO-R-002** (warning): a Norwegian AS/ASA must state "Foretaksregisteret"
  as `PartyTaxScheme[TaxScheme/ID='TAX']/CompanyID`. The generator adds it
  for a seller whose name ends in AS, ASA or NUF.

Both are covered by the `no-domestic-invoice` fixture in
`packages/cz-compliance/validation/` and pass the official schematron
(`pnpm --filter @faktur/cz-compliance validate:peppol`). The schematron files
are downloaded at the pinned version, not vendored: OpenPeppol does not
publish a licence that clearly allows redistribution.

## Provider comparison

What matters for a multi-tenant SaaS: one API key for many companies, sending
our own UBL as is (no rebuild), onboarding each company without paperwork per
tenant, webhooks for delivery status, and a price that works at 20 to 50
documents per company per month.

| Provider | Model | Price (public) | Notes |
|---|---|---|---|
| **Recommand** (BE) | Teams with many companies; send raw UBL; webhooks; playground | Free 25 docs/month, then plans: €29 for 200, €99 for 1 000, €199 for 2 500, €349 for 5 000 documents a month; overage €0.30 to €0.07. Incoming and outgoing both count, pooled per team | Open API (`/openapi`), idempotency keys, company verification by a link the owner opens. https://recommand.eu/en/pricing, https://docs.recommand.eu |
| ion-AP (NL) | Access point API, sends raw UBL | Quote only | Mature, test environment. Good fallback. https://ion-ap.net/documentation/api/API/ |
| Storecove (NL) | Large network, many countries incl. UAE | Quote only, roughly €495+/month reported | Rebuilds the document from its own JSON model; heavier integration. |
| e-invoice.be (BE) | Simple API | €0.25 per document | Belgium-centric. https://e-invoice.be/pricing |
| Billit (BE) | Accounting app with Peppol API | €7.50 to €250 per company per month | Priced per company, expensive for many small tenants. https://www.billit.eu/en-int/pricing/ |

### Recommendation

**Recommand** for BE and NO. It is the only one with a public price that fits
many small companies on one account, it accepts our UBL unchanged, has an
idempotency key on send (so a timeout cannot deliver twice) and signed
webhooks for status and company verification. Example cost: 50 companies ×
20 invoices = 1 000 outgoing documents, about **€99 a month** on the 1 000
plan (incoming e-invoices count too, so plan for the next tier once tenants
receive many).

Fallback: **ion-AP**. The provider interface (`EInvoiceProvider`) keeps the
rest of Billanta independent, so a second adapter is one file plus config.

For the **UAE** neither works: from 2027 only providers accredited by the
Ministry of Finance may exchange UAE e-invoices (Avalara, Comarch, Ecosio,
Pagero and others on the MoF list). That is a separate integration.

## What was built

- `packages/cz-compliance/src/peppol-participant.ts`: parse and check a
  Peppol participant ID (`scheme:id`), with check digits for the schemes we
  know (0208, 0192, 0235, 0245, 0088, 0007, 0106, 0184, VAT schemes). No
  directory lookup.
- Country packs get a `peppol` capability (`be`, `no`: sendable; `ae`:
  PINT AE, not sendable). The UBL generator takes the seller's and buyer's
  endpoint from it.
- Contacts: a buyer Peppol ID (`tax_ids.peppol`), checked on save. It wins
  over the address derived from the buyer's IDs.
- Backend: `RecommandEInvoiceProvider` next to the fake provider, chosen by
  `EINVOICING_PROVIDER`. Registration of the company under its country's
  scheme, sending with an idempotency key, delivery status by webhook and
  polling, company verification webhook. Migration `0142_peppol_sending`
  (`action_url` on the registration and a SECURITY DEFINER lookup for the
  verification webhook).
- Frontend: "Send via Peppol" in the invoice's More menu, only when the
  deployment has a provider and the company's country can send. The same
  dialog registers the company and links to the provider's verification page.
  Sending is always a human click.

## Configuration

Off unless set. Never commit the values.

```
EINVOICING_ENABLED=true
EINVOICING_PROVIDER=recommand
RECOMMAND_API_KEY=...
RECOMMAND_API_SECRET=...
RECOMMAND_WEBHOOK_SECRET=...        # the secret of the webhook below
# RECOMMAND_BASE_URL=https://app.recommand.eu   (default)
```

Webhook in Recommand: `https://<backend>/api/v1/webhooks/einvoicing/recommand`,
events `document.sent`, `document.delivery_status_changed`,
`document.received`, `company.verification`.

## Before BE and NO can open

1. Create a Recommand team, try everything in its playground first.
2. Set the env above on the backend and create the webhook.
3. Send a test invoice between two playground companies; check status and
   the incoming expense draft.
4. Each tenant registers from the Send via Peppol dialog and verifies its
   company on the link Recommand gives.
5. Add `BE`, `NO` to `EXTRA_COUNTRIES`.

## Gaps

- **PINT AE** is not generated. It needs, per line, an HS or SAC code and
  AED amounts; on the seller the emirate and the legal registration type;
  and an MoF-accredited provider. The pack keeps `sendable: false` until
  then.
- Receiving works through the same webhook, but the inbox UI is the one
  built for Slovakia; it has not been tested with Belgian or Norwegian
  documents.
- Credit notes for BE/NO go through the same path; no country-specific
  rules beyond the schematron are known to be missing.
