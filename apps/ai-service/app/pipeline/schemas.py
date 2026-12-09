"""Pydantic models shared across the voice-to-invoice pipeline.

These model the structured-extraction output (blueprint §6 step 6) and the
draft payload sent to the backend (§6 step 8 / §9). Kept separate from
`voice_to_invoice.py` so webhooks and tests can import the schemas without
pulling in the orchestration logic.
"""

from __future__ import annotations

from decimal import Decimal
from enum import Enum

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel


class Channel(str, Enum):
    """Inbound messaging channel a voice note arrived on."""

    TELEGRAM = "telegram"
    WHATSAPP = "whatsapp"


class _CamelModel(BaseModel):
    # The backend answers in camelCase; tests and code use snake_case.
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class AiVatRate(_CamelModel):
    rate: float
    kind: str = "standard"


class AiTaxIdKind(_CamelModel):
    kind: str
    label: str
    example: str | None = None


class AiCountryContext(_CamelModel):
    """The country pack facts the backend sends with a verified channel link
    (`aiContext`, built by `apps/backend/src/ai/ai-country-context.ts`).

    `legacy` is true for CZ and SK, which keep their original prompt.
    Keep the fields in step with the TS `AiCountryContext`: a field the
    backend adds is ignored here until it is mirrored.
    """

    country: str
    country_name: str | None = None
    legacy: bool = False
    home_currency: str
    currencies: list[str] = Field(default_factory=list)
    document_language: str = "en"
    input_languages: list[str] = Field(default_factory=lambda: ["en"])
    number_locale: str = "en"
    decimal_separator: str = "."
    group_separator: str = ","
    date_order: str = "DMY"
    # "." de-DE, "/" en-IE and ja-JP; None from backends that predate it.
    date_separator: str | None = None
    vat_payer: bool = False
    tax_kind: str = "vat"
    tax_name: str = "VAT"
    vat_rates: list[AiVatRate] = Field(default_factory=list)
    open_rates: bool = False
    standard_vat_rate: float | None = None
    tax_id_kinds: list[AiTaxIdKind] = Field(default_factory=list)
    eu_vat: bool = False
    domestic_reverse_charge: bool = False
    buyer_lookup: str = "registry"


class ActivationResult(BaseModel):
    """Outcome of a `/start <code>` link attempt.

    `outcome` is "linked", "already_linked", "invalid", "conflict" or
    "error". The company facts come only with a successful link (and only
    from backends that send them); the bot uses them to pick its language.
    """

    outcome: str
    country: str | None = None
    document_language: str | None = None


class TenantContext(BaseModel):
    """The tenant a linked sender belongs to, as the backend reports it.

    `country` and `home_currency` only steer prompt defaults (draft currency,
    whose VAT conventions to assume); the human reviewer still decides. The
    defaults keep older backends that only send `tenantId` on CZ behaviour.
    `ai_context` is missing on such backends, and for CZ/SK it is legacy.
    """

    tenant_id: str
    country: str = "CZ"
    home_currency: str = "CZK"
    ai_context: AiCountryContext | None = None

    @property
    def pack(self) -> AiCountryContext | None:
        """The pack context when the tenant uses the generic prompt, else None."""
        if self.ai_context is None or self.ai_context.legacy:
            return None
        return self.ai_context


class LineItem(BaseModel):
    """A single invoice line item as extracted from the transcript.

    Mirrors the shape of `invoice_line_items` (blueprint §4) closely enough
    for the backend to map it 1:1, but this is the AI-service's own model —
    it does not import the backend's DB schema.
    """

    description: str = Field(..., min_length=1)
    quantity: Decimal = Field(default=Decimal(1))
    unit_price: Decimal
    vat_rate: Decimal | None = Field(
        default=None,
        description=(
            "VAT rate as a percentage (e.g. 21 for 21%). None if the speaker "
            "did not mention it / it could not be inferred; the reviewer "
            "fills it in during human review."
        ),
    )


class ExtractedInvoiceDraft(BaseModel):
    """Structured output of GPT-4o extraction (blueprint §6 step 6).

    This is intentionally permissive on optional fields (counterparty_ico,
    due_date_hint, notes) because voice transcripts are frequently incomplete
    — the pipeline must still produce a `needs_attention` draft rather than
    fail outright (§6 step 10).
    """

    counterparty_name_raw: str = Field(
        ..., description="Counterparty name as spoken/transcribed, unverified."
    )
    counterparty_ico: str | None = Field(
        default=None,
        description="The customer's company registration number if mentioned "
        "(IČO for CZ/SK, e.g. a CRO or Handelsregister number elsewhere); "
        "verified against ARES or the country's register in enrich_buyer(). "
        "Optional everywhere: a missing number is not an error.",
    )
    line_items: list[LineItem] = Field(default_factory=list)
    # CZK only for old CZ backends; a pack tenant's draft is set to its own
    # currency list in apply_country_rules().
    currency: str = Field(default="CZK", description="ISO 4217 currency code.")
    due_date_hint: str | None = Field(
        default=None,
        description="Free-text due-date hint in the speaker's own words and "
        "language – NOT a parsed date; the reviewer resolves this to an "
        "actual due_date in the dashboard.",
    )
    notes: str | None = Field(default=None)
    # Only the country-pack prompt fills these; CZ/SK drafts leave them out.
    counterparty_vat_id: str | None = Field(default=None)
    counterparty_country: str | None = Field(default=None)
    reverse_charge_mentioned: bool | None = Field(default=None)


class AresMatchStatus(str, Enum):
    """Outcome of enrich_with_ares() for a given draft."""

    MATCHED = "matched"
    NOT_FOUND = "not_found"
    AMBIGUOUS = "ambiguous"
    SKIPPED_NO_ICO = "skipped_no_ico"
    LOOKUP_FAILED = "lookup_failed"


class AresEnrichment(BaseModel):
    """Result of attempting to enrich a draft with ARES registry data.

    VAT-payer status is surfaced as "needs verification", never asserted
    outright, per the confirmed ARES/ADISREG gap (blueprint §1, §6 step 7).
    """

    status: AresMatchStatus
    matched_ico: str | None = None
    matched_legal_name: str | None = None
    # Set by the country-pack buyer lookup (VIES or a foreign register).
    matched_vat_id: str | None = None
    matched_country: str | None = None
    is_vat_payer: bool | None = Field(
        default=None,
        description="None means unknown/unverified — must be surfaced as "
        "'needs verification' in the UI, never treated as a confirmed False.",
    )
    confidence: float = Field(default=0.0, ge=0.0, le=1.0)


class DraftInvoicePayload(BaseModel):
    """Body posted to the backend's `POST /api/v1/invoices/drafts` endpoint.

    Matches the liability-relevant shape from blueprint §6 step 8 / §9:
    status is always `pending_review`, the raw transcript and extracted JSON
    are stored verbatim for audit purposes, and no invoice number is
    allocated here (that only happens at human-triggered issuance).
    """

    tenant_id: str
    source: Channel
    status: str = Field(default="pending_review", frozen=True)
    raw_transcript: str
    extracted_data: ExtractedInvoiceDraft
    ares_enrichment: AresEnrichment | None = None
    ai_confidence_score: float = Field(default=0.0, ge=0.0, le=1.0)
    needs_attention: bool = Field(
        default=False,
        description="True if ARES lookup failed or extraction confidence was "
        "low (blueprint §6 step 10) — still produces a draft, never a silent "
        "failure.",
    )
