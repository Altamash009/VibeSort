"""Narrow, inspectable moderation baseline.

STATUS: interface only. Moderation checks are not operational in the Day 1
foundation. Later rules cover field/length checks, narrowly defined disallowed
phrases, obvious spam patterns, and actionable warnings. This is a prototype
baseline, not comprehensive content understanding.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

ContentType = Literal["profile", "spark", "message"]
ModerationOutcome = Literal["allowed", "blocked"]


@dataclass(frozen=True)
class ModerationDecision:
    decision: ModerationOutcome
    reason_codes: tuple[str, ...] = ()
    warnings: tuple[str, ...] = ()


def check(content: str, content_type: ContentType) -> ModerationDecision:
    """Apply deterministic moderation rules and return a stable decision."""

    raise NotImplementedError("Moderation checks are not implemented yet.")


__all__ = ["ContentType", "ModerationDecision", "ModerationOutcome", "check"]
