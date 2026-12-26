"""Drafting assistance for Spark composers.

STATUS: interface only. Assistance is not operational in the Day 1 foundation.
The deterministic template baseline comes first; an optional, explicitly free
LLM adapter may be added later, disabled by default, with no automatic paid
provider fallback. Assistant output is a draft for user review and never
publishes automatically or invents confirmed skills.
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any, Literal

AssistantSource = Literal["deterministic", "free_llm"]


@dataclass(frozen=True)
class AssistantSuggestion:
    field: str
    message: str


@dataclass(frozen=True)
class AssistantResult:
    suggestions: tuple[AssistantSuggestion, ...] = ()
    missing_fields: tuple[str, ...] = ()
    source: AssistantSource = "deterministic"
    draft: Mapping[str, Any] | None = None


def suggest(
    draft: Mapping[str, Any],
    profile: Mapping[str, Any],
    use_llm: bool = False,
) -> AssistantResult:
    """Suggest structure and flag missing fields without publishing anything."""

    raise NotImplementedError("Spark drafting assistance is not implemented yet.")


__all__ = ["AssistantResult", "AssistantSource", "AssistantSuggestion", "suggest"]
