from __future__ import annotations

import importlib

import pytest

from app.contracts import EntityRef

AI_MODULE_NAMES = (
    "embeddings",
    "vector_search",
    "matching",
    "tag_extraction",
    "match_explanations",
    "spark_assistant",
    "moderation",
    "feedback",
)


def test_ai_module_structure_is_importable() -> None:
    for module_name in AI_MODULE_NAMES:
        module = importlib.import_module(f"app.{module_name}")
        assert module is not None


def test_ai_modules_do_not_pretend_to_be_operational() -> None:
    tag_extraction = importlib.import_module("app.tag_extraction")
    spark_assistant = importlib.import_module("app.spark_assistant")
    moderation = importlib.import_module("app.moderation")
    feedback = importlib.import_module("app.feedback")

    calls = (
        lambda: tag_extraction.extract("hello"),
        lambda: spark_assistant.suggest({}, {}),
        lambda: moderation.check("hello", "message"),
        lambda: feedback.record_served(None),  # type: ignore[arg-type]
        lambda: feedback.record_events("p", []),
        lambda: feedback.record_connection_transition("c", "pending", "accepted", "p"),
    )
    for call in calls:
        with pytest.raises(NotImplementedError):
            call()
