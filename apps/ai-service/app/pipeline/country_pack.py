"""Extraction prompt, schema and rules for a company outside CZ / SK.

The backend sends the country pack facts with the verified channel link
(`TenantContext.ai_context`). Everything country-specific here comes from
there, so a German, British or Swiss company gets its own languages, number
and date conventions, tax rates and buyer IDs. CZ / SK keep the original
prompt in voice_to_invoice.py; nothing here runs for them.

Mirrors `apps/backend/src/ai/ai-pack-prompt.ts` (the dashboard's "describe
the invoice" box), so both inputs read a German note the same way.
"""

from __future__ import annotations

import copy
from decimal import Decimal

from app.pipeline.schemas import AiCountryContext, ExtractedInvoiceDraft

# Language names for the prompt; an unknown code is passed through as is.
LANGUAGE_NAMES = {
    "cs": "Czech", "sk": "Slovak", "en": "English", "de": "German", "fr": "French",
    "it": "Italian", "es": "Spanish", "pt": "Portuguese", "nl": "Dutch", "pl": "Polish",
    "hu": "Hungarian", "ro": "Romanian", "uk": "Ukrainian", "sv": "Swedish", "da": "Danish",
    "fi": "Finnish", "nb": "Norwegian", "no": "Norwegian", "et": "Estonian", "lv": "Latvian",
    "lt": "Lithuanian", "sl": "Slovenian", "hr": "Croatian", "bg": "Bulgarian", "el": "Greek",
    "ga": "Irish", "mt": "Maltese", "lb": "Luxembourgish", "rm": "Romansh",
    "ja": "Japanese", "nn": "Norwegian", "is": "Icelandic", "ko": "Korean",
    "zh": "Chinese", "th": "Thai", "ar": "Arabic", "mi": "Maori",
}

# Languages Whisper takes as a hint (ISO 639-1). Also used by the dashboard's
# /internal/transcribe route.
WHISPER_LANGUAGES = frozenset({
    "cs", "sk", "en", "de", "fr", "it", "es", "pt", "nl", "pl", "hu", "ro", "uk",
    "sv", "da", "fi", "no", "nn", "et", "lv", "lt", "sl", "hr", "bg", "el", "mt",
    "ja", "ko", "zh", "th", "ar", "is", "mi",
})

RATE_KIND_NAMES = {
    "standard": "standard",
    "reduced": "reduced",
    "super_reduced": "super-reduced",
    "parking": "parking",
    "zero": "zero / exempt",
}

# Highest rate accepted when the rate depends on the state (US sales tax).
OPEN_RATE_MAX = Decimal(30)


def language_name(code: str) -> str:
    return LANGUAGE_NAMES.get(code.split("-")[0].lower(), code)


def _tax_label(ctx: AiCountryContext) -> str:
    if ctx.tax_name:
        return ctx.tax_name
    return {"gst": "GST", "sales_tax": "sales tax"}.get(ctx.tax_kind, "VAT")


def _country(ctx: AiCountryContext) -> str:
    return ctx.country_name or ctx.country


def _fmt_rate(rate: float) -> str:
    return f"{rate:g}"


def number_example(ctx: AiCountryContext) -> str:
    """1234.50 written with the pack's separators."""
    return f"1{ctx.group_separator}234{ctx.decimal_separator}50"


def date_example(ctx: AiCountryContext) -> str:
    """5 December 2026 in the pack's date order (numeric, like Intl prints it)."""
    parts = {"D": "5", "M": "12", "Y": "2026"}
    sep = ctx.date_separator or ("/" if ctx.date_order == "MDY" else ("-" if ctx.date_order == "YMD" else "."))
    return sep.join(parts[c] for c in ctx.date_order)


def voice_prompt(ctx: AiCountryContext | None) -> str | None:
    """Whisper `prompt` for a pack company: the tax name, ID formats and the
    home currency, so "USt-IdNr. DE123456789" or "GST" come out spelled right.

    A prompt only biases spelling; unlike a language hint it does not force a
    language, so an English note from a German company still transcribes as
    English. CZ / SK (no pack) send none, as before.
    """
    if ctx is None:
        return None
    words = [_tax_label(ctx)] if ctx.tax_kind != "none" else []
    words += [f"{t.label} {t.example}" if t.example else t.label for t in ctx.tax_id_kinds]
    words.append(ctx.home_currency)
    return ", ".join(words) + "."


def rate_rule(ctx: AiCountryContext) -> str:
    tax = _tax_label(ctx)
    if ctx.tax_kind == "none":
        return f"{_country(ctx)} has no VAT or GST: vat_rate is always null."
    if not ctx.vat_payer:
        return f"The issuing business is not registered for {tax}: vat_rate is always null."
    if ctx.open_rates:
        return (
            f"{tax} depends on the state or province of the sale: set vat_rate only "
            "when the speaker names a rate, else null. Never guess one."
        )
    rates = ", ".join(f"{_fmt_rate(r.rate)} % ({RATE_KIND_NAMES.get(r.kind, r.kind)})" for r in ctx.vat_rates)
    return (
        f"{tax} rates in {_country(ctx)}: {rates}. Use only these; when the speaker "
        "names another rate or none, vat_rate is null."
    )


