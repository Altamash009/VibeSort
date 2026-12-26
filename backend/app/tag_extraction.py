"""Deterministic dictionary/alias skill and topic suggestions.

STATUS: interface only. Extraction is not operational in the Day 1 foundation.
Explicit offered/needed fields are authoritative; for example, "I want to learn
React" is not evidence that React is offered expertise.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Literal

TagKind = Literal["skill", "topic", "intent"]


@dataclass(frozen=True)
class EvidenceSpan:
    field: str
    start: int
    end: int
    text: str


@dataclass(frozen=True)
class TagSuggestion:
    tag: str
    kind: TagKind
    confidence: float
    evidence: tuple[EvidenceSpan, ...] = ()


@dataclass(frozen=True)
class TagExtractionResult:
    offered_skills: tuple[TagSuggestion, ...] = ()
    seeking_skills: tuple[TagSuggestion, ...] = ()
    topics: tuple[TagSuggestion, ...] = ()
    warnings: tuple[str, ...] = ()


def extract(
    text: str, supplied_fields: Mapping[str, Sequence[str]] | None = None
) -> TagExtractionResult:
    """Suggest canonical tags and evidence spans from user-supplied text.

    Expected later behavior: use a controlled vocabulary, inspectable aliases,
    and field-aware rules; never invent proficiency from unconfirmed mentions.
    """

    raise NotImplementedError("Deterministic tag extraction is not implemented yet.")


__all__ = [
    "EvidenceSpan",
    "TagExtractionResult",
    "TagKind",
    "TagSuggestion",
    "extract",
]
