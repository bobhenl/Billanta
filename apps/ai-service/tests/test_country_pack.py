"""The voice pipeline for companies outside CZ / SK (country packs).

The `aiContext` fixtures below have the shape the backend's
`aiCountryContext()` sends with a verified channel link
(apps/backend/src/ai/ai-country-context.ts). OpenAI and the backend are
faked; nothing here calls a paid API.
"""

from __future__ import annotations

import json
from decimal import Decimal

import httpx

from app.pipeline import voice_to_invoice as v2i
from app.pipeline.country_pack import (
    apply_country_rules,
    build_pack_extraction_prompt,
    build_pack_extraction_schema,
)
from app.pipeline.schemas import (
    AiCountryContext,
    AresEnrichment,
    AresMatchStatus,
    Channel,
    ExtractedInvoiceDraft,
    TenantContext,
)
from tests.test_extract_invoice_data import _patch_openai

DUMMY_REQUEST = httpx.Request("POST", "https://example.test")
FALLBACK = ["EUR", "USD", "GBP", "CZK", "PLN"]


def _ctx(**overrides) -> dict:
    base = {
        "country": "DE",
        "countryName": "Germany",
        "legacy": False,
        "homeCurrency": "EUR",
        "currencies": FALLBACK,
        "documentLanguage": "de",
        "inputLanguages": ["de", "en"],
        "numberLocale": "de-DE",
        "decimalSeparator": ",",
        "groupSeparator": ".",
        "dateOrder": "DMY",
        "vatPayer": True,
        "taxKind": "vat",
        "taxName": "Umsatzsteuer (USt.)",
        "vatRates": [
            {"rate": 19, "kind": "standard"},
            {"rate": 7, "kind": "reduced"},
            {"rate": 0, "kind": "zero"},
        ],
        "openRates": False,
        "standardVatRate": 19,
        "taxIdKinds": [
            {"kind": "company", "label": "Handelsregisternummer", "example": "HRB 12345"},
            {"kind": "vat", "label": "USt-IdNr.", "example": "DE123456789"},
        ],
        "euVat": True,
        "domesticReverseCharge": True,
        "buyerLookup": "registry",
    }
    base.update(overrides)
    return base


DE = _ctx()
GB = _ctx(
    country="GB", countryName="United Kingdom", homeCurrency="GBP",
    currencies=["GBP", "EUR", "USD", "CZK", "PLN"], documentLanguage="en",
    inputLanguages=["en"], numberLocale="en-GB", decimalSeparator=".", groupSeparator=",",
    taxName="VAT",
    vatRates=[{"rate": 20, "kind": "standard"}, {"rate": 5, "kind": "reduced"}, {"rate": 0, "kind": "zero"}],
    standardVatRate=20,
    taxIdKinds=[
        {"kind": "company", "label": "Company number", "example": "00445790"},
        {"kind": "vat", "label": "VAT registration number", "example": "GB123456789"},
    ],
    euVat=False, domesticReverseCharge=True,
)
US = _ctx(
    country="US", countryName="United States", homeCurrency="USD",
    currencies=["USD", "EUR", "GBP", "CZK", "PLN"], documentLanguage="en",
    inputLanguages=["en", "es"], numberLocale="en-US", decimalSeparator=".", groupSeparator=",",
    dateOrder="MDY", taxKind="sales_tax", taxName="sales tax",
    vatRates=[{"rate": 0, "kind": "zero"}], openRates=True, standardVatRate=None,
    taxIdKinds=[{"kind": "company", "label": "EIN", "example": "12-3456789"}],
    euVat=False, domesticReverseCharge=False,
)
CH = _ctx(
    country="CH", countryName="Switzerland", homeCurrency="CHF",
    currencies=["CHF", "EUR", "USD", "GBP", "CZK", "PLN"], documentLanguage="de",
    inputLanguages=["de", "fr", "it", "en"], numberLocale="de-CH", decimalSeparator=".",
    groupSeparator="’", taxName="MWST",
    vatRates=[
        {"rate": 8.1, "kind": "standard"}, {"rate": 3.8, "kind": "parking"},
        {"rate": 2.6, "kind": "reduced"}, {"rate": 0, "kind": "zero"},
    ],
    standardVatRate=8.1,
    taxIdKinds=[
        {"kind": "company", "label": "UID", "example": "CHE-123.456.788"},
        {"kind": "vat", "label": "MWST-Nr.", "example": "CHE-123.456.788 MWST"},
    ],
    euVat=False, domesticReverseCharge=False,
)
CZ_LEGACY = _ctx(country="CZ", countryName="Czechia", legacy=True, homeCurrency="CZK")


