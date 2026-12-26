"""Deterministic hybrid compatibility matching for both mandatory directions."""

from __future__ import annotations

import hashlib
import json
import math
import time
import uuid
from collections import deque
from collections.abc import Collection, Mapping
from dataclasses import dataclass
from typing import Any

from flask import current_app

from . import embeddings, repository, vector_search
from .config import Settings
from .constants import COMMUNITIES, INTENTS
from .contracts import (
    ComponentScore,
    EntityRef,
    Recommendation,
    RecommendationPage,
)
from .db import Database, EmbeddingVersion, Profile, Session, Spark
from .embeddings import EmptyEmbeddingInputError, canonical_terms
from .llm_matching import LLMPairContext, enhance_page
from .llm_schemas import Grounding
from .match_explanations import explain

RANKING_VERSION = "hybrid-v1"
STRUCTURED_RANKING_VERSION = "structured-v1"
COLD_START_RANKING_VERSION = "cold-start-v1"
RANKING_WEIGHTS: Mapping[str, float] = {
    "S": 0.40,
    "C": 0.25,
    "I": 0.20,
    "D": 0.10,
    "F": 0.05,
}
STRUCTURED_FALLBACK_WEIGHTS: Mapping[str, float] = {
    "C": 0.25,
    "I": 0.20,
    "D": 0.10,
    "F": 0.05,
}
SEMANTIC_POOL_SIZES = (50, 100, 200)
SKILL_POOL_SIZE = 25
SPARK_FRESHNESS_HALF_LIFE_DAYS = 14.0
PROFILE_FRESHNESS_HALF_LIFE_DAYS = 30.0
PRIMARY_SKILL_WEIGHT = 0.80
SECONDARY_SKILL_WEIGHT = 0.20
DEFAULT_LIMIT = 10
MAX_LIMIT = 20

_SAME_PURPOSE_INTENTS = frozenset(
    {"team_up", "cofound", "learn_together", "game_together", "create_together"}
)
_KNOWN_INTENTS = frozenset(INTENTS)
_INTENT_LABELS = {
    "team_up": "team up",
    "cofound": "cofound",
    "learn_together": "learn together",
    "seek_mentor": "seek a mentor",
    "offer_mentorship": "offer mentorship",
    "game_together": "game together",
    "create_together": "create together",
}


