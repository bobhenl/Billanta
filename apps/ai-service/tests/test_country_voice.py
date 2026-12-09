"""The voice pipeline for Ireland, Germany and Japan, held against Czech.

Each fixture differs from CZ in a way the output has to show: IE writes
English, uses 23 % and a CRO number; DE uses 19 %, the USt-IdNr. and dotted
dates; JP uses JPY, 10 / 8 % consumption tax, a 登録番号 and year-first dates
with slashes. OpenAI and the backend are faked.
"""

from __future__ import annotations

import json

import httpx

from app.pipeline import voice_to_invoice as v2i
from app.pipeline.country_pack import build_pack_extraction_prompt, date_example, language_name, voice_prompt
from app.pipeline.replies import REPLIES, reply, reply_language
from app.pipeline.schemas import (
    AiCountryContext,
    AresEnrichment,
    AresMatchStatus,
    Channel,
    ExtractedInvoiceDraft,
    TenantContext,
)
from tests.test_country_pack import CZ_LEGACY, _ctx, _tenant
from tests.test_extract_invoice_data import _patch_openai

IE = _ctx(
    country="IE", countryName="Ireland", homeCurrency="EUR", documentLanguage="en",
    inputLanguages=["en"], numberLocale="en-IE", decimalSeparator=".", groupSeparator=",",
    dateOrder="DMY", dateSeparator="/", taxName="VAT",
    vatRates=[
        {"rate": 23, "kind": "standard"}, {"rate": 13.5, "kind": "reduced"},
        {"rate": 9, "kind": "reduced"}, {"rate": 0, "kind": "zero"},
    ],
    standardVatRate=23,
    taxIdKinds=[
        {"kind": "vat", "label": "VAT number", "example": "IE6388047V"},
        {"kind": "company", "label": "CRO number", "example": "123456"},
    ],
    euVat=True, domesticReverseCharge=False,
)
DE = _ctx(dateSeparator=".")
JP = _ctx(
    country="JP", countryName="Japan", homeCurrency="JPY",
    currencies=["JPY", "EUR", "USD", "GBP", "CZK", "PLN"], documentLanguage="ja",
    inputLanguages=["ja", "en"], numberLocale="ja-JP", decimalSeparator=".", groupSeparator=",",
    dateOrder="YMD", dateSeparator="/", taxName="Consumption tax",
    vatRates=[{"rate": 10, "kind": "standard"}, {"rate": 8, "kind": "reduced"}, {"rate": 0, "kind": "zero"}],
    standardVatRate=10,
    taxIdKinds=[
        {"kind": "vat", "label": "Invoice registration number", "example": "T1234567890123"},
        {"kind": "company", "label": "Corporate number", "example": "1234567890123"},
    ],
    euVat=False, domesticReverseCharge=False,
)

CZECH_WORDS = ("Czech", "Slovak", "IČO", "CZK", "DPH", "dnů")


def _prompt(ctx: dict) -> str:
    return build_pack_extraction_prompt(AiCountryContext.model_validate(ctx))


# --- extraction prompt -------------------------------------------------------


def test_each_country_gets_its_own_tax_ids_rates_and_currency():
    ie, de, jp = _prompt(IE), _prompt(DE), _prompt(JP)
    assert "Ireland" in ie and "23 % (standard)" in ie and "CRO number" in ie and "Default currency to EUR" in ie
    assert "Germany" in de and "19 % (standard)" in de and "USt-IdNr." in de
    assert "Japan" in jp and "10 % (standard), 8 % (reduced)" in jp and "T1234567890123" in jp
    assert "Default currency to JPY" in jp
    for prompt in (ie, de, jp):
        for word in CZECH_WORDS:
            assert word not in prompt


def test_japanese_is_named_not_passed_as_a_code():
    assert language_name("ja") == "Japanese"
    assert "Japanese, English" in _prompt(JP)


def test_date_example_uses_the_country_separator():
    assert date_example(AiCountryContext.model_validate(JP)) == "2026/12/5"
    assert date_example(AiCountryContext.model_validate(IE)) == "5/12/2026"
    assert date_example(AiCountryContext.model_validate(DE)) == "5.12.2026"
    # Backends that do not send the separator yet keep the old guess.
    assert date_example(AiCountryContext.model_validate(_ctx(dateOrder="YMD"))) == "2026-12-5"


def test_the_shared_schema_no_longer_calls_the_buyer_id_czech():
    description = ExtractedInvoiceDraft.model_fields["counterparty_ico"].description or ""
    assert "Czech/Slovak business ID" not in description
    assert "not an error" in description
    assert "dnů" not in (ExtractedInvoiceDraft.model_fields["due_date_hint"].description or "")


