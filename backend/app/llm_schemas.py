"""Strict parsing, grounding, and sanitization of Gemma assessments."""

from __future__ import annotations

import json
from dataclasses import dataclass
from typing import Any

from .embeddings import canonical_terms

REQUIRED_KEYS = frozenset(
    {
        "compatibility_level",
        "alignment_summary",
        "shared_skills",
        "complementary_skills",
        "intent_alignment",
        "community_alignment",
        "potential_collaboration",
        "risks",
        "missing_information",
        "evidence",
    }
)
LEVELS = frozenset({"high", "medium", "low"})
MAX_OUTPUT_CHARS = 20000


class LLMValidationError(ValueError):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


@dataclass(frozen=True)
class Grounding:
    shared_skills: frozenset[str]
    complementary_skills: frozenset[str]


def _text(value: Any, *, field: str, maximum: int, required: bool = True) -> str:
    if not isinstance(value, str):
        raise LLMValidationError("invalid_type", f"{field} must be a string.")
    cleaned = " ".join(value.split())
    if required and not cleaned:
        raise LLMValidationError("empty_text", f"{field} must not be empty.")
    if len(cleaned) > maximum:
        raise LLMValidationError("field_too_long", f"{field} is too long.")
    return cleaned


def _text_list(value: Any, *, field: str, maximum_items: int, maximum_length: int, minimum_items: int = 0) -> list[str]:
    if not isinstance(value, list):
        raise LLMValidationError("invalid_type", f"{field} must be an array of strings.")
    if len(value) > maximum_items:
        raise LLMValidationError("too_many_items", f"{field} has too many items.")
    if len(value) < minimum_items:
        raise LLMValidationError("too_few_items", f"{field} needs at least one item.")
    return [
        _text(item, field=field, maximum=maximum_length, required=True) for item in value
    ]


def _grounded_skills(value: Any, field: str, allowed: frozenset[str]) -> list[str]:
    raw = _text_list(value, field=field, maximum_items=10, maximum_length=80)
    grounded: list[str] = []
    seen: set[str] = set()
    for term in raw:
        canonical = canonical_terms([term])
        if not canonical or canonical[0] not in allowed:
            raise LLMValidationError(
                "ungrounded_skill",
                f"{field} contains a skill not supported by the declared data.",
            )
        if canonical[0] not in seen:
            seen.add(canonical[0])
            grounded.append(canonical[0])
    return grounded


def parse_assessment(text: Any, grounding: Grounding) -> dict[str, Any]:
    if not isinstance(text, str):
        raise LLMValidationError("invalid_type", "Model output must be text.")
    if len(text) > MAX_OUTPUT_CHARS:
        raise LLMValidationError("output_too_long", "Model output is too long.")
    try:
        data = json.loads(text)
    except (json.JSONDecodeError, TypeError) as exc:
        raise LLMValidationError("invalid_json", "Model output is not valid JSON.") from exc
    if not isinstance(data, dict):
        raise LLMValidationError("invalid_json", "Model output must be a JSON object.")
    keys = set(data)
    if keys != REQUIRED_KEYS:
        missing = REQUIRED_KEYS - keys
        extra = keys - REQUIRED_KEYS
        code = "missing_field" if missing else "schema_mismatch"
        if extra and missing:
            code = "schema_mismatch"
        raise LLMValidationError(code, "Model output does not match the required schema.")

    level = data["compatibility_level"]
    if level not in LEVELS:
        raise LLMValidationError("invalid_enum", "compatibility_level is not allowed.")

    return {
        "compatibility_level": level,
        "alignment_summary": _text(
            data["alignment_summary"], field="alignment_summary", maximum=600
        ),
        "shared_skills": _grounded_skills(
            data["shared_skills"], "shared_skills", grounding.shared_skills
        ),
        "complementary_skills": _grounded_skills(
            data["complementary_skills"],
            "complementary_skills",
            grounding.complementary_skills,
        ),
        "intent_alignment": _text(
            data["intent_alignment"], field="intent_alignment", maximum=400
        ),
        "community_alignment": _text(
            data["community_alignment"], field="community_alignment", maximum=400
        ),
        "potential_collaboration": _text(
            data["potential_collaboration"], field="potential_collaboration", maximum=400
        ),
        "risks": _text_list(
            data["risks"], field="risks", maximum_items=8, maximum_length=300
        ),
        "missing_information": _text_list(
            data["missing_information"],
            field="missing_information",
            maximum_items=8,
            maximum_length=300,
        ),
        "evidence": _text_list(
            data["evidence"],
            field="evidence",
            maximum_items=8,
            maximum_length=300,
            minimum_items=1,
        ),
    }


__all__ = ["Grounding", "LLMValidationError", "LEVELS", "parse_assessment"]