def _tenant(ctx: dict, tenant_id: str = "t-1") -> TenantContext:
    context = AiCountryContext.model_validate(ctx)
    return TenantContext(tenant_id=tenant_id, country=context.country, home_currency=context.home_currency, ai_context=context)


def _draft(**overrides) -> ExtractedInvoiceDraft:
    data = {
        "counterparty_name_raw": "Müller GmbH",
        "counterparty_ico": None,
        "counterparty_vat_id": None,
        "counterparty_country": None,
        "reverse_charge_mentioned": False,
        "line_items": [{"description": "Beratung", "quantity": 3, "unit_price": 1234.5, "vat_rate": 19}],
        "currency": "EUR",
        "due_date_hint": "in 14 Tagen",
        "notes": None,
    }
    data.update(overrides)
    return ExtractedInvoiceDraft.model_validate(data)


# --- resolve_tenant reads aiContext --------------------------------------


class _FakeClient:
    def __init__(self, responses: list[httpx.Response]):
        self._responses = list(responses)
        self.calls: list[tuple[str, dict]] = []

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc_info):
        return False

    async def post(self, url, **kwargs):
        self.calls.append((url, kwargs))
        return self._responses.pop(0)


def _patch_http(monkeypatch, *responses: httpx.Response) -> _FakeClient:
    fake = _FakeClient(list(responses))
    monkeypatch.setattr(v2i.httpx, "AsyncClient", lambda *a, **k: fake)
    return fake


def _resp(status: int, body=None) -> httpx.Response:
    return httpx.Response(status, request=DUMMY_REQUEST, json=body)


async def test_resolve_tenant_parses_the_camel_case_ai_context(monkeypatch, settings):
    _patch_http(monkeypatch, _resp(200, {"tenantId": "t-de", "country": "DE", "homeCurrency": "EUR", "aiContext": DE}))

    tenant = await v2i.resolve_tenant(Channel.TELEGRAM, "1", settings=settings)

    assert tenant is not None and tenant.pack is not None
    assert tenant.pack.decimal_separator == ","
    assert [r.rate for r in tenant.pack.vat_rates] == [19, 7, 0]
    assert tenant.pack.tax_id_kinds[1].label == "USt-IdNr."


async def test_resolve_tenant_ignores_a_malformed_ai_context(monkeypatch, settings):
    _patch_http(monkeypatch, _resp(200, {"tenantId": "t-x", "country": "DE", "homeCurrency": "EUR", "aiContext": {"vatRates": "nope"}}))

    tenant = await v2i.resolve_tenant(Channel.TELEGRAM, "1", settings=settings)

    assert tenant == TenantContext(tenant_id="t-x", country="DE", home_currency="EUR")


def test_a_legacy_context_is_not_a_pack():
    assert _tenant(CZ_LEGACY).pack is None
    assert TenantContext(tenant_id="t").pack is None


# --- the prompt -----------------------------------------------------------