class MatchingError(Exception):
    def __init__(self, code: str, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


def _validate_weights(weights: Mapping[str, float], expected_sum: float) -> None:
    if any(value < 0 for value in weights.values()):
        raise ValueError("Ranking weights must be nonnegative.")
    if abs(sum(weights.values()) - expected_sum) > 1e-9:
        raise ValueError("Ranking weights must sum to the declared total.")


_validate_weights(RANKING_WEIGHTS, 1.0)
_validate_weights(
    STRUCTURED_FALLBACK_WEIGHTS,
    sum(STRUCTURED_FALLBACK_WEIGHTS.values()),
)


def _now_ms() -> int:
    return time.time_ns() // 1_000_000


def _decode_list(raw: Any) -> list[str]:
    if isinstance(raw, str):
        try:
            raw = json.loads(raw)
        except (TypeError, json.JSONDecodeError):
            return []
    if not isinstance(raw, list):
        return []
    return [item for item in raw if isinstance(item, str)]


def _profile_data(profile: Profile) -> dict[str, Any]:
    return {
        "id": profile.id,
        "display_name": profile.display_name,
        "bio": profile.bio,
        "offered_skills": _decode_list(profile.offered_skills),
        "seeking_skills": _decode_list(profile.seeking_skills),
        "interests": _decode_list(profile.interests),
        "goals": profile.goals,
        "intents": _decode_list(profile.intents),
        "communities": _decode_list(profile.communities),
        "last_active_at": profile.last_active_at,
    }


def _spark_data(spark: Spark) -> dict[str, Any]:
    return {
        "id": spark.id,
        "owner_id": spark.owner_id,
        "title": spark.title,
        "description": spark.description,
        "needed_skills": _decode_list(spark.needed_skills),
        "offered_skills": _decode_list(spark.offered_skills),
        "topics": _decode_list(spark.topics),
        "intent": spark.intent,
        "community": spark.community,
        "status": spark.status,
        "published_at": spark.published_at,
    }


def _canonical_set(values: Any) -> set[str]:
    return set(canonical_terms(values))


def _human_label(value: str) -> str:
    return _INTENT_LABELS.get(value, value.replace("_", " "))


def _format_terms(values: Collection[str]) -> str:
    return ", ".join(sorted(values))


def _age_text(age_days: float) -> str:
    if age_days < 1.0 / 24.0:
        return "less than an hour"
    if age_days < 1.0:
        return f"{age_days * 24.0:.1f} hours"
    return f"{age_days:.1f} days"


def _covers(needs: set[str], offers: set[str]) -> tuple[float, tuple[str, ...]]:
    if not needs:
        return 0.0, ()
    matched = tuple(sorted(needs & offers))
    return 100.0 * len(matched) / len(needs), matched


def _complementary(
    profile: Mapping[str, Any], spark: Mapping[str, Any]
) -> tuple[ComponentScore, dict[str, tuple[str, ...]]]:
    spark_needed = _canonical_set(spark.get("needed_skills"))
    profile_offered = _canonical_set(profile.get("offered_skills"))
    profile_seeking = _canonical_set(profile.get("seeking_skills"))
    spark_offered = _canonical_set(spark.get("offered_skills"))

    primary_value, primary_matched = _covers(spark_needed, profile_offered)
    secondary_value, secondary_matched = _covers(profile_seeking, spark_offered)
    coverage = {"primary": primary_matched, "secondary": secondary_matched}

    if not spark_needed and not profile_seeking:
        return (
            ComponentScore(
                value=50.0,
                available=False,
                evidence=(),
                note="Neither side declared needed or sought skills.",
            ),
            coverage,
        )

    weighted = 0.0
    weights = 0.0
    evidence: list[str] = []
    if spark_needed:
        weights += PRIMARY_SKILL_WEIGHT
        weighted += PRIMARY_SKILL_WEIGHT * primary_value
        if primary_matched:
            evidence.append(
                "Spark needs "
                + _format_terms(primary_matched)
                + " — covered by the profile's offered skills."
            )
    if profile_seeking:
        weights += SECONDARY_SKILL_WEIGHT
        weighted += SECONDARY_SKILL_WEIGHT * secondary_value
        if secondary_matched:
            evidence.append(
                "Profile seeks "
                + _format_terms(secondary_matched)
                + " — covered by the Spark's offered skills."
            )
    return (
        ComponentScore(
            value=round(weighted / weights, 2),
            available=True,
            evidence=tuple(evidence),
        ),
        coverage,
    )


_INTENT_LOOKUP: dict[tuple[str, str], int] = {}


def _build_intent_lookup() -> None:
    for left in sorted(_KNOWN_INTENTS):
        for right in sorted(_KNOWN_INTENTS):
            if left == right and left in _SAME_PURPOSE_INTENTS:
                score = 100
            elif {left, right} == {"seek_mentor", "offer_mentorship"}:
                score = 100
            elif {left, right} == {"team_up", "cofound"}:
                score = 75
            elif {left, right} == {"team_up", "create_together"}:
                score = 75
            elif {left, right} == {"team_up", "learn_together"}:
                score = 50
            elif left == right == "seek_mentor" or left == right == "offer_mentorship":
                score = 0
            else:
                score = 25
            _INTENT_LOOKUP[(left, right)] = score


_build_intent_lookup()


def _intent_component(
    profile: Mapping[str, Any], spark: Mapping[str, Any]
) -> ComponentScore:
    profile_intents = [
        item
        for item in canonical_terms(profile.get("intents"))
        if item in _KNOWN_INTENTS
    ]
    spark_intent = (canonical_terms([spark.get("intent")]) or ("",))[0]
    if not profile_intents or spark_intent not in _KNOWN_INTENTS:
        return ComponentScore(
            value=50.0,
            available=False,
            evidence=(),
            note="Collaboration intent is missing on at least one side.",
        )
    best_pair = max(
        ((a, b, _INTENT_LOOKUP[(a, b)]) for a in profile_intents for b in [spark_intent]),
        key=lambda row: (row[2], row[0], row[1]),
    )
    left, right, score = best_pair
    evidence: tuple[str, ...] = ()
    if score >= 50:
        if left == right and left in _SAME_PURPOSE_INTENTS:
            evidence = (f"Both declared the intention to {_human_label(left)}.",)
        elif {left, right} == {"seek_mentor", "offer_mentorship"}:
            evidence = ("One side seeks a mentor while the other offers mentorship.",)
        elif {left, right} == {"team_up", "cofound"}:
            evidence = ("Teaming up and cofounding are compatible collaboration intents.",)
        elif {left, right} == {"team_up", "create_together"}:
            evidence = ("Teaming up and creating together are compatible intents.",)
        elif {left, right} == {"team_up", "learn_together"}:
            evidence = ("Teaming up and learning together are compatible intents.",)
    return ComponentScore(value=float(score), available=True, evidence=evidence)


def _domain_component(
    profile: Mapping[str, Any], spark: Mapping[str, Any]
) -> ComponentScore:
    profile_communities = _canonical_set(profile.get("communities"))
    spark_community_terms = _canonical_set([spark.get("community")])
    community_available = bool(profile_communities and spark_community_terms)
    if community_available:
        shared_communities = sorted(profile_communities & spark_community_terms)
        community_value = 100.0 if shared_communities else 0.0
    else:
        shared_communities = []
        community_value = 50.0

    profile_topics = _canonical_set(profile.get("interests"))
    spark_topics = _canonical_set(spark.get("topics"))
    topics_available = bool(profile_topics and spark_topics)
    if topics_available:
        union = profile_topics | spark_topics
        shared_topics = sorted(profile_topics & spark_topics)
        topic_value = 100.0 * len(shared_topics) / len(union) if union else 0.0
    else:
        shared_topics = []
        topic_value = 50.0

    evidence: list[str] = []
    if shared_communities:
        evidence.append(
            "Shared community signal: " + _format_terms(shared_communities) + "."
        )
    if topics_available and shared_topics:
        evidence.append("Shared interests/topics: " + _format_terms(shared_topics) + ".")
    notes: list[str] = []
    if not community_available:
        notes.append("Community data is missing on at least one side (neutral 50).")
    if not topics_available:
        notes.append("Interest/topic data is missing on at least one side (neutral 50).")
    return ComponentScore(
        value=round(0.5 * community_value + 0.5 * topic_value, 2),
        available=community_available or topics_available,
        evidence=tuple(evidence),
        note=" ".join(notes) if notes else None,
    )


def _freshness_component(
    value_ms: Any,
    *,
    candidate_kind: str,
    now_ms: int,
) -> ComponentScore:
    if isinstance(value_ms, bool) or not isinstance(value_ms, (int, float)):
        label = "publication time" if candidate_kind == "spark" else "last activity time"
        return ComponentScore(
            value=50.0,
            available=False,
            evidence=(),
            note=f"The candidate profile/Spark has no {label}.",
        )
    half_life = (
        SPARK_FRESHNESS_HALF_LIFE_DAYS
        if candidate_kind == "spark"
        else PROFILE_FRESHNESS_HALF_LIFE_DAYS
    )
    age_days = max(0.0, (now_ms - float(value_ms)) / 86_400_000.0)
    value = 100.0 * (2.0 ** (-age_days / half_life))
    if candidate_kind == "spark":
        evidence = (f"Spark was published {_age_text(age_days)} ago.",)
    else:
        evidence = (f"Profile was last active {_age_text(age_days)} ago.",)
    return ComponentScore(
        value=round(value, 2),
        available=True,
        evidence=evidence,
    )


def _semantic_component(similarity: float | None) -> ComponentScore:
    if similarity is None:
        return ComponentScore(
            value=0.0,
            available=False,
            evidence=(),
            note="No valid stored semantic vector was retrieved for this candidate.",
        )
    try:
        numeric = float(similarity)
    except (TypeError, ValueError):
        numeric = float("nan")
    if not math.isfinite(numeric):
        return ComponentScore(
            value=0.0,
            available=False,
            evidence=(),
            note="The retrieved semantic similarity was invalid.",
        )
    value = 100.0 * max(0.0, min(1.0, numeric))
    evidence: tuple[str, ...] = (
        (
            "Semantic similarity between the stored profile and Spark representations "
            f"contributes {value:.1f}/100.",
        )
        if value > 0
        else ()
    )
    return ComponentScore(value=round(value, 2), available=True, evidence=evidence)


def compatibility_components(
    profile: Mapping[str, Any],
    spark: Mapping[str, Any],
    *,
    semantic_similarity: float | None = None,
    now_ms: int | None = None,
) -> tuple[dict[str, ComponentScore], dict[str, tuple[str, ...]]]:
    """Compute all bounded components for a profile/Spark pair."""

    timestamp = _now_ms() if now_ms is None else int(now_ms)
    complementary, coverage = _complementary(profile, spark)
    components = {
        "S": _semantic_component(semantic_similarity),
        "C": complementary,
        "I": _intent_component(profile, spark),
        "D": _domain_component(profile, spark),
        "F": _freshness_component(
            spark.get("published_at"),
            candidate_kind="spark",
            now_ms=timestamp,
        ),
    }
    return components, coverage


def _weighted_score(
    components: Mapping[str, ComponentScore], weights: Mapping[str, float]
) -> float:
    total_weight = sum(weights.values())
    raw = sum(weights[key] * components[key].value for key in weights) / total_weight
    return round(max(0.0, min(100.0, raw)), 1)


def compatibility_score(components: Mapping[str, ComponentScore]) -> float:
    return _weighted_score(components, RANKING_WEIGHTS)


def structured_score(components: Mapping[str, ComponentScore]) -> float:
    return _weighted_score(components, STRUCTURED_FALLBACK_WEIGHTS)


def _profile_public(data: Mapping[str, Any]) -> dict[str, Any]:
    return {
        "id": data.get("id"),
        "display_name": data.get("display_name"),
        "bio": data.get("bio"),
        "offered_skills": list(data.get("offered_skills") or []),
        "seeking_skills": list(data.get("seeking_skills") or []),
        "interests": list(data.get("interests") or []),
        "goals": data.get("goals"),
        "intents": list(data.get("intents") or []),
        "communities": list(data.get("communities") or []),
    }


def _spark_public(data: Mapping[str, Any]) -> dict[str, Any]:
    return {
        "id": data.get("id"),
        "title": data.get("title"),
        "description": data.get("description"),
        "needed_skills": list(data.get("needed_skills") or []),
        "offered_skills": list(data.get("offered_skills") or []),
        "topics": list(data.get("topics") or []),
        "intent": data.get("intent"),
        "community": data.get("community"),
    }


def _text_hash(data: Mapping[str, Any]) -> str:
    try:
        return embeddings.build_input(data).text_hash
    except (EmptyEmbeddingInputError, ValueError):
        encoded = json.dumps(
            data, ensure_ascii=False, sort_keys=True, separators=(",", ":"), default=str
        ).encode("utf-8")
        return hashlib.sha256(encoded).hexdigest()


def _context_payload(
    *,
    direction: str,
    ranking_mode: str,
    query_kind: str,
    query_public: Mapping[str, Any],
    candidate_kind: str,
    candidate_public: Mapping[str, Any],
    score: float,
    components: Mapping[str, ComponentScore],
    coverage: Mapping[str, tuple[str, ...]],
) -> dict[str, Any]:
    return {
        "direction": direction,
        "ranking_mode": ranking_mode,
        "score_meaning": "Compatibility score out of 100, never a probability.",
        "compatibility_score": score,
        "query": {"kind": query_kind, query_kind: dict(query_public)},
        "candidate": {"kind": candidate_kind, candidate_kind: dict(candidate_public)},
        "components": {
            key: {
                "value": component.value,
                "available": component.available,
                "evidence": list(component.evidence),
                "note": component.note,
            }
            for key, component in components.items()
        },
        "matched_skill_coverage": {
            "spark_needed_skills_covered_by_profile_offers": list(coverage["primary"]),
            "profile_seeking_skills_covered_by_spark_offers": list(coverage["secondary"]),
        },
    }


def _grounding(
    profile: Mapping[str, Any],
    spark: Mapping[str, Any],
    coverage: Mapping[str, tuple[str, ...]],
) -> Grounding:
    profile_all = _canonical_set(profile.get("offered_skills")) | _canonical_set(
        profile.get("seeking_skills")
    )
    spark_all = _canonical_set(spark.get("offered_skills")) | _canonical_set(
        spark.get("needed_skills")
    )
    complementary = (
        set(coverage.get("primary", ())) | set(coverage.get("secondary", ()))
    )
    return Grounding(
        shared_skills=frozenset(profile_all & spark_all),
        complementary_skills=frozenset(complementary),
    )


@dataclass(frozen=True)
class _CandidatePair:
    target: EntityRef
    profile: dict[str, Any]
    spark: dict[str, Any]


@dataclass(frozen=True)
class _ScoredCandidate:
    recommendation: Recommendation
    coverage: Mapping[str, tuple[str, ...]]


def _recommendation_sort_key(item: _ScoredCandidate) -> tuple[Any, ...]:
    rec = item.recommendation
    semantic = rec.components.get("S")
    semantic_tie = semantic.value if semantic is not None and semantic.available else -1.0
    score = rec.compatibility_score if rec.compatibility_score is not None else -1.0
    return (-score, -semantic_tie, rec.target.kind, rec.target.id)


def _score_pairs(
    *,
    pairs: list[_CandidatePair],
    query_ref: EntityRef,
    matching_mode: str,
    ranking_mode: str,
    query_mapping: Mapping[str, Any],
    similarity_by_target: Mapping[str, float] | None,
    semantic_ids: set[str],
    skill_ids: set[str],
    include_semantic_component: bool,
    now_ms: int,
) -> tuple[list[_ScoredCandidate], dict[str, LLMPairContext]]:
    scored: list[_ScoredCandidate] = []
    direction = matching_mode
    query_public = (
        _profile_public(query_mapping)
        if query_ref.kind == "profile"
        else _spark_public(query_mapping)
    )
    for pair in pairs:
        similarity = (
            similarity_by_target.get(pair.target.id)
            if similarity_by_target is not None
            else None
        )
        components, coverage = compatibility_components(
            pair.profile,
            pair.spark,
            semantic_similarity=similarity,
            now_ms=now_ms,
        )
        if not include_semantic_component:
            components["S"] = _semantic_component(None)
        if ranking_mode == "hybrid":
            score = compatibility_score(components)
            weights: Mapping[str, float] = RANKING_WEIGHTS
        else:
            score = structured_score(components)
            weights = STRUCTURED_FALLBACK_WEIGHTS
        reasons = explain(query_ref, pair.target, components)
        semantic_source = pair.target.id in semantic_ids if semantic_ids else False
        skill_source = pair.target.id in skill_ids if skill_ids else False
        if ranking_mode == "structured":
            sources: tuple[Any, ...] = ("skills",)
        elif semantic_source and skill_source:
            sources = ("both",)
        elif semantic_source:
            sources = ("semantic",)
        else:
            sources = ("skills",)
        rec = Recommendation(
            target=pair.target,
            compatibility_score=score,
            components=components,
            reasons=tuple(reasons),
            retrieval_sources=sources,
        )
        scored.append(_ScoredCandidate(recommendation=rec, coverage=coverage))

    pair_by_target = {pair.target.id: pair for pair in pairs}
    query_text_hash = _text_hash(query_mapping)
    contexts: dict[str, LLMPairContext] = {}
    for item in scored:
        target = item.recommendation.target
        pair = pair_by_target[target.id]
        if target.kind == "spark":
            candidate_kind = "spark"
            candidate_public = _spark_public(pair.spark)
            candidate_hash = _text_hash(pair.spark)
        else:
            candidate_kind = "profile"
            candidate_public = _profile_public(pair.profile)
            candidate_hash = _text_hash(pair.profile)
        contexts[target.id] = LLMPairContext(
            direction=direction,
            query_text_hash=query_text_hash,
            candidate_text_hash=candidate_hash,
            payload=_context_payload(
                direction=direction,
                ranking_mode=ranking_mode,
                query_kind=query_ref.kind,
                query_public=query_public,
                candidate_kind=candidate_kind,
                candidate_public=candidate_public,
                score=item.recommendation.compatibility_score or 0.0,
                components=item.recommendation.components,
                coverage=item.coverage,
            ),
            grounding=_grounding(pair.profile, pair.spark, item.coverage),
        )
    return scored, contexts


def _skill_strength(profile: Mapping[str, Any], spark: Mapping[str, Any]) -> float:
    component, _coverage = _complementary(profile, spark)
    return component.value if component.available else 0.0


def _ordered_skill_ids(pairs: list[_CandidatePair]) -> list[str]:
    positive = [
        (pair.target.id, _skill_strength(pair.profile, pair.spark))
        for pair in pairs
    ]
    positive = [item for item in positive if item[1] > 0]
    positive.sort(key=lambda item: (-item[1], item[0]))
    return [entity_id for entity_id, _strength in positive[:SKILL_POOL_SIZE]]


def _apply_llm(
    page: RecommendationPage,
    *,
    contexts: Mapping[str, LLMPairContext],
    settings: Settings,
) -> RecommendationPage:
    return enhance_page(page, contexts=contexts, settings=settings)


def _ranking_metadata(
    components_iterable: Collection[Recommendation],
    *,
    eligible_count: int,
    candidate_count: int,
    semantic_pool_size: int,
    skill_pool_count: int,
    weights: Mapping[str, float],
) -> dict[str, Any]:
    availability = {
        key: sum(
            1
            for item in components_iterable
            if key in item.components and item.components[key].available
        )
        for key in ("S", "C", "I", "D", "F")
    }
    return {
        "weights": dict(weights),
        "eligible_count": eligible_count,
        "candidate_count": candidate_count,
        "returned_count": len(components_iterable),
        "semantic_pool_size": semantic_pool_size,
        "skill_pool_count": skill_pool_count,
        "component_availability": availability,
    }


def _run_ranking(
    *,
    database: Database,
    settings: Settings,
    matching_mode: str,
    query_ref: EntityRef,
    query_mapping: Mapping[str, Any],
    pairs: list[_CandidatePair],
    embedding_version: EmbeddingVersion | None,
    limit: int,
    now_ms: int,
    unavailable_warning: str,
    semantic_pool_sizes: tuple[int, ...] = SEMANTIC_POOL_SIZES,
) -> RecommendationPage:
    target_kind = "spark" if matching_mode == "user_to_sparks" else "profile"

    def structured_page(reason_warning: str) -> RecommendationPage:
        pairs_sorted = sorted(
            pairs,
            key=lambda pair: (
                -structured_score(
                    compatibility_components(
                        pair.profile, pair.spark, now_ms=now_ms
                    )[0]
                ),
                pair.target.kind,
                pair.target.id,
            ),
        )[:limit]
        scored, contexts = _score_pairs(
            pairs=pairs_sorted,
            query_ref=query_ref,
            matching_mode=matching_mode,
            ranking_mode="structured",
            query_mapping=query_mapping,
            similarity_by_target=None,
            semantic_ids=set(),
            skill_ids={pair.target.id for pair in pairs_sorted},
            include_semantic_component=False,
            now_ms=now_ms,
        )
        scored.sort(key=_recommendation_sort_key)
        items = tuple(item.recommendation for item in scored)
        metadata = _ranking_metadata(
            items,
            eligible_count=len(pairs),
            candidate_count=len(pairs),
            semantic_pool_size=0,
            skill_pool_count=0,
            weights=STRUCTURED_FALLBACK_WEIGHTS,
        )
        metadata["structured_candidate_count"] = len(pairs)
        warnings = [reason_warning]
        if not pairs:
            warnings.append("No eligible candidates are available for these filters.")
        page = RecommendationPage(
            request_id=f"req_{uuid.uuid4().hex}",
            matching_mode=matching_mode,  # type: ignore[arg-type]
            ranking_mode="structured",
            embedding_version_id=None,
            ranking_version=STRUCTURED_RANKING_VERSION,
            items=items,
            warnings=tuple(warnings),
            metadata=metadata,
        )
        return _apply_llm(page, contexts=contexts, settings=settings)

    if embedding_version is None:
        return structured_page(unavailable_warning)

    query_ready = embeddings.get_ready(
        query_ref, embedding_version.id, database=database
    )
    if query_ready is None:
        return structured_page(
            "The stored query embedding is unavailable or stale; showing structured "
            "ranking without semantic evidence."
        )

    if not pairs:
        metadata = _ranking_metadata(
            (),
            eligible_count=0,
            candidate_count=0,
            semantic_pool_size=0,
            skill_pool_count=0,
            weights=RANKING_WEIGHTS,
        )
        page = RecommendationPage(
            request_id=f"req_{uuid.uuid4().hex}",
            matching_mode=matching_mode,  # type: ignore[arg-type]
            ranking_mode="hybrid",
            embedding_version_id=embedding_version.id,
            ranking_version=RANKING_VERSION,
            items=(),
            warnings=("No eligible candidates are available for these filters.",),
            metadata=metadata,
        )
        return _apply_llm(page, contexts={}, settings=settings)

    pair_by_id = {pair.target.id: pair for pair in pairs}
    eligible_ids = set(pair_by_id)
    skill_ids = set(_ordered_skill_ids(pairs))
    pools = semantic_pool_sizes
    hits: list[Any] = []
    pool_used = 0
    try:
        for pool_size in pools:
            hits = vector_search.search(
                query_ready.vector,
                target_kind,
                embedding_version.id,
                pool_size=pool_size,
                eligible_ids=eligible_ids,
                database=database,
            )
            pool_used = pool_size
            combined_ids = {hit.entity.id for hit in hits} | skill_ids
            if len(combined_ids) >= limit:
                break
    except vector_search.VectorSearchError:
        return structured_page(
            "Semantic retrieval was unavailable; showing structured ranking "
            "without semantic evidence."
        )

    if not hits:
        return structured_page(
            "Semantic retrieval found no indexed candidates; showing structured "
            "ranking without semantic evidence."
        )

    similarities = {hit.entity.id: hit.similarity for hit in hits}
    semantic_ids = set(similarities)
    combined_ids = semantic_ids | skill_ids
    pool_pairs = [pair_by_id[entity_id] for entity_id in combined_ids if entity_id in pair_by_id]
    scored, all_contexts = _score_pairs(
        pairs=pool_pairs,
        query_ref=query_ref,
        matching_mode=matching_mode,
        ranking_mode="hybrid",
        query_mapping=query_mapping,
        similarity_by_target=similarities,
        semantic_ids=semantic_ids,
        skill_ids=skill_ids,
        include_semantic_component=True,
        now_ms=now_ms,
    )
    scored.sort(key=_recommendation_sort_key)
    selected = scored[:limit]
    contexts = {
        item.recommendation.target.id: all_contexts[item.recommendation.target.id]
        for item in selected
    }
    items = tuple(item.recommendation for item in selected)
    warnings: list[str] = []
    if any(
        not item.components["S"].available
        for item in items
    ):
        warnings.append(
            "Some candidates had no valid stored semantic vector, so their semantic "
            "component is unavailable rather than a measured zero."
        )
    metadata = _ranking_metadata(
        items,
        eligible_count=len(pairs),
        candidate_count=len(pool_pairs),
        semantic_pool_size=pool_used,
        skill_pool_count=len(skill_ids),
        weights=RANKING_WEIGHTS,
    )
    page = RecommendationPage(
        request_id=f"req_{uuid.uuid4().hex}",
        matching_mode=matching_mode,  # type: ignore[arg-type]
        ranking_mode="hybrid",
        embedding_version_id=embedding_version.id,
        ranking_version=RANKING_VERSION,
        items=items,
        warnings=tuple(warnings),
        metadata=metadata,
    )
    return _apply_llm(page, contexts=contexts, settings=settings)


def _cold_start_page(
    *,
    pairs: list[_CandidatePair],
    limit: int,
    settings: Settings,
) -> RecommendationPage:
    buckets: dict[str, deque[_CandidatePair]] = {community: deque() for community in COMMUNITIES}
    fallback: list[_CandidatePair] = []
    for pair in pairs:
        community = str(pair.spark.get("community") or "")
        if community in buckets:
            buckets[community].append(pair)
        else:
            fallback.append(pair)
    for bucket in buckets.values():
        ordered = sorted(
            bucket,
            key=lambda pair: (
                -(pair.spark.get("published_at") or 0),
                pair.target.id,
            ),
        )
        bucket.clear()
        bucket.extend(ordered)
    fallback.sort(
        key=lambda pair: (-(pair.spark.get("published_at") or 0), pair.target.id)
    )

    selected: list[_CandidatePair] = []
    active = deque(community for community in COMMUNITIES if buckets[community])
    while len(selected) < limit and active:
        for _ in range(len(active)):
            community = active.popleft()
            if buckets[community]:
                selected.append(buckets[community].popleft())
            if buckets[community] and len(selected) < limit:
                active.append(community)
            if len(selected) >= limit:
                break
    for pair in fallback:
        if len(selected) >= limit:
            break
        selected.append(pair)

    neutral = ComponentScore(
        value=50.0,
        available=False,
        evidence=(),
        note="Cold-start discovery is unscored.",
    )
    items = tuple(
        Recommendation(
            target=pair.target,
            compatibility_score=None,
            components={},
            reasons=(
                "Shown for cold-start discovery because your profile has no preference data yet.",
            ),
            retrieval_sources=(),
        )
        for pair in selected
    )
    metadata = {
        "weights": {},
        "eligible_count": len(pairs),
        "candidate_count": len(pairs),
        "returned_count": len(items),
        "semantic_pool_size": 0,
        "skill_pool_count": 0,
        "component_availability": {key: 0 for key in ("S", "C", "I", "D", "F")},
        "cold_start": True,
        "cold_start_components": {key: neutral.__dict__ for key in ("S", "C", "I", "D", "F")},
    }
    page = RecommendationPage(
        request_id=f"req_{uuid.uuid4().hex}",
        matching_mode="user_to_sparks",
        ranking_mode="cold_start",
        embedding_version_id=None,
        ranking_version=COLD_START_RANKING_VERSION,
        items=items,
        warnings=(
            "Your profile has no preference data yet; showing recent eligible Sparks for cold-start discovery. Complete your profile to unlock compatibility scores.",
        ),
        metadata=metadata,
    )
    return _apply_llm(page, contexts={}, settings=settings)


def _dependencies() -> tuple[Database, Settings]:
    try:
        database = current_app.extensions["vibesort_db"]
        settings = current_app.extensions["vibesort_settings"]
    except (KeyError, RuntimeError) as exc:
        raise MatchingError(
            "application_not_configured",
            "Matching requires the configured Flask application context.",
            500,
        ) from exc
    if not isinstance(database, Database) or not isinstance(settings, Settings):
        raise MatchingError(
            "application_not_configured",
            "Matching dependencies are not configured correctly.",
            500,
        )
    return database, settings


def _validate_limit(limit: Any) -> int:
    if isinstance(limit, bool) or not isinstance(limit, int) or limit < 1 or limit > MAX_LIMIT:
        raise MatchingError(
            "invalid_limit",
            f"limit must be an integer between 1 and {MAX_LIMIT}.",
            400,
        )
    return limit


def _validate_filters(filters: Mapping[str, Any] | None) -> dict[str, Any]:
    source = dict(filters or {})
    allowed_keys = {"community", "intent", "semantic_pool"}
    unknown = set(source) - allowed_keys
    if unknown:
        raise MatchingError(
            "invalid_filter",
            "Unsupported recommendation filter(s): " + ", ".join(sorted(unknown)) + ".",
            400,
        )
    community = source.get("community")
    if community is not None and community not in COMMUNITIES:
        raise MatchingError("invalid_filter", "Unknown community filter.", 400)
    intent = source.get("intent")
    if intent is not None and intent not in INTENTS:
        raise MatchingError("invalid_filter", "Unknown intent filter.", 400)
    semantic_pool = source.get("semantic_pool")
    if semantic_pool is not None:
        if (
            isinstance(semantic_pool, bool)
            or not isinstance(semantic_pool, int)
            or semantic_pool not in SEMANTIC_POOL_SIZES
        ):
            raise MatchingError(
                "invalid_filter",
                "semantic_pool must be 50, 100, or 200.",
                400,
            )
    return {"community": community, "intent": intent, "semantic_pool": semantic_pool}


def _profile_has_preferences(profile: Profile) -> bool:
    return bool(
        _decode_list(profile.offered_skills)
        or _decode_list(profile.seeking_skills)
        or _decode_list(profile.interests)
        or profile.goals.strip()
        or _decode_list(profile.intents)
        or _decode_list(profile.communities)
        or profile.bio.strip()
    )


def recommend_sparks(
    actor_id: str,
    filters: Mapping[str, Any] | None = None,
    limit: int = DEFAULT_LIMIT,
) -> RecommendationPage:
    """Recommend published Sparks for the current profile (User -> Sparks)."""

    limit_value = _validate_limit(limit)
    filter_values = _validate_filters(filters)
    database, settings = _dependencies()
    now_ms = _now_ms()

    with database.session() as session:
        actor = repository.get_profile(session, actor_id)
        if actor is None:
            raise MatchingError(
                "profile_not_found", f"No profile exists with id {actor_id!r}.", 404
            )
        actor_mapping = _profile_data(actor)
        cold_start = not _profile_has_preferences(actor)
        excluded = repository.excluded_spark_ids_for_participant(session, actor_id)
        profiles_raw = {profile.id: profile for profile in repository.list_profiles(session)}
        sparks = repository.list_published_sparks(
            session, community=filter_values["community"], intent=filter_values["intent"]
        )
        pairs: list[_CandidatePair] = []
        for spark in sparks:
            if spark.owner_id == actor_id or spark.id in excluded:
                continue
            owner = profiles_raw.get(spark.owner_id)
            if (
                owner is None
                or not bool(owner.discoverable)
                or owner.moderation_state != "allowed"
            ):
                continue
            pairs.append(
                _CandidatePair(
                    target=EntityRef("spark", spark.id),
                    profile=actor_mapping,
                    spark=_spark_data(spark),
                )
            )
        embedding_version = repository.get_active_embedding_version(session)
        query_ref = EntityRef("profile", actor_id)
        query_mapping = actor_mapping
        cold = cold_start

    if cold:
        return _cold_start_page(pairs=pairs, limit=limit_value, settings=settings)

    requested_pool = filter_values["semantic_pool"]
    pool_sizes = (
        tuple(size for size in SEMANTIC_POOL_SIZES if size >= requested_pool)
        if requested_pool is not None
        else SEMANTIC_POOL_SIZES
    )
    return _run_ranking(
        database=database,
        settings=settings,
        matching_mode="user_to_sparks",
        query_ref=query_ref,
        query_mapping=query_mapping,
        pairs=pairs,
        embedding_version=embedding_version,
        limit=limit_value,
        now_ms=now_ms,
        unavailable_warning=(
            "No active embedding version is available; showing structured ranking "
            "without semantic evidence."
        ),
        semantic_pool_sizes=pool_sizes,
    )


def recommend_people(
    actor_id: str,
    spark_id: str,
    limit: int = DEFAULT_LIMIT,
) -> RecommendationPage:
    """Recommend discoverable people for one owned published Spark."""

    limit_value = _validate_limit(limit)
    database, settings = _dependencies()
    now_ms = _now_ms()

    with database.session() as session:
        actor = repository.get_profile(session, actor_id)
        if actor is None:
            raise MatchingError(
                "profile_not_found", f"No profile exists with id {actor_id!r}.", 404
            )
        spark = repository.get_spark(session, spark_id)
        if spark is None or spark.status == "deleted":
            raise MatchingError(
                "spark_not_found", f"No Spark exists with id {spark_id!r}.", 404
            )
        if spark.owner_id != actor_id:
            raise MatchingError(
                "spark_not_owned",
                "Only the owner can request people matches for this Spark.",
                403,
            )
        if spark.status != "published" or spark.moderation_state != "allowed":
            raise MatchingError(
                "spark_not_available",
                "Only published, moderation-allowed Sparks can be matched.",
                404,
            )
        source_spark = _spark_data(spark)
        excluded = repository.excluded_profile_ids_for_spark(session, spark_id)
        pairs: list[_CandidatePair] = []
        for profile in repository.list_profiles(session):
            if (
                profile.id == actor_id
                or profile.id in excluded
                or not bool(profile.discoverable)
                or profile.moderation_state != "allowed"
            ):
                continue
            pairs.append(
                _CandidatePair(
                    target=EntityRef("profile", profile.id),
                    profile=_profile_data(profile),
                    spark=source_spark,
                )
            )
        embedding_version = repository.get_active_embedding_version(session)
        query_ref = EntityRef("spark", spark_id)
        query_mapping = source_spark

    return _run_ranking(
        database=database,
        settings=settings,
        matching_mode="spark_to_people",
        query_ref=query_ref,
        query_mapping=query_mapping,
        pairs=pairs,
        embedding_version=embedding_version,
        limit=limit_value,
        now_ms=now_ms,
        unavailable_warning=(
            "No active embedding version is available; showing structured ranking "
            "without semantic evidence."
        ),
    )


def related_sparks(
    actor_id: str,
    spark_id: str,
    limit: int = DEFAULT_LIMIT,
) -> RecommendationPage:
    """Reserved later extension for Spark -> Spark recommendations."""

    raise NotImplementedError("Spark-to-Spark matching is reserved for later work.")


__all__ = [
    "COLD_START_RANKING_VERSION",
    "DEFAULT_LIMIT",
    "MAX_LIMIT",
    "MatchingError",
    "RANKING_VERSION",
    "RANKING_WEIGHTS",
    "SEMANTIC_POOL_SIZES",
    "SKILL_POOL_SIZE",
    "STRUCTURED_FALLBACK_WEIGHTS",
    "STRUCTURED_RANKING_VERSION",
    "compatibility_components",
    "compatibility_score",
    "recommend_people",
    "recommend_sparks",
    "related_sparks",
    "structured_score",
]