async def test_jp_extraction_holds_currency_and_rates_to_japan(monkeypatch, settings):
    completions = _patch_openai(monkeypatch, contents=[json.dumps({
        "counterparty_name_raw": "株式会社山田",
        "counterparty_ico": None,
        "counterparty_vat_id": None,
        "counterparty_country": None,
        "reverse_charge_mentioned": False,
        "line_items": [
            {"description": "コンサルティング", "quantity": 3, "unit_price": 15000, "vat_rate": 10},
            {"description": "書籍", "quantity": 1, "unit_price": 2000, "vat_rate": 21},
        ],
        "currency": "CZK2",
        "due_date_hint": "月末まで",
        "notes": None,
    })])

    draft = await v2i.extract_invoice_data("株式会社山田に請求書…", tenant=_tenant(JP), settings=settings)

    assert "Japan" in completions.calls[0]["messages"][0]["content"]
    assert draft.currency == "JPY"
    assert [item.vat_rate for item in draft.line_items] == [10, None]
    assert draft.counterparty_ico is None


# --- Whisper vocabulary ---------------------------------------------------------


def test_voice_prompt_carries_the_country_vocabulary():
    assert voice_prompt(AiCountryContext.model_validate(IE)) == "VAT, VAT number IE6388047V, CRO number 123456, EUR."
    jp = voice_prompt(AiCountryContext.model_validate(JP))
    assert jp is not None and "Consumption tax" in jp and "T1234567890123" in jp and jp.endswith("JPY.")
    de = voice_prompt(AiCountryContext.model_validate(DE))
    assert de is not None and "DE123456789" in de and "EUR" in de


def test_czech_companies_send_no_voice_prompt():
    assert voice_prompt(_tenant(CZ_LEGACY).pack) is None
    assert voice_prompt(TenantContext(tenant_id="t").pack) is None


async def _run(monkeypatch, settings, tenant: TenantContext, enrichment: AresEnrichment):
    seen: dict = {}

    async def fake_resolve_tenant(*args, **kwargs):
        return tenant

    async def fake_download_media(*args, **kwargs):
        return b"audio"

    async def fake_transcribe_audio(*args, **kwargs):
        seen["transcribe"] = kwargs
        return "transcript"

    async def fake_extract_invoice_data(*args, **kwargs):
        return ExtractedInvoiceDraft(counterparty_name_raw="Murphy Ltd", currency=tenant.home_currency)

    async def fake_enrich_buyer(*args, **kwargs):
        return enrichment

    async def fake_create_draft_invoice(*args, **kwargs):
        seen["draft"] = kwargs
        return httpx.Response(201, request=httpx.Request("POST", "https://example.test"))

    monkeypatch.setattr(v2i, "resolve_tenant", fake_resolve_tenant)
    monkeypatch.setattr(v2i, "download_media", fake_download_media)
    monkeypatch.setattr(v2i, "transcribe_audio", fake_transcribe_audio)
    monkeypatch.setattr(v2i, "extract_invoice_data", fake_extract_invoice_data)
    monkeypatch.setattr(v2i, "enrich_buyer", fake_enrich_buyer)
    monkeypatch.setattr(v2i, "create_draft_invoice", fake_create_draft_invoice)
    await v2i.orchestrate(
        channel=Channel.TELEGRAM, external_user_id="1", file_id="f", mime_type="audio/ogg", settings=settings
    )
    return seen


async def test_orchestrate_sends_the_pack_vocabulary_to_whisper(monkeypatch, settings):
    skipped = AresEnrichment(status=AresMatchStatus.SKIPPED_NO_ICO)
    jp = await _run(monkeypatch, settings, _tenant(JP), skipped)
    cz = await _run(monkeypatch, settings, _tenant(CZ_LEGACY), skipped)
    assert "T1234567890123" in jp["transcribe"]["prompt"]
    assert cz["transcribe"]["prompt"] is None
    # No language is forced: an English note from a Japanese company stays English.
    assert "language" not in jp["transcribe"]


async def test_an_irish_buyer_without_any_id_is_not_flagged(monkeypatch, settings):
    seen = await _run(monkeypatch, settings, _tenant(IE), AresEnrichment(status=AresMatchStatus.SKIPPED_NO_ICO))
    assert seen["draft"]["needs_attention"] is False


# --- bot replies -----------------------------------------------------------------


def test_replies_follow_the_company_language():
    assert reply_language("ja", "JP") == "ja"
    assert reply_language("de", "DE") == "de"
    assert reply_language("en", "IE") == "en"
    assert reply("linked", "ja") == REPLIES["ja"]["linked"]
    assert "設定 → 連携チャネル" in reply("invalid", "ja")


def test_nordic_and_baltic_replies_quote_their_own_dashboard_labels():
    assert "Inställningar → Länkade kanaler" in reply("invalid", "sv")
    assert "Settings → Linked channels" not in reply("invalid", "lt")
