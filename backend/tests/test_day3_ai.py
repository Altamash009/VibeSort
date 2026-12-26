"""Tests for Day 3 AI capabilities: embeddings, vector search, matching, explanations, and LLM fallback."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from app.config import Settings
from app.contracts import (
    ComponentScore,
    EntityRef,
    Recommendation,
    RecommendationPage,
)
from app.embeddings import build_input, canonical_terms
from app.llm_matching import LLMPairContext, enhance_page
from app.llm_provider import LLMResult, LLMUsage
from app.llm_schemas import Grounding, LLMValidationError, parse_assessment
from app.matching import (
    MatchingError,
    compatibility_components,
    recommend_people,
    recommend_sparks,
)
from app.vector_search import normalize_query


def test_canonical_terms_and_build_input() -> None:
    terms = canonical_terms(["  React.js ", "react", "PYTHON"])
    assert terms == ("python", "react")

    profile = {
        "display_name": "Maya",
        "bio": "Developer",
        "offered_skills": ["Python"],
        "seeking_skills": ["React"],
        "goals": "Build tools",
        "intents": ["team_up"],
        "communities": ["coders"],
    }
    built = build_input(profile)
    assert "python" in built.text
    assert len(built.text_hash) == 64


def test_normalize_query_validation() -> None:
    with pytest.raises(Exception):
        normalize_query([1.0, 2.0])  # wrong dims
    with pytest.raises(Exception):
        normalize_query([0.0] * 384)  # zero norm


def test_matching_recommend_sparks_cold_start(seeded_app) -> None:
    with seeded_app.app_context():
        # Empty profile enters cold start
        empty_profile = {
            "display_name": "Newbie",
            "bio": "",
            "offered_skills": [],
            "seeking_skills": [],
            "interests": [],
            "goals": "",
            "intents": [],
            "communities": [],
        }
        from app.db import Profile, Database
        db: Database = seeded_app.extensions["vibesort_db"]
        with db.session() as session:
            p = Profile(
                id="profile_empty_test",
                display_name="Newbie",
                bio="",
                offered_skills="[]",
                seeking_skills="[]",
                interests="[]",
                goals="",
                intents="[]",
                communities="[]",
                discoverable=1,
                moderation_state="allowed",
                created_at=1000,
                updated_at=1000,
            )
            session.merge(p)
        page = recommend_sparks("profile_empty_test")
        assert page.ranking_mode == "cold_start"
        assert len(page.items) > 0


def test_matching_recommend_sparks_hybrid_or_structured(seeded_app) -> None:
    with seeded_app.app_context():
        page = recommend_sparks("profile_maya_chen")
        assert page.ranking_mode in {"hybrid", "structured"}
        assert page.metadata is not None
        assert "eligible_count" in page.metadata


def test_semantic_component_evidence_is_single_tuple() -> None:
    profile = {
        "offered_skills": ["React"],
        "seeking_skills": ["Fundraising"],
        "intents": ["cofound"],
        "communities": ["entrepreneurs"],
    }
    spark = {
        "needed_skills": ["React"],
        "offered_skills": ["Fundraising"],
        "intent": "cofound",
        "community": "entrepreneurs",
        "published_at": 1_799_900_000_000,
    }
    components, _coverage = compatibility_components(
        profile, spark, semantic_similarity=0.5762, now_ms=1_800_000_000_000
    )
    semantic = components["S"]
    assert semantic.available is True
    assert isinstance(semantic.evidence, tuple)
    assert len(semantic.evidence) == 1
    assert semantic.evidence[0].startswith("Semantic similarity")
    assert "57.6/100" in semantic.evidence[0]


def test_recommend_people_unowned_raises(seeded_app) -> None:
    with seeded_app.app_context():
        # Maya requesting people match for Omar's spark should raise MatchingError (403)
        with pytest.raises(MatchingError) as exc_info:
            recommend_people("profile_maya_chen", "spark_climate_cofounder")
        assert exc_info.value.status_code == 403


def _login(client, profile_id: str) -> None:
    response = client.post("/api/session", json={"profile_id": profile_id})
    assert response.status_code == 200


def test_recommendation_routes_require_session(seeded_app) -> None:
    client = seeded_app.test_client()
    for path in (
        "/api/me/recommendations/sparks",
        "/api/discover/sparks",
        "/api/sparks/spark_climate_cofounder/matches/people",
        "/api/sparks/spark_climate_cofounder/matches",
    ):
        response = client.get(path)
        assert response.status_code == 401
        assert response.get_json()["error"]["code"] == "authentication_required"


def test_user_to_sparks_route_shape_filters_and_validation(seeded_app) -> None:
    client = seeded_app.test_client()
    _login(client, "profile_maya_chen")

    response = client.get("/api/me/recommendations/sparks?limit=3")
    assert response.status_code == 200
    payload = response.get_json()
    assert payload["matching_mode"] == "user_to_sparks"
    assert payload["ranking_mode"] in {"hybrid", "structured", "cold_start"}
    assert payload["request_id"]
    assert payload["ranking_version"]
    assert len(payload["items"]) == 3
    llm = payload["metadata"]["llm"]
    assert llm["provider"] == "gemini"
    assert llm["model"] == "gemma-4-26b-a4b-it"
    assert "adjustment_policy" in llm

    for item in payload["items"]:
        assert item["target_ref"]["kind"] == "spark"
        assert item["target"]["id"] == item["target_ref"]["id"]
        assert "title" in item["target"]
        if item["compatibility_score"] is not None:
            assert 0 <= item["compatibility_score"] <= 100
        assert "llm_status" in item

    alias = client.get("/api/discover/sparks?limit=3&community=gamers")
    assert alias.status_code == 200
    gamers = alias.get_json()
    assert gamers["matching_mode"] == "user_to_sparks"
    assert len(gamers["items"]) > 0
    assert all(item["target"]["community"] == "gamers" for item in gamers["items"])

    for query in ("limit=abc", "limit=0", "limit=21", "limit=-2"):
        invalid_limit = client.get(f"/api/me/recommendations/sparks?{query}")
        assert invalid_limit.status_code == 400
        assert invalid_limit.get_json()["error"]["code"] == "invalid_limit"

    bad_community = client.get("/api/me/recommendations/sparks?community=unknown")
    assert bad_community.status_code == 400
    assert bad_community.get_json()["error"]["code"] == "invalid_filter"

    bad_intent = client.get("/api/me/recommendations/sparks?intent=unknown")
    assert bad_intent.status_code == 400
    assert bad_intent.get_json()["error"]["code"] == "invalid_filter"


def test_spark_to_people_route_owner_only_and_shape(seeded_app) -> None:
    client = seeded_app.test_client()
    _login(client, "profile_omar_haddad")

    response = client.get(
        "/api/sparks/spark_climate_cofounder/matches/people?limit=2"
    )
    assert response.status_code == 200
    payload = response.get_json()
    assert payload["matching_mode"] == "spark_to_people"
    assert payload["ranking_mode"] in {"hybrid", "structured"}
    assert len(payload["items"]) == 2
    for item in payload["items"]:
        assert item["target_ref"]["kind"] == "profile"
        assert item["target_ref"]["id"] != "profile_omar_haddad"

    alias = client.get("/api/sparks/spark_climate_cofounder/matches?limit=1")
    assert alias.status_code == 200
    assert len(alias.get_json()["items"]) == 1

    bad_limit = client.get(
        "/api/sparks/spark_climate_cofounder/matches/people?limit=abc"
    )
    assert bad_limit.status_code == 400
    assert bad_limit.get_json()["error"]["code"] == "invalid_limit"

    _login(client, "profile_maya_chen")
    forbidden = client.get("/api/sparks/spark_climate_cofounder/matches/people")
    assert forbidden.status_code == 403
    assert forbidden.get_json()["error"]["code"] == "spark_not_owned"


VALID_ASSESSMENT = {
    "compatibility_level": "high",
    "alignment_summary": "Both sides show Python and a clear collaboration fit.",
    "shared_skills": ["Python"],
    "complementary_skills": ["Figma"],
    "intent_alignment": "Both declared team_up.",
    "community_alignment": "Both are in coders.",
    "potential_collaboration": "Build the prototype together.",
    "risks": [],
    "missing_information": [],
    "evidence": ["Python appears on both profiles."],
}


def _llm_settings(tmp_path: Path, **overrides) -> Settings:
    values = {
        "backend_root": tmp_path,
        "instance_dir": tmp_path / "instance",
        "database_path": tmp_path / "test.db",
        "model_cache_dir": tmp_path / "models",
        "fixtures_dir": tmp_path / "fixtures",
        "secret_key": "test-secret",
        "session_cookie_secure": False,
        "session_lifetime_days": 30,
        "testing": True,
        "gemini_api_key": "test-key",
        "llm_matching_top_k": 2,
        "llm_cache_path": tmp_path / "llm_cache.json",
    }
    values.update(overrides)
    return Settings(**values)


class _FakeProvider:
    def __init__(self, responses: list[object]) -> None:
        self.responses = list(responses)
        self.calls = 0

    def generate_json(self, **_kwargs) -> LLMResult:
        self.calls += 1
        response = self.responses[min(self.calls - 1, len(self.responses) - 1)]
        if isinstance(response, Exception):
            raise response
        return LLMResult(
            text=str(response),
            usage=LLMUsage(input_tokens=10, output_tokens=5, total_tokens=15),
        )


def _llm_page(scores: tuple[float, ...] = (80.0, 70.0)) -> RecommendationPage:
    items = tuple(
        Recommendation(
            target=EntityRef("spark", f"spark_{index + 1}"),
            compatibility_score=score,
            components={
                "S": ComponentScore(
                    value=score, available=True, evidence=("semantic evidence",)
                )
            },
            reasons=("Shared skill: Python.",),
            retrieval_sources=("both",),
        )
        for index, score in enumerate(scores)
    )
    return RecommendationPage(
        request_id="req_test",
        matching_mode="user_to_sparks",
        ranking_mode="hybrid",
        embedding_version_id="emb_test",
        ranking_version="hybrid-v1",
        items=items,
        warnings=(),
        metadata={},
    )


def _llm_contexts() -> dict[str, LLMPairContext]:
    grounding = Grounding(
        shared_skills=frozenset({"python"}),
        complementary_skills=frozenset({"figma"}),
    )
    return {
        f"spark_{index + 1}": LLMPairContext(
            direction="user_to_sparks",
            query_text_hash="query_hash",
            candidate_text_hash=f"candidate_hash_{index + 1}",
            payload={
                "query": {"id": "profile_test"},
                "candidate": {"id": f"spark_{index + 1}"},
            },
            grounding=grounding,
        )
        for index in range(2)
    }


def test_llm_parser_grounding_and_schema_validation() -> None:
    grounding = Grounding(
        shared_skills=frozenset({"python"}),
        complementary_skills=frozenset({"figma"}),
    )
    parsed = parse_assessment(json.dumps(VALID_ASSESSMENT), grounding)
    assert parsed["compatibility_level"] == "high"
    assert parsed["shared_skills"] == ["python"]
    assert parsed["complementary_skills"] == ["figma"]

    ungrounded = dict(VALID_ASSESSMENT, shared_skills=["Rust"])
    with pytest.raises(LLMValidationError) as exc_info:
        parse_assessment(json.dumps(ungrounded), grounding)
    assert exc_info.value.code == "ungrounded_skill"

    extra_key = dict(VALID_ASSESSMENT, unsupported="nope")
    with pytest.raises(LLMValidationError) as exc_info:
        parse_assessment(json.dumps(extra_key), grounding)
    assert exc_info.value.code == "schema_mismatch"

    empty_evidence = dict(VALID_ASSESSMENT, evidence=[])
    with pytest.raises(LLMValidationError) as exc_info:
        parse_assessment(json.dumps(empty_evidence), grounding)
    assert exc_info.value.code == "too_few_items"


def test_llm_enhancement_bounded_adjustments_and_cache(monkeypatch, tmp_path) -> None:
    settings = _llm_settings(tmp_path)
    responses = [
        json.dumps(VALID_ASSESSMENT),
        json.dumps(dict(VALID_ASSESSMENT, compatibility_level="low")),
    ]
    provider = _FakeProvider(responses)
    monkeypatch.setattr("app.llm_matching._create_provider", lambda _s: provider)

    page = _llm_page((80.0, 70.0))
    contexts = _llm_contexts()
    enhanced = enhance_page(page, contexts=contexts, settings=settings)

    assert [item.base_compatibility_score for item in enhanced.items] == [80.0, 70.0]
    assert [item.llm_adjustment for item in enhanced.items] == [2.0, -2.0]
    assert [item.compatibility_score for item in enhanced.items] == [82.0, 68.0]
    assert [item.llm_status for item in enhanced.items] == ["assessed", "assessed"]
    assert enhanced.items[0].llm_assessment is not None
    assert enhanced.items[0].llm_assessment["shared_skills"] == ["python"]
    report = enhanced.metadata["llm"]
    assert report["status"] == "ok"
    assert report["evaluated"] == 2
    assert report["provider_calls"] == 2
    assert report["fallback_count"] == 0
    assert report["usage"] == {
        "input_tokens": 20,
        "output_tokens": 10,
        "total_tokens": 30,
    }
    assert provider.calls == 2

    cached_provider = _FakeProvider([json.dumps(VALID_ASSESSMENT)])
    monkeypatch.setattr(
        "app.llm_matching._create_provider", lambda _s: cached_provider
    )
    cached = enhance_page(page, contexts=contexts, settings=settings)
    assert cached_provider.calls == 0
    assert [item.compatibility_score for item in cached.items] == [82.0, 68.0]
    assert [item.llm_status for item in cached.items] == ["cached", "cached"]
    cached_report = cached.metadata["llm"]
    assert cached_report["status"] == "cached"
    assert cached_report["cache_hits"] == 2
    assert cached_report["provider_calls"] == 0


def test_llm_invalid_output_retries_once_then_falls_back(monkeypatch, tmp_path) -> None:
    settings = _llm_settings(tmp_path, llm_matching_top_k=1)
    provider = _FakeProvider(["not json"])
    monkeypatch.setattr("app.llm_matching._create_provider", lambda _s: provider)

    enhanced = enhance_page(
        _llm_page((80.0, 70.0)),
        contexts=_llm_contexts(),
        settings=settings,
    )
    report = enhanced.metadata["llm"]
    assert report["status"] == "fallback"
    assert report["retries"] == 1
    assert report["provider_calls"] == 2
    assert report["fallback_count"] == 1
    assert report["validation_error_code"] == "invalid_json"
    assert report["message"]
    assert provider.calls == 2

    first, second = enhanced.items
    assert first.base_compatibility_score == 80.0
    assert first.compatibility_score == 80.0
    assert first.llm_adjustment == 0.0
    assert first.llm_assessment is None
    assert first.llm_status == "fallback"
    assert second.llm_status == "not_evaluated"
    assert any("malformed" in warning for warning in enhanced.warnings)


def test_llm_missing_key_returns_deterministic_fallback(monkeypatch, tmp_path) -> None:
    settings = _llm_settings(tmp_path, gemini_api_key=None)

    def _unexpected_provider(_settings):
        raise AssertionError("provider should not be constructed without an API key")

    monkeypatch.setattr("app.llm_matching._create_provider", _unexpected_provider)
    enhanced = enhance_page(
        _llm_page((80.0, 70.0)),
        contexts=_llm_contexts(),
        settings=settings,
    )
    report = enhanced.metadata["llm"]
    assert report["status"] == "not_configured"
    assert report["provider_calls"] == 0
    assert report["fallback_count"] == 2
    assert all(item.llm_status == "fallback" for item in enhanced.items)
    assert [item.compatibility_score for item in enhanced.items] == [80.0, 70.0]
    assert [item.base_compatibility_score for item in enhanced.items] == [80.0, 70.0]
    assert enhanced.warnings