def test_de_prompt_names_german_conventions_and_no_czech():
    prompt = build_pack_extraction_prompt(AiCountryContext.model_validate(DE))

    assert "Germany" in prompt and "German" in prompt
    assert 'decimal separator ","' in prompt and "1.234,50" in prompt
    assert "5.12.2026" in prompt
    assert "19 % (standard), 7 % (reduced), 0 % (zero / exempt)" in prompt
    assert "USt-IdNr. (e.g. DE123456789)" in prompt
    assert "Default currency to EUR" in prompt
    for czech in ("Czech", "Slovak", "IČO", "CZK", "dnů"):
        assert czech not in prompt


def test_gb_prompt_uses_pounds_and_uk_rates():
    prompt = build_pack_extraction_prompt(AiCountryContext.model_validate(GB))

    assert "Default currency to GBP" in prompt
    assert "20 % (standard), 5 % (reduced)" in prompt
    assert "1,234.50" in prompt
    assert "Company number (e.g. 00445790)" in prompt


def test_us_prompt_has_month_first_dates_and_no_fixed_rate():
    prompt = build_pack_extraction_prompt(AiCountryContext.model_validate(US))

    assert "12/5/2026" in prompt and "M-D-Y" in prompt
    assert "depends on the state" in prompt
    assert "Spanish" in prompt


def test_ch_prompt_has_swiss_rates_and_apostrophe_grouping():
    prompt = build_pack_extraction_prompt(AiCountryContext.model_validate(CH))

    assert "8.1 % (standard), 3.8 % (parking), 2.6 % (reduced)" in prompt
    assert "1’234.50" in prompt
    assert "French" in prompt and "Italian" in prompt
    assert "Default currency to CHF" in prompt


def test_non_payer_prompt_forbids_rates():
    prompt = build_pack_extraction_prompt(AiCountryContext.model_validate(_ctx(vatPayer=False)))
    assert "not registered for Umsatzsteuer (USt.): vat_rate is always null" in prompt


def test_pack_schema_adds_buyer_fields_and_limits_currency():
    schema = build_pack_extraction_schema(v2i.EXTRACTION_JSON_SCHEMA, AiCountryContext.model_validate(CH))

    assert schema["properties"]["currency"]["enum"] == ["CHF", "EUR", "USD", "GBP", "CZK", "PLN"]
    for key in ("counterparty_vat_id", "counterparty_country", "reverse_charge_mentioned"):
        assert key in schema["properties"] and key in schema["required"]
    # Strict mode needs every property listed as required.
    assert set(schema["required"]) == set(schema["properties"])
    # The shared base schema is left as it was.
    assert "counterparty_vat_id" not in v2i.EXTRACTION_JSON_SCHEMA["properties"]


# --- the rules applied after the model ------------------------------------


def test_de_rates_outside_the_pack_become_none():
    ctx = AiCountryContext.model_validate(DE)
    draft = _draft(line_items=[
        {"description": "a", "quantity": 1, "unit_price": 1, "vat_rate": 21},
        {"description": "b", "quantity": 1, "unit_price": 1, "vat_rate": 7},
        {"description": "c", "quantity": 1, "unit_price": 1, "vat_rate": None},
    ])

    out = apply_country_rules(draft, ctx)

    assert [i.vat_rate for i in out.line_items] == [None, Decimal(7), None]


def test_ch_decimal_rate_is_kept():
    out = apply_country_rules(_draft(currency="CHF", line_items=[
        {"description": "a", "quantity": 1, "unit_price": 1, "vat_rate": 8.1},
        {"description": "b", "quantity": 1, "unit_price": 1, "vat_rate": 19},
    ]), AiCountryContext.model_validate(CH))

    assert [i.vat_rate for i in out.line_items] == [Decimal("8.1"), None]
    assert out.currency == "CHF"


def test_us_accepts_a_stated_state_rate_but_not_a_silly_one():
    out = apply_country_rules(_draft(currency="USD", line_items=[
        {"description": "a", "quantity": 1, "unit_price": 1, "vat_rate": 8.875},
        {"description": "b", "quantity": 1, "unit_price": 1, "vat_rate": 45},
    ]), AiCountryContext.model_validate(US))

    assert [i.vat_rate for i in out.line_items] == [Decimal("8.875"), None]


