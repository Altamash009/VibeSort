"""Typed contracts shared by the AI and service modules.

These types describe the agreed boundaries in ARCHITECTURE.md. They are defined
now so later matching work has one vocabulary; the matching modules themselves
are intentionally not operational in the Day 1 foundation.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Literal, Mapping

EntityKind = Literal["profile", "spark"]
MatchingMode = Literal["user_to_sparks", "spark_to_people", "spark_to_spark"]
RankingMode = Literal["hybrid", "structured", "cold_start"]
RetrievalSource = Literal["semantic", "skills", "both"]


@dataclass(frozen=True)
class EntityRef:
    """Stable reference to a profile or Spark."""

    kind: EntityKind
    id: str


@dataclass(frozen=True)
class BuiltInput:
    """Canonical embedding input and its SHA-256 content hash."""

    text: str
    text_hash: str
    recipe_version: str


@dataclass(frozen=True)
class VectorHit:
    """One exact cosine-retrieval result."""

    entity: EntityRef
    similarity: float
    embedding_version_id: str


@dataclass(frozen=True)
class ComponentScore:
    """A bounded 0-100 ranking component with availability and evidence."""

    value: float
    available: bool
    evidence: tuple[str, ...] = ()
    note: str | None = None


@dataclass(frozen=True)
class Recommendation:
    """A candidate with compatibility components, factual reasons, and provenance."""

    target: EntityRef
    compatibility_score: float | None
    components: Mapping[str, ComponentScore]
    reasons: tuple[str, ...]
    retrieval_sources: tuple[RetrievalSource, ...]
    base_compatibility_score: float | None = None
    llm_adjustment: float = 0.0
    llm_assessment: Mapping[str, Any] | None = None
    llm_status: str = "disabled"


@dataclass(frozen=True)
class RecommendationPage:
    """A complete recommendation response and its version context."""

    request_id: str
    matching_mode: MatchingMode
    ranking_mode: RankingMode
    embedding_version_id: str | None
    ranking_version: str
    items: tuple[Recommendation, ...]
    warnings: tuple[str, ...] = ()
    metadata: Mapping[str, Any] | None = None
