"""Deduplicated feedback analytics, kept strictly separate from ranking.

STATUS: interface only. Event persistence is not operational in the Day 1
foundation. Feedback events are analytics and evaluation data: they do not
train a model, tune weights, or create a popularity score. ``matching.py`` must
never read these aggregates.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any

from .contracts import RecommendationPage


@dataclass(frozen=True)
class FeedbackEventInput:
    event_id: str
    event_type: str
    target_profile_id: str | None = None
    target_spark_id: str | None = None
    request_id: str | None = None
    context: Mapping[str, Any] | None = None


def record_served(page: RecommendationPage) -> None:
    """Persist the internal recommendations_served snapshot for attribution."""

    raise NotImplementedError("Feedback persistence is not implemented yet.")


def record_events(actor_id: str, batch: Sequence[FeedbackEventInput]) -> int:
    """Persist deduplicated client-observed events; return inserted count."""

    raise NotImplementedError("Feedback event recording is not implemented yet.")


def record_connection_transition(
    connection_id: str,
    previous_status: str,
    new_status: str,
    actor_id: str,
) -> None:
    """Emit authoritative server-side connection analytics alongside a transition."""

    raise NotImplementedError("Connection feedback events are not implemented yet.")


__all__ = [
    "FeedbackEventInput",
    "record_connection_transition",
    "record_events",
    "record_served",
]
