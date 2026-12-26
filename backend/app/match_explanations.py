"""Truthful, evidence-based recommendation explanations without an LLM."""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from .contracts import ComponentScore, EntityRef

_COMPONENT_PRIORITY = ("C", "I", "D", "S", "F")


def explain(
    query: EntityRef,
    candidate: EntityRef,
    scores: Mapping[str, ComponentScore],
    evidence: Mapping[str, Any] | None = None,
    *,
    max_reasons: int = 3,
) -> list[str]:
    """Return up to ``max_reasons`` concise reasons derived from real evidence."""

    if max_reasons <= 0:
        return []
    reasons: list[str] = []
    seen: set[str] = set()

    def add(reason: str) -> None:
        cleaned = " ".join(reason.split())
        if not cleaned or cleaned in seen or len(reasons) >= max_reasons:
            return
        seen.add(cleaned)
        reasons.append(cleaned)

    extra = evidence or {}
    for explicit in extra.get("reasons", ()):
        if isinstance(explicit, str):
            add(explicit)

    for key in _COMPONENT_PRIORITY:
        component = scores.get(key)
        if component is None or not component.available:
            continue
        for item in component.evidence:
            if isinstance(item, str):
                add(item)
            if len(reasons) >= max_reasons:
                return reasons

    if not reasons and query.id != candidate.id:
        component = scores.get("C")
        if component is not None and component.available and component.value <= 0:
            add("No declared skill needs are covered by the other side's offers yet.")
    return reasons


__all__ = ["explain"]