def build_pack_extraction_prompt(ctx: AiCountryContext) -> str:
    languages = ", ".join(dict.fromkeys(language_name(code) for code in ctx.input_languages))
    ids = "; ".join(f"{t.label} (e.g. {t.example})" if t.example else t.label for t in ctx.tax_id_kinds)
    group = ctx.group_separator if ctx.group_separator.strip() else "a space"
    if ctx.eu_vat:
        reverse = (
            "- reverse_charge_mentioned is true only when the speaker says the "
            "customer accounts for the VAT (reverse charge, or the same in their "
            "language); a customer in another EU country alone is not enough.\n"
        )
    else:
        reverse = (
            "- reverse_charge_mentioned is true only when the speaker explicitly "
            "says the customer accounts for the tax (reverse charge).\n"
        )
    return (
        "You are an assistant that extracts structured invoice data from a "
        "transcribed voice message. The speaker runs a small business "
        f"registered in {_country(ctx)} and describes work performed or goods "
        "delivered for a specific client, meant to become an invoice draft. "
        f"They most likely speak {languages}, but may use any language; keep "
        "item descriptions in the language spoken.\n\n"
        "Rules:\n"
        "- Extract only what is stated or clearly implied in the transcript; "
        "leave a field null rather than guessing.\n"
        f"- Numbers follow {ctx.number_locale}: decimal separator "
        f'"{ctx.decimal_separator}", thousands separator "{group}" (e.g. '
        f"{number_example(ctx)}). Numbers may also be spoken in words. Return "
        "plain JSON numbers.\n"
        f"- Dates are said {'-'.join(ctx.date_order)} (e.g. {date_example(ctx)} "
        "is 5 December 2026).\n"
        f"- Customer IDs in {_country(ctx)}: {ids or 'none in particular'}. "
        "counterparty_ico is the customer's company registration number and "
        "counterparty_vat_id its VAT / tax number, each exactly as spoken "
        "(keep a country prefix such as DE or ATU); only fill them if a "
        "number is explicitly spoken that plausibly is one.\n"
        "- counterparty_country is the customer's ISO 3166-1 alpha-2 country "
        "code when stated or clear from a VAT prefix, else null.\n"
        "- due_date_hint must be the speaker's own words about the payment due "
        "date, never a computed/parsed date.\n"
        "- Each line item needs a description, quantity, and unit_price. If the "
        "speaker gives a single lump sum for one piece of work, use quantity=1 "
        f"and unit_price=that sum. unit_price excludes {_tax_label(ctx)} unless "
        "the speaker clearly says the amount includes it.\n"
        f"- {rate_rule(ctx)}\n"
        + reverse
        + f"- Default currency to {ctx.home_currency} unless another currency is "
        "clearly stated.\n"
        "- Respond ONLY with JSON matching the provided schema."
    )


def build_pack_extraction_schema(base: dict, ctx: AiCountryContext) -> dict:
    """The strict extraction schema plus the buyer's VAT ID, country and the
    reverse-charge flag, with the currency held to the company's list."""
    schema = copy.deepcopy(base)
    props = schema["properties"]
    props["counterparty_ico"]["description"] = (
        "The customer's company registration number if explicitly spoken, otherwise null."
    )
    props["counterparty_vat_id"] = {
        "type": ["string", "null"],
        "description": "The customer's VAT / tax number as spoken, with its country prefix if given, otherwise null.",
    }
    props["counterparty_country"] = {
        "type": ["string", "null"],
        "description": "The customer's ISO 3166-1 alpha-2 country code if stated or clear from the VAT prefix, otherwise null.",
    }
    props["reverse_charge_mentioned"] = {
        "type": "boolean",
        "description": "True only when the speaker says the customer accounts for the tax (reverse charge).",
    }
    if ctx.currencies:
        props["currency"] = {"type": "string", "enum": list(ctx.currencies), "description": "ISO 4217 currency code."}
    props["due_date_hint"]["description"] = (
        "Free-text due-date hint in the speaker's own words, NOT a parsed date, or null if not mentioned."
    )
    schema["required"] = [*schema["required"], "counterparty_vat_id", "counterparty_country", "reverse_charge_mentioned"]
    return schema


def is_allowed_rate(ctx: AiCountryContext, rate: Decimal | None) -> bool:
    """Same rule as the backend's isAllowedAiRate."""
    if rate is None:
        return True
    if not ctx.vat_payer or ctx.tax_kind == "none":
        return False
    if ctx.open_rates:
        return Decimal(0) <= rate <= OPEN_RATE_MAX
    return any(Decimal(str(r.rate)) == rate for r in ctx.vat_rates)


def apply_country_rules(draft: ExtractedInvoiceDraft, ctx: AiCountryContext) -> ExtractedInvoiceDraft:
    """Hold the model's output to the pack: a rate the company cannot use
    becomes None (the reviewer picks one), a currency outside the list becomes
    the home currency, and a business that charges no tax gets no reverse charge."""
    currency = (draft.currency or "").upper()
    if not ctx.currencies or currency not in ctx.currencies:
        currency = ctx.home_currency
    country = (draft.counterparty_country or "").strip().upper() or None
    if country is not None and (len(country) != 2 or not country.isalpha()):
        country = None
    reverse = bool(draft.reverse_charge_mentioned) and ctx.vat_payer and ctx.tax_kind != "none"
    items = [
        item if is_allowed_rate(ctx, item.vat_rate) else item.model_copy(update={"vat_rate": None})
        for item in draft.line_items
    ]
    return draft.model_copy(
        update={
            "currency": currency,
            "counterparty_country": country,
            "reverse_charge_mentioned": reverse,
            "line_items": items,
        }
    )
