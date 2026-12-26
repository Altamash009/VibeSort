"""Connections Hub: conversation-derived relationships and summaries.

A connection exists as soon as a conversation exists between two profiles.
There are no requests, approvals, or pending states. Workspace collaboration
and recent activity are derived from the same accessible records.
"""

from __future__ import annotations

import base64
import binascii
import json
import re
import time
from collections.abc import Mapping
from typing import Any

from . import repository
from .constants import (
    ACTIVE_CONVERSATION_WINDOW_DAYS,
    CONNECTIONS_DEFAULT_LIMIT,
    CONNECTIONS_MAX_LIMIT,
)
from .db import Conversation, Message, Profile, Profile as ProfileModel, Workspace
from .db import Session
from .errors import ApiError

CONNECTION_FILTERS = ("all", "active", "collaborators")
MAX_SEARCH_LENGTH = 100
MAX_PREVIEW_LENGTH = 140
_DAY_MS = 86_400_000


def utc_now_ms() -> int:
    return time.time_ns() // 1_000_000


def _decode_list(raw: str) -> list[str]:
    try:
        value = json.loads(raw)
    except (TypeError, json.JSONDecodeError):
        return []
    if not isinstance(value, list):
        return []
    return [item for item in value if isinstance(item, str)]


def initials_for(display_name: str) -> str:
    words = [word for word in re.split(r"\s+", display_name.strip()) if word]
    if not words:
        return "?"
    if len(words) == 1:
        return words[0][:2].upper()
    return (words[0][0] + words[-1][0]).upper()


def public_profile(profile: Profile) -> dict[str, Any]:
    """Return only public profile fields safe for connection surfaces."""

    communities = _decode_list(profile.communities)
    return {
        "id": profile.id,
        "display_name": profile.display_name,
        "initials": initials_for(profile.display_name),
        "bio": profile.bio,
        "offered_skills": _decode_list(profile.offered_skills),
        "seeking_skills": _decode_list(profile.seeking_skills),
        "interests": _decode_list(profile.interests),
        "goals": profile.goals,
        "intents": _decode_list(profile.intents),
        "communities": communities,
        "primary_community": communities[0] if communities else None,
    }


def _clean_search(value: Any) -> str | None:
    if value is None or value == "":
        return None
    if not isinstance(value, str):
        raise ApiError(400, "invalid_search", "q must be text.")
    cleaned = " ".join(value.split())
    if len(cleaned) > MAX_SEARCH_LENGTH:
        raise ApiError(
            400,
            "invalid_search",
            f"q must be {MAX_SEARCH_LENGTH} characters or fewer.",
        )
    return cleaned or None


def _clean_filter(value: Any) -> str:
    if value is None or value == "":
        return "all"
    if not isinstance(value, str):
        raise ApiError(400, "invalid_filter", "filter must be all, active, or collaborators.")
    cleaned = value.strip().lower()
    if cleaned not in CONNECTION_FILTERS:
        raise ApiError(
            400,
            "invalid_filter",
            "filter must be all, active, or collaborators.",
        )
    return cleaned


def _clean_limit(value: Any) -> int:
    if value is None or value == "":
        return CONNECTIONS_DEFAULT_LIMIT
    if isinstance(value, bool) or not isinstance(value, int):
        raise ApiError(
            400,
            "invalid_limit",
            f"limit must be an integer between 1 and {CONNECTIONS_MAX_LIMIT}.",
        )
    if value < 1 or value > CONNECTIONS_MAX_LIMIT:
        raise ApiError(
            400,
            "invalid_limit",
            f"limit must be an integer between 1 and {CONNECTIONS_MAX_LIMIT}.",
        )
    return value


def encode_cursor(activity_at: int, conversation_id: str) -> str:
    payload = json.dumps(
        {"v": 1, "at": int(activity_at), "id": conversation_id},
        separators=(",", ":"),
    ).encode("utf-8")
    return base64.urlsafe_b64encode(payload).decode("ascii").rstrip("=")


def decode_cursor(value: Any) -> tuple[int, str]:
    if not isinstance(value, str) or not value.strip() or len(value) > 512:
        raise ApiError(400, "invalid_cursor", "The pagination cursor is invalid.")
    raw = value.strip()
    try:
        padded = raw + "=" * (-len(raw) % 4)
        decoded = base64.urlsafe_b64decode(padded.encode("ascii"))
        payload = json.loads(decoded.decode("utf-8"))
    except (ValueError, UnicodeError, binascii.Error, json.JSONDecodeError) as exc:
        raise ApiError(400, "invalid_cursor", "The pagination cursor is invalid.") from exc
    if not isinstance(payload, dict) or payload.get("v") != 1:
        raise ApiError(400, "invalid_cursor", "The pagination cursor is invalid.")
    activity_at = payload.get("at")
    conversation_id = payload.get("id")
    if (
        isinstance(activity_at, bool)
        or not isinstance(activity_at, int)
        or activity_at < 0
        or not isinstance(conversation_id, str)
        or not conversation_id.strip()
    ):
        raise ApiError(400, "invalid_cursor", "The pagination cursor is invalid.")
    return activity_at, conversation_id.strip()


def _require_profile(session: Session, profile_id: str) -> ProfileModel:
    profile = repository.get_profile(session, profile_id)
    if profile is None:
        raise ApiError(404, "profile_not_found", f"No profile exists with id {profile_id!r}.")
    return profile


def _preview(body: str) -> str:
    collapsed = " ".join(body.split())
    if len(collapsed) <= MAX_PREVIEW_LENGTH:
        return collapsed
    return collapsed[: MAX_PREVIEW_LENGTH - 1].rstrip() + "…"


