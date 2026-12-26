"""Bounded, evidence-grounded Gemma reranking with deterministic fallback."""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass, replace
from typing import Any, Mapping

from .config import Settings
from .contracts import Recommendation, RecommendationPage
from .llm_prompts import (
    PROMPT_VERSION,
    SCHEMA_VERSION,
    SYSTEM_INSTRUCTION,
    build_retry_prompt,
    build_user_prompt,
    response_schema,
)
from .llm_provider import LLMProvider, LLMProviderError
from .llm_schemas import Grounding, LLMValidationError, parse_assessment
from .matching_cache import MatchingCache, make_cache_key

LOGGER = logging.getLogger(__name__)
LLM_ADJUSTMENT_POLICY: Mapping[str, float] = {
    "high": 2.0,
    "medium": 0.0,
    "low": -2.0,
}
MAX_OUTPUT_RETRIES = 1
MAX_CONSECUTIVE_INVALID = 2


@dataclass(frozen=True)
class LLMPairContext:
    direction: str
    query_text_hash: str
    candidate_text_hash: str
    payload: Mapping[str, Any]
    grounding: Grounding


@dataclass
class _UsageTotals:
    input_tokens: int | None = None
    output_tokens: int | None = None
    total_tokens: int | None = None

    def add(self, usage: Any) -> None:
        for field in ("input_tokens", "output_tokens", "total_tokens"):
            value = getattr(usage, field, None)
            if isinstance(value, int) and not isinstance(value, bool):
                current = getattr(self, field)
                setattr(self, field, value if current is None else current + value)

    def as_dict(self) -> dict[str, int | None]:
        return {
            "input_tokens": self.input_tokens,
            "output_tokens": self.output_tokens,
            "total_tokens": self.total_tokens,
        }


def _create_provider(settings: Settings) -> LLMProvider:
    from .gemini_provider import build_provider

    return build_provider(settings)


def _cache_key(
    *,
    page: RecommendationPage,
    context: LLMPairContext,
    settings: Settings,
) -> str:
    return make_cache_key(
        direction=context.direction,
        provider=settings.llm_provider,
        model=settings.llm_model,
        prompt_version=PROMPT_VERSION,
        schema_version=SCHEMA_VERSION,
        query_text_hash=context.query_text_hash,
        candidate_text_hash=context.candidate_text_hash,
        matching_version=f"{page.ranking_mode}:{page.ranking_version}",
    )


def _validated_cached(value: dict[str, Any], grounding: Grounding) -> dict[str, Any] | None:
    try:
        return parse_assessment(
            json.dumps(value, ensure_ascii=False, separators=(",", ":")), grounding
        )
    except (LLMValidationError, TypeError, ValueError):
        return None


def _base_report(settings: Settings) -> dict[str, Any]:
    return {
        "enabled": bool(settings.llm_matching_enabled),
        "provider": settings.llm_provider,
        "model": settings.llm_model,
        "status": "disabled",
        "message": None,
        "top_k": settings.llm_matching_top_k,
        "prompt_version": PROMPT_VERSION,
        "schema_version": SCHEMA_VERSION,
        "adjustment_policy": dict(LLM_ADJUSTMENT_POLICY),
        "evaluated": 0,
        "cache_hits": 0,
        "provider_calls": 0,
        "retries": 0,
        "fallback_count": 0,
        "usage": _UsageTotals().as_dict(),
    }


def _finish(
    page: RecommendationPage,
    *,
    items: tuple[Recommendation, ...],
    report: dict[str, Any],
    extra_warnings: list[str],
    page_warnings: list[str] | None = None,
) -> RecommendationPage:
    metadata = dict(page.metadata or {})
    metadata["llm"] = report
    warnings: list[str] = []
    for warning in (*(page_warnings if page_warnings is not None else page.warnings), *extra_warnings):
        if warning and warning not in warnings:
            warnings.append(warning)
    return RecommendationPage(
        request_id=page.request_id,
        matching_mode=page.matching_mode,
        ranking_mode=page.ranking_mode,
        embedding_version_id=page.embedding_version_id,
        ranking_version=page.ranking_version,
        items=items,
        warnings=tuple(warnings),
        metadata=metadata,
    )


