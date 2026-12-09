"""Unit tests for the bot reply language (app/pipeline/replies.py)."""

from __future__ import annotations

from app.pipeline.replies import REPLIES, REPLY_KEYS, reply, reply_language


def test_every_language_has_every_reply():
    for language, texts in REPLIES.items():
        assert set(texts) == set(REPLY_KEYS), language
        assert all(text.strip() for text in texts.values()), language
        assert not any("—" in text for text in texts.values()), language


def test_company_document_language_wins():
    assert reply_language("sk", "SK") == "sk"
    assert reply_language("de", "DE", "en") == "de"
    assert reply_language("en", "CZ", "cs") == "en"
    assert reply_language("fr-FR", "BE") == "fr"


def test_company_without_a_reply_set_falls_back_by_country():
    assert reply_language("hu", "CZ") == "cs"
    assert reply_language(None, "SK") == "sk"
    assert reply_language("es", "ES", "de") == "en"
    assert reply_language(None, "AT") == "en"


def test_without_a_company_the_sender_language_is_used():
    assert reply_language(sender_language="en-GB") == "en"
    assert reply_language(sender_language="sv") == "sv"
    assert reply_language(sender_language="ja") == "ja"
    # A known language without a reply set gets English, not Czech.
    assert reply_language(sender_language="es") == "en"
    assert reply_language() == "cs"


def test_reply_text_follows_the_language():
    assert reply("linked", "sk") == REPLIES["sk"]["linked"]
    assert reply("linked", "sk") != reply("linked", "cs")
    assert reply("unlinked", "xx") == REPLIES["en"]["unlinked"]