def _serialize_latest_message(
    message: Message | None, *, viewer_id: str
) -> tuple[dict[str, Any] | None, str | None]:
    if message is None:
        return None, None
    preview = _preview(message.body)
    return (
        {
            "id": message.id,
            "sender_id": message.sender_id,
            "body": preview,
            "created_at": message.created_at,
            "read_at": message.read_at,
            "is_from_current_user": message.sender_id == viewer_id,
        },
        preview,
    )


def _serialize_workspace_brief(
    workspace: Workspace, *, role: str | None
) -> dict[str, Any]:
    return {
        "id": workspace.id,
        "name": workspace.name,
        "status": workspace.status,
        "role": role,
        "updated_at": workspace.updated_at,
    }


def _serialize_connection(
    session: Session,
    *,
    user_id: str,
    conversation: Conversation,
    other: Profile,
    latest_message: Message | None,
    unread_count: int,
    workspace: Workspace | None,
    active_cutoff_ms: int,
) -> dict[str, Any]:
    profile = public_profile(other)
    workspace_member = (
        repository.get_workspace_member(session, workspace.id, user_id)
        if workspace is not None
        else None
    )
    workspace_brief = (
        _serialize_workspace_brief(workspace, role=workspace_member.role if workspace_member else None)
        if workspace is not None
        else None
    )
    latest, preview = _serialize_latest_message(latest_message, viewer_id=user_id)
    last_message_at = conversation.last_message_at
    activity_at = last_message_at if last_message_at is not None else conversation.updated_at
    is_active = (
        last_message_at is not None
        and last_message_at >= active_cutoff_ms
        and latest_message is not None
    )
    return {
        "id": other.id,
        "profile_id": other.id,
        "conversation_id": conversation.id,
        "profile": profile,
        "other_participant": profile,
        "latest_message": latest,
        "last_message_preview": preview,
        "unread_count": int(unread_count),
        "workspace": workspace_brief,
        "shared_workspace_count": 1 if workspace_brief is not None else 0,
        "shared_workspaces": [workspace_brief] if workspace_brief is not None else [],
        "is_active": is_active,
        "is_collaborator": workspace_brief is not None,
        "conversation_created_at": conversation.created_at,
        "last_message_at": last_message_at,
        "last_interaction_at": activity_at,
        "created_at": conversation.created_at,
        "updated_at": conversation.updated_at,
    }


def list_connections(
    session: Session,
    user_id: str,
    *,
    filter_name: Any = "all",
    search: Any = None,
    limit: Any = CONNECTIONS_DEFAULT_LIMIT,
    cursor: Any = None,
    now_ms: int | None = None,
) -> dict[str, Any]:
    _require_profile(session, user_id)
    normalized_filter = _clean_filter(filter_name)
    normalized_search = _clean_search(search)
    normalized_limit = _clean_limit(limit)
    cursor_value = decode_cursor(cursor) if cursor not in (None, "") else None
    now = utc_now_ms() if now_ms is None else int(now_ms)
    active_cutoff_ms = now - ACTIVE_CONVERSATION_WINDOW_DAYS * _DAY_MS

    rows, has_more = repository.list_connection_conversations(
        session,
        user_id,
        filter_name=normalized_filter,
        active_cutoff_ms=active_cutoff_ms,
        search=normalized_search,
        cursor_activity_at=cursor_value[0] if cursor_value else None,
        cursor_conversation_id=cursor_value[1] if cursor_value else None,
        limit=normalized_limit,
    )
    total = repository.count_connection_conversations(
        session,
        user_id,
        filter_name=normalized_filter,
        active_cutoff_ms=active_cutoff_ms,
        search=normalized_search,
    )
    conversation_ids = [conversation.id for conversation, _profile in rows]
    latest_messages = repository.list_latest_messages_by_conversation(
        session, conversation_ids
    )
    unread_counts = repository.count_unread_by_conversation(
        session, user_id, conversation_ids
    )
    workspaces = repository.list_workspaces_by_conversation(
        session, user_id, conversation_ids
    )
    items = [
        _serialize_connection(
            session,
            user_id=user_id,
            conversation=conversation,
            other=other,
            latest_message=latest_messages.get(conversation.id),
            unread_count=unread_counts.get(conversation.id, 0),
            workspace=workspaces.get(conversation.id),
            active_cutoff_ms=active_cutoff_ms,
        )
        for conversation, other in rows
    ]
    next_cursor = None
    if has_more and rows:
        last_conversation = rows[-1][0]
        activity_at = (
            last_conversation.last_message_at
            if last_conversation.last_message_at is not None
            else last_conversation.updated_at
        )
        next_cursor = encode_cursor(activity_at, last_conversation.id)
    return {
        "items": items,
        "connections": items,
        "count": len(items),
        "total": total,
        "has_more": has_more,
        "next_cursor": next_cursor,
        "filter": normalized_filter,
        "q": normalized_search,
        "limit": normalized_limit,
        "active_window_days": ACTIVE_CONVERSATION_WINDOW_DAYS,
        "generated_at": now,
    }


def get_connections_summary(
    session: Session, user_id: str, *, now_ms: int | None = None
) -> dict[str, Any]:
    _require_profile(session, user_id)
    now = utc_now_ms() if now_ms is None else int(now_ms)
    active_cutoff_ms = now - ACTIVE_CONVERSATION_WINDOW_DAYS * _DAY_MS
    counts = repository.get_connection_summary(
        session, user_id, active_cutoff_ms=active_cutoff_ms
    )
    return {
        **counts,
        "active_window_days": ACTIVE_CONVERSATION_WINDOW_DAYS,
        "generated_at": now,
    }


__all__ = [
    "CONNECTION_FILTERS",
    "decode_cursor",
    "encode_cursor",
    "get_connections_summary",
    "initials_for",
    "list_connections",
    "public_profile",
]