def _fallback_items(
    page: RecommendationPage, *, status: str = "fallback"
) -> tuple[Recommendation, ...]:
    return tuple(
        replace(
            item,
            base_compatibility_score=(
                item.base_compatibility_score
                if item.base_compatibility_score is not None
                else item.compatibility_score
            ),
            llm_adjustment=0.0,
            llm_assessment=None,
            llm_status=status,
        )
        for item in page.items
    )


def enhance_page(
    page: RecommendationPage,
    *,
    contexts: Mapping[str, LLMPairContext],
    settings: Settings,
) -> RecommendationPage:
    """Apply bounded LLM assessments to the top-K items, never changing eligibility."""

    report = _base_report(settings)
    report["llm_mode"] = page.ranking_mode

    if page.ranking_mode == "cold_start":
        report["status"] = "skipped"
        report["message"] = "Cold-start discovery is unscored; no LLM assessment is requested."
        return _finish(page, items=page.items, report=report, extra_warnings=[])

    if not settings.llm_matching_enabled:
        report["status"] = "disabled"
        report["message"] = "Gemma enhancement is disabled; deterministic scores are shown."
        return _finish(page, items=page.items, report=report, extra_warnings=[])

    top_count = min(len(page.items), max(1, settings.llm_matching_top_k))
    if top_count == 0:
        report["status"] = "ok"
        report["message"] = "No eligible candidates to assess."
        return _finish(page, items=page.items, report=report, extra_warnings=[])

    if not settings.gemini_api_key:
        report["status"] = "not_configured"
        report["message"] = (
            "Gemma reasoning is not configured on the server; deterministic compatibility "
            "scores are shown."
        )
        report["fallback_count"] = top_count
        return _finish(
            page,
            items=_fallback_items(page),
            report=report,
            extra_warnings=[report["message"]],
        )

    try:
        provider = _create_provider(settings)
    except LLMProviderError as exc:
        report["status"] = "not_configured" if exc.code == "not_configured" else "fallback"
        report["message"] = exc.message
        report["provider_error_code"] = exc.code
        report["fallback_count"] = top_count
        return _finish(
            page,
            items=_fallback_items(page),
            report=report,
            extra_warnings=[exc.message],
        )

    cache = MatchingCache(settings.llm_cache_path, enabled=settings.llm_cache_enabled)
    schema = response_schema()
    usage_totals = _UsageTotals()
    assessed: dict[int, tuple[dict[str, Any], str]] = {}
    extra_warnings: list[str] = []
    last_message: str | None = None
    stop_reason: str | None = None
    consecutive_invalid = 0

    for index in range(top_count):
        item = page.items[index]
        context = contexts.get(item.target.id)
        if context is None or item.compatibility_score is None:
            continue
        key = _cache_key(page=page, context=context, settings=settings)
        cached = cache.get(key)
        if cached is not None:
            validated = _validated_cached(cached, context.grounding)
            if validated is not None:
                report["cache_hits"] += 1
                assessed[index] = (validated, "cached")
                continue

        if stop_reason is not None:
            continue

        original_prompt = build_user_prompt(dict(context.payload))
        prompt = original_prompt
        attempt = 0
        while True:
            report["provider_calls"] += 1
            try:
                result = provider.generate_json(
                    system_instruction=SYSTEM_INSTRUCTION,
                    user_prompt=prompt,
                    response_schema=schema,
                    timeout_seconds=settings.llm_timeout_seconds,
                )
            except LLMProviderError as exc:
                if exc.code == "empty_output" and attempt < MAX_OUTPUT_RETRIES:
                    report["retries"] += 1
                    attempt += 1
                    prompt = build_retry_prompt(original_prompt, "empty_output")
                    continue
                LOGGER.warning(
                    "Gemma request failed: provider=%s model=%s code=%s",
                    settings.llm_provider,
                    settings.llm_model,
                    exc.code,
                )
                last_message = exc.message
                report["message"] = exc.message
                if "provider_error_code" not in report:
                    report["provider_error_code"] = exc.code
                extra_warnings.append(exc.message)
                stop_reason = "provider_error"
                break
            else:
                usage_totals.add(result.usage)
                try:
                    validated = parse_assessment(result.text, context.grounding)
                except LLMValidationError as exc:
                    LOGGER.warning(
                        "Gemma structured output rejected: provider=%s model=%s code=%s",
                        settings.llm_provider,
                        settings.llm_model,
                        exc.code,
                    )
                    if attempt < MAX_OUTPUT_RETRIES:
                        report["retries"] += 1
                        attempt += 1
                        prompt = build_retry_prompt(original_prompt, exc.code)
                        continue
                    consecutive_invalid += 1
                    last_message = (
                        "Gemma returned an ungrounded or malformed explanation; "
                        "deterministic compatibility scores are shown."
                    )
                    report["message"] = last_message
                    if "validation_error_code" not in report:
                        report["validation_error_code"] = exc.code
                    if consecutive_invalid >= MAX_CONSECUTIVE_INVALID:
                        stop_reason = "validation"
                        extra_warnings.append(last_message)
                    break
                else:
                    cache.set(key, validated)
                    report["cache_hits"] = report["cache_hits"]
                    assessed[index] = (validated, "assessed")
                    consecutive_invalid = 0
                    last_message = None
                    break
        if stop_reason is not None:
            continue

    report["fallback_count"] = top_count - len(assessed)
    report["evaluated"] = len(assessed)
    report["usage"] = usage_totals.as_dict()

    if len(assessed) == 0:
        report["status"] = "fallback"
        if report["message"] is None:
            report["message"] = (
                "Gemma reasoning could not assess the top candidates; deterministic "
                "compatibility scores are shown."
            )
        if report["message"] not in extra_warnings:
            extra_warnings.append(report["message"])
    elif report["fallback_count"] > 0:
        report["status"] = "partial"
        if report["message"] is None:
            report["message"] = (
                "Gemma reasoning assessed some top candidates; the rest use deterministic "
                "compatibility scores."
            )
        if report["message"] not in extra_warnings:
            extra_warnings.append(report["message"])
    elif report["provider_calls"] == 0 and report["cache_hits"] > 0:
        report["status"] = "cached"
        report["message"] = "Top candidate explanations were served from the validated cache."
    else:
        report["status"] = "ok"
        report["message"] = "Gemma provided bounded evidence-grounded assessments."

    # Build replacements. The base score remains separately visible so an LLM
    # adjustment of at most two points can always be inspected and audited.
    updated: list[Recommendation] = []
    for index, item in enumerate(page.items):
        base_score = (
            item.base_compatibility_score
            if item.base_compatibility_score is not None
            else item.compatibility_score
        )
        if index in assessed:
            assessment, item_status = assessed[index]
            adjustment = LLM_ADJUSTMENT_POLICY[assessment["compatibility_level"]]
            base_numeric = float(base_score if base_score is not None else item.compatibility_score or 0.0)
            final_score = round(max(0.0, min(100.0, base_numeric + adjustment)), 1)
            updated.append(
                replace(
                    item,
                    base_compatibility_score=round(base_numeric, 1),
                    compatibility_score=final_score,
                    llm_adjustment=adjustment,
                    llm_assessment=assessment,
                    llm_status=item_status,
                )
            )
        elif index < top_count:
            updated.append(
                replace(
                    item,
                    base_compatibility_score=(
                        round(float(base_score), 1) if base_score is not None else None
                    ),
                    llm_adjustment=0.0,
                    llm_assessment=None,
                    llm_status="fallback",
                )
            )
        else:
            updated.append(
                replace(
                    item,
                    base_compatibility_score=(
                        round(float(base_score), 1) if base_score is not None else None
                    ),
                    llm_adjustment=0.0,
                    llm_assessment=None,
                    llm_status="not_evaluated",
                )
            )

    def sort_key(item: Recommendation) -> tuple[Any, ...]:
        score = item.compatibility_score if item.compatibility_score is not None else -1.0
        semantic = item.components.get("S")
        sem_tie = semantic.value if semantic is not None and semantic.available else -1.0
        return (-score, -sem_tie, item.target.kind, item.target.id)

    updated.sort(key=sort_key)
    return _finish(
        page,
        items=tuple(updated),
        report=report,
        extra_warnings=extra_warnings,
    )


__all__ = [
    "LLM_ADJUSTMENT_POLICY",
    "LLMPairContext",
    "enhance_page",
]