def test_currency_outside_the_list_becomes_home():
    out = apply_country_rules(_draft(currency="JPY"), AiCountryContext.model_validate(GB))
    assert out.currency == "GBP"


def test_non_payer_gets_no_rates_and_no_reverse_charge():
    out = apply_country_rules(_draft(reverse_charge_mentioned=True), AiCountryContext.model_validate(_ctx(vatPayer=False)))

    assert out.line_items[0].vat_rate is None
    assert out.reverse_charge_mentioned is False


def test_reverse_charge_kept_for_a_registered_business_and_country_normalised():
    out = apply_country_rules(
        _draft(reverse_charge_mentioned=True, counterparty_country="at"), AiCountryContext.model_validate(DE)
    )

    assert out.reverse_charge_mentioned is True
    assert out.counterparty_country == "AT"


# --- extraction end to end (OpenAI faked) ----------------------------------


async def test_extract_for_de_uses_the_pack_prompt_and_rules(monkeypatch, settings):
    completions = _patch_openai(monkeypatch, contents=[json.dumps({
        "counterparty_name_raw": "Müller GmbH",
        "counterparty_ico": None,
        "counterparty_vat_id": "ATU13585627",
        "counterparty_country": "AT",
        "reverse_charge_mentioned": True,
        "line_items": [{"description": "Beratung", "quantity": 3, "unit_price": 1234.5, "vat_rate": 21}],
        "currency": "EUR",
        "due_date_hint": "in 14 Tagen",
        "notes": None,
    })])

    draft = await v2i.extract_invoice_data("Rechnung an Müller ...", tenant=_tenant(DE), settings=settings)

    call = completions.calls[0]
    assert "Germany" in call["messages"][0]["content"]
    schema = call["response_format"]["json_schema"]["schema"]
    assert "counterparty_vat_id" in schema["properties"]
    assert draft.counterparty_vat_id == "ATU13585627"
    assert draft.reverse_charge_mentioned is True
    assert draft.line_items[0].vat_rate is None  # 21 % is Czech, not German


async def test_extract_for_cz_keeps_the_original_prompt_and_schema(monkeypatch, settings):
    completions = _patch_openai(monkeypatch, contents=[json.dumps({
        "counterparty_name_raw": "Jan Novák",
        "counterparty_ico": "12345678",
        "line_items": [{"description": "Web", "quantity": 1, "unit_price": 15000, "vat_rate": 21}],
        "currency": "CZK",
        "due_date_hint": "do 14 dnů",
        "notes": None,
    })])

    draft = await v2i.extract_invoice_data("Faktura ...", tenant=_tenant(CZ_LEGACY), settings=settings)

    call = completions.calls[0]
    assert call["messages"][0]["content"] == v2i.EXTRACTION_SYSTEM_PROMPT
    assert call["response_format"]["json_schema"]["schema"] is v2i.EXTRACTION_JSON_SCHEMA
    assert draft.line_items[0].vat_rate == Decimal(21)


# --- buyer lookup -----------------------------------------------------------


async def test_pack_buyer_lookup_posts_ids_with_the_tenant(monkeypatch, settings):
    fake = _patch_http(monkeypatch, _resp(200, {
        "contact_id": None, "company_id": None, "legal_name": "Red Bull GmbH",
        "vat_id": "ATU13585627", "country": "AT", "is_vat_payer": True, "source": "vies",
    }))
    draft = _draft(counterparty_vat_id="ATU13585627", counterparty_country="AT")

    result = await v2i.enrich_buyer(draft, _tenant(DE, "t-de"), settings=settings)

    url, kwargs = fake.calls[0]
    assert url == "/api/v1/contacts/buyer-lookup"
    assert kwargs["json"] == {"tenant_id": "t-de", "vat_id": "ATU13585627", "country": "AT", "name": "Müller GmbH"}
    assert result.status is AresMatchStatus.MATCHED
    assert result.matched_legal_name == "Red Bull GmbH"
    assert result.matched_vat_id == "ATU13585627" and result.matched_country == "AT"
    # Never asserted, whatever the register says.
    assert result.is_vat_payer is None


async def test_pack_buyer_lookup_maps_404_and_409(monkeypatch, settings):
    _patch_http(monkeypatch, _resp(404, {"message": "buyer_not_found"}), _resp(409, {"message": "buyer_ambiguous"}))
    draft = _draft(counterparty_ico="00445790")

    assert (await v2i.lookup_buyer(draft, tenant_id="t", settings=settings)).status is AresMatchStatus.NOT_FOUND
    assert (await v2i.lookup_buyer(draft, tenant_id="t", settings=settings)).status is AresMatchStatus.AMBIGUOUS


async def test_pack_buyer_lookup_without_ids_is_skipped(monkeypatch, settings):
    fake = _patch_http(monkeypatch)

    result = await v2i.lookup_buyer(_draft(), tenant_id="t", settings=settings)

    assert result.status is AresMatchStatus.SKIPPED_NO_ICO
    assert fake.calls == []


async def test_cz_buyer_goes_to_ares_with_the_tenant(monkeypatch, settings):
    fake = _patch_http(monkeypatch, _resp(200, {"ico": "12345678", "legal_name": "Jan Novák s.r.o."}))
    draft = ExtractedInvoiceDraft(counterparty_name_raw="Jan Novák", counterparty_ico="12345678")

    result = await v2i.enrich_buyer(draft, _tenant(CZ_LEGACY, "t-cz"), settings=settings)

    url, kwargs = fake.calls[0]
    assert url == "/api/v1/contacts/ares-lookup"
    assert kwargs["json"] == {"ico": "12345678", "tenant_id": "t-cz"}
    assert result.matched_legal_name == "Jan Novák s.r.o."


# --- the draft payload --------------------------------------------------------


async def test_cz_draft_payload_has_no_pack_keys(monkeypatch, settings):
    fake = _patch_http(monkeypatch, _resp(201, {"id": "d"}))
    draft = ExtractedInvoiceDraft(counterparty_name_raw="Jan Novák", counterparty_ico="12345678")

    await v2i.create_draft_invoice(
        "t-cz", draft, Channel.TELEGRAM, "x",
        ares_enrichment=AresEnrichment(status=AresMatchStatus.MATCHED, matched_ico="12345678"),
        settings=settings,
    )

    body = fake.calls[0][1]["json"]
    assert body["status"] == "pending_review"
    assert "counterparty_vat_id" not in body["extracted_data"]
    assert "reverse_charge_mentioned" not in body["extracted_data"]
    assert "matched_vat_id" not in body["ares_enrichment"]


async def test_pack_draft_payload_carries_buyer_fields_and_stays_pending(monkeypatch, settings):
    fake = _patch_http(monkeypatch, _resp(201, {"id": "d"}))
    draft = _draft(counterparty_vat_id="ATU13585627", counterparty_country="AT", reverse_charge_mentioned=True)

    await v2i.create_draft_invoice(
        "t-de", draft, Channel.TELEGRAM, "x",
        ares_enrichment=AresEnrichment(status=AresMatchStatus.MATCHED, matched_vat_id="ATU13585627", matched_country="AT"),
        settings=settings,
    )

    url, kwargs = fake.calls[0]
    body = kwargs["json"]
    assert url == "/api/v1/invoices/drafts"
    assert body["status"] == "pending_review"
    assert body["extracted_data"]["counterparty_vat_id"] == "ATU13585627"
    assert body["extracted_data"]["reverse_charge_mentioned"] is True
    assert body["ares_enrichment"]["matched_country"] == "AT"
