"""Application services: validation, demo seeding, serialization, and health."""

from __future__ import annotations

import json
import time
from collections.abc import Mapping
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any, Literal
from urllib.parse import urlparse
from uuid import uuid4

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from . import embeddings, repository
from .constants import (
    COMMUNITIES,
    EMBEDDING_DIMENSIONS,
    EMBEDDING_MODEL_ID,
    INTENTS,
    LIST_FIELD_MAX_ITEMS,
    LIST_ITEM_MAX_LENGTH,
    MODERATION_STATES,
    PROFILE_BIO_MAX_LENGTH,
    PROFILE_DISPLAY_NAME_MAX_LENGTH,
    PROFILE_EDITABLE_FIELDS,
    PROFILE_GOALS_MAX_LENGTH,
    SPARK_CONTENT_FIELDS,
    SPARK_DESCRIPTION_MAX_LENGTH,
    SPARK_PATCH_FIELDS,
    SPARK_STATUSES,
    SPARK_STATUS_TRANSITIONS,
    SPARK_TITLE_MAX_LENGTH,
    SPARK_WRITABLE_STATUSES,
    WORKSPACE_ACTIVITY_DEFAULT_LIMIT,
    WORKSPACE_ACTIVITY_MAX_LIMIT,
    WORKSPACE_DESCRIPTION_MAX_LENGTH,
    WORKSPACE_NAME_MAX_LENGTH,
    WORKSPACE_NOTE_MAX_LENGTH,
    WORKSPACE_OBJECTIVE_MAX_LENGTH,
    WORKSPACE_RESOURCE_DESCRIPTION_MAX_LENGTH,
    WORKSPACE_RESOURCE_TITLE_MAX_LENGTH,
    WORKSPACE_RESOURCE_URL_MAX_LENGTH,
    WORKSPACE_ROLES,
    WORKSPACE_ROLE_LABELS,
    WORKSPACE_STATUSES,
    WORKSPACE_STATUS_LABELS,
    WORKSPACE_TASK_DESCRIPTION_MAX_LENGTH,
    WORKSPACE_TASK_PRIORITIES,
    WORKSPACE_TASK_PRIORITY_LABELS,
    WORKSPACE_TASK_STATUSES,
    WORKSPACE_TASK_STATUS_LABELS,
    WORKSPACE_TASK_TITLE_MAX_LENGTH,
)
from .db import (
    Conversation,
    Database,
    Message,
    Profile,
    Spark,
    Workspace,
    WorkspaceActivity,
    WorkspaceMember,
    WorkspaceNote,
    WorkspaceResource,
    WorkspaceTask,
    read_schema_version,
)
from .errors import ApiError

DAY_MS = 86_400_000


def utc_now_ms() -> int:
    return int(time.time() * 1000)


@dataclass(frozen=True)
class SeedSummary:
    profiles_inserted: int
    profiles_skipped: int
    sparks_inserted: int
    sparks_skipped: int
    total_profiles: int
    total_sparks: int

    def to_dict(self) -> dict[str, int]:
        return asdict(self)


def _decode_string_list(raw: str) -> list[str]:
    try:
        value = json.loads(raw)
    except (TypeError, json.JSONDecodeError):
        return []
    if not isinstance(value, list):
        return []
    return [item for item in value if isinstance(item, str)]


def serialize_profile(profile: Profile) -> dict[str, Any]:
    """Convert an ORM profile into the public JSON representation."""

    return {
        "id": profile.id,
        "display_name": profile.display_name,
        "bio": profile.bio,
        "offered_skills": _decode_string_list(profile.offered_skills),
        "seeking_skills": _decode_string_list(profile.seeking_skills),
        "interests": _decode_string_list(profile.interests),
        "goals": profile.goals,
        "intents": _decode_string_list(profile.intents),
        "communities": _decode_string_list(profile.communities),
        "discoverable": bool(profile.discoverable),
        "moderation_state": profile.moderation_state,
        "created_at": profile.created_at,
        "updated_at": profile.updated_at,
        "last_active_at": profile.last_active_at,
    }


def serialize_spark(spark: Spark) -> dict[str, Any]:
    """Convert an ORM Spark into the public JSON representation."""

    return {
        "id": spark.id,
        "owner_id": spark.owner_id,
        "title": spark.title,
        "description": spark.description,
        "needed_skills": _decode_string_list(spark.needed_skills),
        "offered_skills": _decode_string_list(spark.offered_skills),
        "topics": _decode_string_list(spark.topics),
        "intent": spark.intent,
        "community": spark.community,
        "status": spark.status,
        "moderation_state": spark.moderation_state,
        "created_at": spark.created_at,
        "updated_at": spark.updated_at,
        "published_at": spark.published_at,
    }


def list_demo_profiles(session: Session) -> list[dict[str, Any]]:
    return [serialize_profile(profile) for profile in repository.list_profiles(session)]


def get_demo_profile(session: Session, profile_id: str) -> dict[str, Any] | None:
    profile = repository.get_profile(session, profile_id)
    return serialize_profile(profile) if profile is not None else None


def select_demo_profile(
    session: Session, profile_id: str, *, now_ms: int | None = None
) -> dict[str, Any]:
    """Resolve a seeded identity and record meaningful activity."""

    if not isinstance(profile_id, str) or not profile_id.strip():
        raise ApiError(
            400,
            "invalid_profile_id",
            "profile_id is required and must be a non-empty string.",
        )
    profile = repository.get_profile(session, profile_id)
    if profile is None:
        raise ApiError(
            404,
            "profile_not_found",
            f"No demo profile exists with id {profile_id!r}.",
        )
    activity_ms = utc_now_ms() if now_ms is None else int(now_ms)
    repository.touch_profile_activity(session, profile.id, activity_ms)
    session.refresh(profile)
    return serialize_profile(profile)


_SPARK_LIST_FIELDS: tuple[str, ...] = ("needed_skills", "offered_skills", "topics")
_SPARK_LIST_LABELS: dict[str, str] = {
    "needed_skills": "Needed skills",
    "offered_skills": "Offered skills",
    "topics": "Topics",
}
_SPARK_PUBLISH_REQUIREMENT_LABELS: dict[str, str] = {
    "title": "a title",
    "description": "a description",
    "needed_skills": "at least one needed skill",
    "offered_skills": "at least one offered skill",
    "intent": "a valid collaboration intent",
    "community": "a valid community",
}
_PROFILE_PROTECTED_FIELD_MESSAGES: dict[str, str] = {
    "id": "Profile ids cannot be changed.",
    "moderation_state": "moderation_state is managed by the server and cannot be edited.",
    "created_at": "created_at cannot be changed.",
    "updated_at": "updated_at is managed by the server.",
    "last_active_at": "last_active_at is managed by the server.",
}
_SPARK_PROTECTED_FIELD_MESSAGES: dict[str, str] = {
    "id": "Spark ids are generated by the server.",
    "owner_id": "owner_id cannot be set; ownership is derived from the signed-in demo session.",
    "moderation_state": "moderation_state is managed by the server and cannot be edited.",
    "published_at": "published_at is managed by the server.",
    "created_at": "created_at cannot be changed.",
    "updated_at": "updated_at is managed by the server.",
}
_SPARK_CREATE_PROTECTED_FIELD_MESSAGES: dict[str, str] = {
    **_SPARK_PROTECTED_FIELD_MESSAGES,
    "status": "New Sparks always start as drafts. Use PATCH /api/sparks/{id} to publish or close this Spark.",
}


def _validation_error(field: str, message: str) -> ApiError:
    details = {"field": field} if field else None
    return ApiError(400, "validation_error", message, details)


def _ensure_only_fields(
    payload: Mapping[str, Any],
    allowed: tuple[str, ...],
    protected_messages: Mapping[str, str] | None = None,
) -> None:
    allowed_fields = set(allowed)
    hints = protected_messages or {}
    for field in payload:
        if field in allowed_fields:
            continue
        message = hints.get(field) or (
            f"Field {field!r} is not supported. "
            f"Allowed fields: {', '.join(allowed)}."
        )
        raise _validation_error(str(field), message)


def _clean_text(
    value: Any,
    *,
    field: str,
    label: str,
    max_length: int,
    required: bool,
    single_line: bool = False,
) -> str:
    if value is None:
        if required:
            raise _validation_error(field, f"{label} is required.")
        raise _validation_error(field, f"{label} must be text.")
    if not isinstance(value, str):
        raise _validation_error(field, f"{label} must be text.")
    cleaned = " ".join(value.split()) if single_line else value.strip()
    if required and not cleaned:
        raise _validation_error(field, f"{label} is required.")
    if len(cleaned) > max_length:
        raise _validation_error(
            field, f"{label} must be {max_length} characters or fewer."
        )
    return cleaned


def _clean_string_list(
    value: Any,
    *,
    field: str,
    label: str,
    allowed: tuple[str, ...] | None = None,
) -> list[str]:
    if not isinstance(value, list):
        raise _validation_error(field, f"{label} must be a list of text items.")
    if len(value) > LIST_FIELD_MAX_ITEMS:
        raise _validation_error(
            field,
            f"{label} can include at most {LIST_FIELD_MAX_ITEMS} items.",
        )
    cleaned_items: list[str] = []
    seen: set[str] = set()
    for item in value:
        if not isinstance(item, str):
            raise _validation_error(
                field, f"{label} must contain only text items."
            )
        cleaned = " ".join(item.split())
        if not cleaned:
            raise _validation_error(field, f"{label} items cannot be empty.")
        if len(cleaned) > LIST_ITEM_MAX_LENGTH:
            raise _validation_error(
                field,
                f"Each item in {label} must be {LIST_ITEM_MAX_LENGTH} characters or fewer.",
            )
        if allowed is not None and cleaned not in allowed:
            raise _validation_error(
                field,
                f"{label} includes an unsupported value: {cleaned!r}.",
            )
        key = cleaned.casefold()
        if key not in seen:
            seen.add(key)
            cleaned_items.append(cleaned)
    return cleaned_items


def _clean_enum(
    value: Any, *, field: str, label: str, allowed: tuple[str, ...]
) -> str:
    if value is None:
        raise _validation_error(field, f"{label} is required.")
    if not isinstance(value, str):
        raise _validation_error(field, f"{label} must be text.")
    cleaned = value.strip()
    if not cleaned:
        raise _validation_error(field, f"{label} is required.")
    if cleaned not in allowed:
        raise _validation_error(
            field, f"{label} must be one of: {', '.join(allowed)}."
        )
    return cleaned


def _validate_optional_filter(
    value: Any, *, field: str, label: str, allowed: tuple[str, ...]
) -> str | None:
    if value is None:
        return None
    if not isinstance(value, str) or value not in allowed:
        raise _validation_error(
            field, f"{label} filter must be one of: {', '.join(allowed)}."
        )
    return value


def _require_profile(session: Session, profile_id: str) -> Profile:
    profile = repository.get_profile(session, profile_id)
    if profile is None:
        raise ApiError(
            401,
            "authentication_required",
            "Your demo session is no longer valid. Choose a demo profile again.",
        )
    return profile


def get_authenticated_profile(session: Session, profile_id: str) -> dict[str, Any]:
    return serialize_profile(_require_profile(session, profile_id))


def update_authenticated_profile(
    session: Session,
    profile_id: str,
    payload: Mapping[str, Any],
    *,
    now_ms: int | None = None,
) -> dict[str, Any]:
    profile = _require_profile(session, profile_id)
    _ensure_only_fields(
        payload, PROFILE_EDITABLE_FIELDS, _PROFILE_PROTECTED_FIELD_MESSAGES
    )
    if not payload:
        raise _validation_error("", "Provide at least one profile field to update.")

    updates: dict[str, Any] = {}
    if "display_name" in payload:
        updates["display_name"] = _clean_text(
            payload["display_name"],
            field="display_name",
            label="Display name",
            max_length=PROFILE_DISPLAY_NAME_MAX_LENGTH,
            required=True,
            single_line=True,
        )
    if "bio" in payload:
        updates["bio"] = _clean_text(
            payload["bio"],
            field="bio",
            label="Bio",
            max_length=PROFILE_BIO_MAX_LENGTH,
            required=False,
        )
    if "goals" in payload:
        updates["goals"] = _clean_text(
            payload["goals"],
            field="goals",
            label="Goals",
            max_length=PROFILE_GOALS_MAX_LENGTH,
            required=False,
        )
    for field, label in (
        ("offered_skills", "Offered skills"),
        ("seeking_skills", "Seeking skills"),
        ("interests", "Interests"),
    ):
        if field in payload:
            updates[field] = json.dumps(
                _clean_string_list(payload[field], field=field, label=label),
                ensure_ascii=False,
            )
    for field, label, allowed in (
        ("intents", "Intents", INTENTS),
        ("communities", "Communities", COMMUNITIES),
    ):
        if field in payload:
            updates[field] = json.dumps(
                _clean_string_list(
                    payload[field], field=field, label=label, allowed=allowed
                ),
                ensure_ascii=False,
            )
    if "discoverable" in payload:
        discoverable = payload["discoverable"]
        if not isinstance(discoverable, bool):
            raise _validation_error("discoverable", "Discoverable must be true or false.")
        updates["discoverable"] = 1 if discoverable else 0

    timestamp = utc_now_ms() if now_ms is None else int(now_ms)
    updates["updated_at"] = timestamp
    updates["last_active_at"] = timestamp
    profile = repository.apply_profile_update(session, profile, updates)
    return serialize_profile(profile)


def _clean_spark_content_field(field: str, value: Any) -> Any:
    if field == "title":
        return _clean_text(
            value,
            field=field,
            label="Title",
            max_length=SPARK_TITLE_MAX_LENGTH,
            required=True,
            single_line=True,
        )
    if field == "description":
        return _clean_text(
            value,
            field=field,
            label="Description",
            max_length=SPARK_DESCRIPTION_MAX_LENGTH,
            required=True,
        )
    if field == "intent":
        return _clean_enum(value, field=field, label="Intent", allowed=INTENTS)
    if field == "community":
        return _clean_enum(
            value, field=field, label="Community", allowed=COMMUNITIES
        )
    return _clean_string_list(
        value, field=field, label=_SPARK_LIST_LABELS[field]
    )


def _validate_new_spark_fields(payload: Mapping[str, Any]) -> dict[str, Any]:
    values: dict[str, Any] = {}
    for field in ("title", "description", "intent", "community"):
        values[field] = _clean_spark_content_field(field, payload.get(field))
    for field in _SPARK_LIST_FIELDS:
        values[field] = _clean_spark_content_field(field, payload.get(field, []))
    return values


def _spark_state_values(spark: Spark) -> dict[str, Any]:
    return {
        "title": spark.title,
        "description": spark.description,
        "needed_skills": _decode_string_list(spark.needed_skills),
        "offered_skills": _decode_string_list(spark.offered_skills),
        "intent": spark.intent,
        "community": spark.community,
    }


def _spark_publish_missing(state: Mapping[str, Any]) -> list[str]:
    missing: list[str] = []
    title = state.get("title")
    if not isinstance(title, str) or not title.strip():
        missing.append("title")
    description = state.get("description")
    if not isinstance(description, str) or not description.strip():
        missing.append("description")
    needed = state.get("needed_skills")
    if not isinstance(needed, list) or not needed:
        missing.append("needed_skills")
    offered = state.get("offered_skills")
    if not isinstance(offered, list) or not offered:
        missing.append("offered_skills")
    if state.get("intent") not in INTENTS:
        missing.append("intent")
    if state.get("community") not in COMMUNITIES:
        missing.append("community")
    return missing


def create_spark(
    session: Session,
    owner_id: str,
    payload: Mapping[str, Any],
    *,
    now_ms: int | None = None,
) -> dict[str, Any]:
    _require_profile(session, owner_id)
    _ensure_only_fields(
        payload, SPARK_CONTENT_FIELDS, _SPARK_CREATE_PROTECTED_FIELD_MESSAGES
    )
    values = _validate_new_spark_fields(payload)
    timestamp = utc_now_ms() if now_ms is None else int(now_ms)
    row: dict[str, Any] = {
        "id": f"spark_{uuid4().hex}",
        "owner_id": owner_id,
        "status": "draft",
        "moderation_state": "allowed",
        "created_at": timestamp,
        "updated_at": timestamp,
        "published_at": None,
    }
    for field in SPARK_CONTENT_FIELDS:
        value = values[field]
        row[field] = (
            json.dumps(value, ensure_ascii=False)
            if field in _SPARK_LIST_FIELDS
            else value
        )
    spark = repository.create_spark(session, row)
    repository.touch_profile_activity(session, owner_id, timestamp)
    return serialize_spark(spark)


def update_spark(
    session: Session,
    actor_profile_id: str,
    spark_id: str,
    payload: Mapping[str, Any],
    *,
    now_ms: int | None = None,
) -> dict[str, Any]:
    _require_profile(session, actor_profile_id)
    spark = repository.get_spark(session, spark_id)
    if spark is None or spark.status == "deleted":
        raise ApiError(
            404, "spark_not_found", f"No Spark exists with id {spark_id!r}."
        )
    if spark.owner_id != actor_profile_id:
        raise ApiError(
            403,
            "spark_not_owner",
            "Only this Spark's owner can edit it or change its status.",
        )
    if spark.status == "closed":
        raise ApiError(
            409,
            "spark_closed",
            "Closed Sparks are kept for history and cannot be edited or reopened.",
        )
    _ensure_only_fields(payload, SPARK_PATCH_FIELDS, _SPARK_PROTECTED_FIELD_MESSAGES)
    if not payload:
        raise _validation_error(
            "", "Provide at least one Spark field or lifecycle status to update."
        )

    target_status = spark.status
    if "status" in payload:
        requested_status = payload["status"]
        if (
            not isinstance(requested_status, str)
            or requested_status not in SPARK_WRITABLE_STATUSES
        ):
            raise _validation_error(
                "status",
                f"Status must be one of: {', '.join(SPARK_WRITABLE_STATUSES)}. "
                "Deleting Sparks is not supported.",
            )
        if (
            requested_status != spark.status
            and (spark.status, requested_status) not in SPARK_STATUS_TRANSITIONS
        ):
            raise ApiError(
                409,
                "invalid_status_transition",
                f"A {spark.status} Spark cannot be changed to {requested_status}.",
            )
        target_status = requested_status

    normalized: dict[str, Any] = {}
    for field in SPARK_CONTENT_FIELDS:
        if field in payload:
            normalized[field] = _clean_spark_content_field(field, payload[field])

    if target_status == "published":
        final_state = _spark_state_values(spark)
        final_state.update(normalized)
        missing = _spark_publish_missing(final_state)
        if missing:
            labels = [_SPARK_PUBLISH_REQUIREMENT_LABELS[item] for item in missing]
            if len(labels) == 1:
                requirement_text = labels[0]
            elif len(labels) == 2:
                requirement_text = f"{labels[0]} and {labels[1]}"
            else:
                requirement_text = f"{', '.join(labels[:-1])}, and {labels[-1]}"
            raise ApiError(
                400,
                "spark_incomplete",
                f"This Spark is not ready to publish yet. It needs {requirement_text}.",
                {"missing": missing},
            )

    if not normalized and target_status == spark.status:
        return serialize_spark(spark)

    timestamp = utc_now_ms() if now_ms is None else int(now_ms)
    updates: dict[str, Any] = {}
    for field, value in normalized.items():
        updates[field] = (
            json.dumps(value, ensure_ascii=False)
            if field in _SPARK_LIST_FIELDS
            else value
        )
    if target_status != spark.status:
        updates["status"] = target_status
        if spark.status == "draft" and target_status == "published":
            updates["published_at"] = (
                spark.published_at if spark.published_at is not None else timestamp
            )
    updates["updated_at"] = timestamp
    spark = repository.apply_spark_update(session, spark, updates)
    repository.touch_profile_activity(session, actor_profile_id, timestamp)
    return serialize_spark(spark)


def list_published_sparks(
    session: Session, *, community: Any = None, intent: Any = None
) -> list[dict[str, Any]]:
    community_filter = _validate_optional_filter(
        community, field="community", label="Community", allowed=COMMUNITIES
    )
    intent_filter = _validate_optional_filter(
        intent, field="intent", label="Intent", allowed=INTENTS
    )
    sparks = repository.list_published_sparks(
        session, community=community_filter, intent=intent_filter
    )
    return [serialize_spark(spark) for spark in sparks]


def list_own_sparks(
    session: Session, owner_id: str, *, status: Any = None
) -> list[dict[str, Any]]:
    _require_profile(session, owner_id)
    status_filter = _validate_optional_filter(
        status, field="status", label="Status", allowed=SPARK_WRITABLE_STATUSES
    )
    sparks = repository.list_sparks_by_owner(
        session, owner_id, status=status_filter
    )
    return [serialize_spark(spark) for spark in sparks]


def get_spark_detail(
    session: Session, spark_id: str, *, viewer_id: str | None = None
) -> dict[str, Any]:
    spark = repository.get_spark(session, spark_id)
    if spark is None or spark.status == "deleted":
        raise ApiError(
            404, "spark_not_found", f"No Spark exists with id {spark_id!r}."
        )
    if spark.owner_id == viewer_id:
        return serialize_spark(spark)
    if spark.status == "published" and spark.moderation_state == "allowed":
        return serialize_spark(spark)
    raise ApiError(
        404, "spark_not_found", f"No Spark exists with id {spark_id!r}."
    )


def _read_fixture_list(path: Path, key: str) -> list[dict[str, Any]]:
    if not path.is_file():
        raise ValueError(f"Fixture file not found: {path}")
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise ValueError(f"Could not read fixture file {path}: {exc}") from exc
    if not isinstance(payload, dict) or not isinstance(payload.get(key), list):
        raise ValueError(f"Fixture file {path} must contain a '{key}' array.")
    rows: list[dict[str, Any]] = []
    for index, row in enumerate(payload[key]):
        if not isinstance(row, dict):
            raise ValueError(f"{path} {key}[{index}] must be an object.")
        rows.append(row)
    return rows


def _required_string(row: Mapping[str, Any], field: str, context: str) -> str:
    value = row.get(field)
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"{context}.{field} must be a non-empty string.")
    return value.strip()


def _optional_string(
    row: Mapping[str, Any], field: str, context: str, *, default: str = ""
) -> str:
    value = row.get(field, default)
    if not isinstance(value, str):
        raise ValueError(f"{context}.{field} must be a string.")
    return value.strip()


def _string_list(row: Mapping[str, Any], field: str, context: str) -> list[str]:
    value = row.get(field)
    if not isinstance(value, list):
        raise ValueError(f"{context}.{field} must be an array of non-empty strings.")
    result: list[str] = []
    for item in value:
        if not isinstance(item, str) or not item.strip():
            raise ValueError(f"{context}.{field} must contain only non-empty strings.")
        result.append(item.strip())
    return result


def _offset_ms(value: Any, field: str, context: str) -> int:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f"{context}.{field} must be a non-negative number of days.")
    if value < 0:
        raise ValueError(f"{context}.{field} must be a non-negative number of days.")
    return int(round(float(value) * DAY_MS))


def _required_offset_ms(row: Mapping[str, Any], field: str, context: str) -> int:
    if row.get(field) is None:
        raise ValueError(f"{context}.{field} is required.")
    return _offset_ms(row.get(field), field, context)


def _optional_offset_ms(
    row: Mapping[str, Any], field: str, context: str
) -> int | None:
    value = row.get(field)
    if value is None:
        return None
    return _offset_ms(value, field, context)


def _parse_profile_row(raw: Mapping[str, Any], index: int, now_ms: int) -> dict[str, Any]:
    context = f"profiles[{index}]"
    profile_id = _required_string(raw, "id", context)
    display_name = _required_string(raw, "display_name", context)
    offered_skills = _string_list(raw, "offered_skills", context)
    seeking_skills = _string_list(raw, "seeking_skills", context)
    interests = _string_list(raw, "interests", context)
    intents = _string_list(raw, "intents", context)
    communities = _string_list(raw, "communities", context)

    unknown_intents = sorted(set(intents) - set(INTENTS))
    if unknown_intents:
        raise ValueError(f"{context}.intents contains unsupported values: {unknown_intents}.")
    unknown_communities = sorted(set(communities) - set(COMMUNITIES))
    if unknown_communities:
        raise ValueError(
            f"{context}.communities contains unsupported values: {unknown_communities}."
        )

    discoverable = raw.get("discoverable", True)
    if not isinstance(discoverable, bool):
        raise ValueError(f"{context}.discoverable must be a boolean.")
    moderation_state = raw.get("moderation_state", "allowed")
    if moderation_state not in MODERATION_STATES:
        raise ValueError(f"{context}.moderation_state must be allowed or blocked.")

    created_offset = _optional_offset_ms(raw, "created_days_ago", context)
    if created_offset is None:
        created_offset = _offset_ms(30, "created_days_ago", context)
    active_offset = _optional_offset_ms(raw, "last_active_days_ago", context)
    if active_offset is None:
        active_offset = _offset_ms(1, "last_active_days_ago", context)

    created_at = now_ms - created_offset
    last_active_at = now_ms - active_offset
    updated_at = max(created_at, last_active_at)

    return {
        "id": profile_id,
        "display_name": display_name,
        "bio": _optional_string(raw, "bio", context),
        "offered_skills": json.dumps(offered_skills, ensure_ascii=False),
        "seeking_skills": json.dumps(seeking_skills, ensure_ascii=False),
        "interests": json.dumps(interests, ensure_ascii=False),
        "goals": _optional_string(raw, "goals", context),
        "intents": json.dumps(intents, ensure_ascii=False),
        "communities": json.dumps(communities, ensure_ascii=False),
        "discoverable": 1 if discoverable else 0,
        "moderation_state": moderation_state,
        "created_at": created_at,
        "updated_at": updated_at,
        "last_active_at": last_active_at,
    }


def _parse_spark_row(raw: Mapping[str, Any], index: int, now_ms: int) -> dict[str, Any]:
    context = f"sparks[{index}]"
    spark_id = _required_string(raw, "id", context)
    owner_id = _required_string(raw, "owner_id", context)
    title = _required_string(raw, "title", context)
    description = _required_string(raw, "description", context)
    needed_skills = _string_list(raw, "needed_skills", context)
    offered_skills = _string_list(raw, "offered_skills", context)
    topics = _string_list(raw, "topics", context)
    intent = _required_string(raw, "intent", context)
    if intent not in INTENTS:
        raise ValueError(f"{context}.intent {intent!r} is not supported.")
    community = _required_string(raw, "community", context)
    if community not in COMMUNITIES:
        raise ValueError(f"{context}.community {community!r} is not supported.")
    status = _required_string(raw, "status", context)
    if status not in SPARK_STATUSES:
        raise ValueError(f"{context}.status {status!r} is not supported.")
    moderation_state = raw.get("moderation_state", "allowed")
    if moderation_state not in MODERATION_STATES:
        raise ValueError(f"{context}.moderation_state must be allowed or blocked.")

    created_offset = _optional_offset_ms(raw, "created_days_ago", context)
    if created_offset is None:
        created_offset = _offset_ms(1, "created_days_ago", context)
    published_offset = _optional_offset_ms(raw, "published_days_ago", context)
    updated_offset = _optional_offset_ms(raw, "updated_days_ago", context)
    if updated_offset is None:
        updated_offset = published_offset if published_offset is not None else created_offset

    created_at = now_ms - created_offset
    published_at = now_ms - published_offset if published_offset is not None else None
    if published_at is not None and published_at < created_at:
        raise ValueError(f"{context} cannot be published before it was created.")
    if status == "published" and published_at is None:
        raise ValueError(f"{context} is published but has no published_days_ago.")
    updated_at = now_ms - updated_offset
    updated_at = max(updated_at, created_at, published_at or created_at)

    return {
        "id": spark_id,
        "owner_id": owner_id,
        "title": title,
        "description": description,
        "needed_skills": json.dumps(needed_skills, ensure_ascii=False),
        "offered_skills": json.dumps(offered_skills, ensure_ascii=False),
        "topics": json.dumps(topics, ensure_ascii=False),
        "intent": intent,
        "community": community,
        "status": status,
        "moderation_state": moderation_state,
        "created_at": created_at,
        "updated_at": updated_at,
        "published_at": published_at,
    }


def _ensure_unique_ids(rows: list[dict[str, Any]], kind: str) -> None:
    ids = [row["id"] for row in rows]
    if len(set(ids)) != len(ids):
        raise ValueError(f"Fixture {kind} contain duplicate ids.")


def seed_demo_data(
    session: Session,
    fixtures_dir: Path,
    *,
    now_ms: int | None = None,
) -> SeedSummary:
    """Insert missing demo records without overwriting existing rows.

    Deterministic fixture ids make seeding repeatable. Existing seeded rows and
    user-created records are left untouched; remove the local database only when
    an explicit demo reset is wanted.
    """

    timestamp = utc_now_ms() if now_ms is None else int(now_ms)
    fixtures_dir = Path(fixtures_dir)
    profiles_raw = _read_fixture_list(fixtures_dir / "profiles.json", "profiles")
    sparks_raw = _read_fixture_list(fixtures_dir / "sparks.json", "sparks")

    profile_rows = [
        _parse_profile_row(row, index, timestamp)
        for index, row in enumerate(profiles_raw)
    ]
    spark_rows = [
        _parse_spark_row(row, index, timestamp)
        for index, row in enumerate(sparks_raw)
    ]
    _ensure_unique_ids(profile_rows, "profiles")
    _ensure_unique_ids(spark_rows, "sparks")

    known_profile_ids = {row["id"] for row in profile_rows}
    for index, row in enumerate(spark_rows):
        if row["owner_id"] not in known_profile_ids:
            raise ValueError(
                f"sparks[{index}].owner_id {row['owner_id']!r} is not in profiles.json."
            )

    profiles_inserted = repository.insert_profiles_if_missing(session, profile_rows)
    sparks_inserted = repository.insert_sparks_if_missing(session, spark_rows)
    total_profiles = repository.count_profiles(session)
    total_sparks = repository.count_sparks(session)

    return SeedSummary(
        profiles_inserted=profiles_inserted,
        profiles_skipped=len(profile_rows) - profiles_inserted,
        sparks_inserted=sparks_inserted,
        sparks_skipped=len(spark_rows) - sparks_inserted,
        total_profiles=total_profiles,
        total_sparks=total_sparks,
    )


def _embedding_coverage(
    session: Session,
    entity_kind: Literal["profile", "spark"],
    total: int,
    active_version_id: str | None,
) -> dict[str, int]:
    if active_version_id is None:
        return {
            "total": total,
            "ready": 0,
            "pending": 0,
            "failed": 0,
            "missing": total,
        }
    counts = repository.get_embedding_status_counts(session, active_version_id, entity_kind)
    ready = counts.get("ready", 0)
    pending = counts.get("pending", 0)
    failed = counts.get("failed", 0)
    return {
        "total": total,
        "ready": ready,
        "pending": pending,
        "failed": failed,
        "missing": max(total - ready - pending - failed, 0),
    }


def serialize_recommendation_page(
    session: Session, page: RecommendationPage
) -> dict[str, Any]:
    """Serialize a RecommendationPage with hydrated target entities."""

    items = []
    for rec in page.items:
        target_data: dict[str, Any] | None = None
        if rec.target.kind == "profile":
            profile = repository.get_profile(session, rec.target.id)
            if profile is not None:
                target_data = serialize_profile(profile)
        elif rec.target.kind == "spark":
            spark = repository.get_spark(session, rec.target.id)
            if spark is not None:
                target_data = serialize_spark(spark)

        items.append(
            {
                "target": target_data,
                "target_ref": {"kind": rec.target.kind, "id": rec.target.id},
                "compatibility_score": rec.compatibility_score,
                "components": {
                    k: {
                        "value": v.value,
                        "available": v.available,
                        "evidence": list(v.evidence),
                        "note": v.note,
                    }
                    for k, v in rec.components.items()
                },
                "reasons": list(rec.reasons),
                "retrieval_sources": list(rec.retrieval_sources),
                "base_compatibility_score": rec.base_compatibility_score,
                "llm_adjustment": rec.llm_adjustment,
                "llm_assessment": rec.llm_assessment,
                "llm_status": rec.llm_status,
            }
        )
    return {
        "request_id": page.request_id,
        "matching_mode": page.matching_mode,
        "ranking_mode": page.ranking_mode,
        "embedding_version_id": page.embedding_version_id,
        "ranking_version": page.ranking_version,
        "items": items,
        "warnings": list(page.warnings),
        "metadata": dict(page.metadata or {}),
    }


def build_health_snapshot(
    database: Database, settings: Settings | None = None
) -> dict[str, Any]:
    """Return truthful foundation status without claiming vector search is ready."""

    with database.session() as session:
        schema_version = read_schema_version(session)
        profile_count = repository.count_profiles(session)
        spark_count = repository.count_sparks(session)
        published_spark_count = repository.count_published_sparks(session)
        spark_status_counts = repository.count_sparks_by_status(session)
        active_version = repository.get_active_embedding_version(session)
        active_version_id = active_version.id if active_version is not None else None
        coverage = {
            "profiles": _embedding_coverage(
                session, "profile", profile_count, active_version_id
            ),
            "sparks": _embedding_coverage(
                session, "spark", spark_count, active_version_id
            ),
        }

    prepared = False
    if settings is not None and embeddings.is_model_prepared(settings.model_cache_dir):
        prepared = True

    encoder_status = {
        "status": "ok" if prepared else "not_prepared",
        "prepared": prepared,
        "model_id": EMBEDDING_MODEL_ID,
        "dimensions": EMBEDDING_DIMENSIONS,
        "message": "Local encoder is ready." if prepared else "Model is not prepared.",
    }
    vector_search_status = {"status": "ok" if prepared else "not_implemented"}

    return {
        "status": "ok",
        "service": "vibesort-api",
        "database": {
            "status": "ok",
            "schema_version": schema_version,
            "profiles": profile_count,
            "sparks": spark_count,
            "published_sparks": published_spark_count,
            "spark_status_counts": spark_status_counts,
        },
        "encoder": encoder_status,
        "vector_search": vector_search_status,
        "active_embedding_version_id": active_version_id,
        "embedding_coverage": coverage,
    }


def serialize_message(message: Message) -> dict[str, Any]:
    return {
        "id": message.id,
        "conversation_id": message.conversation_id,
        "sender_id": message.sender_id,
        "body": message.body,
        "created_at": message.created_at,
        "read_at": message.read_at,
    }


def verify_conversation_participant(session: Session, conversation_id: str, user_id: str) -> Conversation:
    conv = repository.get_conversation(session, conversation_id)
    if conv is None:
        raise ApiError(404, "conversation_not_found", "Conversation not found.")
    if conv.participant_one_id != user_id and conv.participant_two_id != user_id:
        raise ApiError(403, "conversation_forbidden", "You do not belong to this conversation.")
    return conv


def serialize_conversation_workspace(
    session: Session, conversation_id: str
) -> dict[str, Any] | None:
    workspace = repository.get_workspace_by_conversation(session, conversation_id)
    if workspace is None:
        return None
    return {
        "id": workspace.id,
        "name": workspace.name,
        "status": workspace.status,
        "updated_at": workspace.updated_at,
    }


def list_user_conversations(session: Session, user_id: str) -> list[dict[str, Any]]:
    convs = repository.list_conversations_for_profile(session, user_id)
    results = []
    for conv in convs:
        other_id = conv.participant_two_id if conv.participant_one_id == user_id else conv.participant_one_id
        other_profile = repository.get_profile(session, other_id)
        other_serialized = serialize_profile(other_profile) if other_profile else None
        latest_msg = repository.get_latest_message_for_conversation(session, conv.id)
        unread_count = repository.count_unread_messages_for_conversation(session, conv.id, user_id)
        results.append({
            "id": conv.id,
            "other_participant": other_serialized,
            "latest_message": serialize_message(latest_msg) if latest_msg else None,
            "unread_count": unread_count,
            "workspace": serialize_conversation_workspace(session, conv.id),
            "created_at": conv.created_at,
            "updated_at": conv.updated_at,
            "last_message_at": conv.last_message_at,
        })
    return results


def start_or_get_conversation(session: Session, user_id: str, recipient_id: str) -> dict[str, Any]:
    if not isinstance(recipient_id, str) or not recipient_id.strip():
        raise ApiError(400, "invalid_recipient", "recipient_id is required.")
    recipient_id = recipient_id.strip()
    if recipient_id == user_id:
        raise ApiError(400, "invalid_recipient", "Cannot start a conversation with yourself.")
    recipient = repository.get_profile(session, recipient_id)
    if recipient is None or recipient.moderation_state == "blocked":
        raise ApiError(404, "recipient_not_found", "Recipient profile not found.")

    conv = repository.find_conversation_between(session, user_id, recipient_id)
    now_ms = utc_now_ms()
    if conv is None:
        p1, p2 = sorted([user_id, recipient_id])
        conv_id = str(uuid4())
        conv = repository.create_conversation(
            session,
            {
                "id": conv_id,
                "participant_one_id": p1,
                "participant_two_id": p2,
                "created_at": now_ms,
                "updated_at": now_ms,
                "last_message_at": None,
            },
        )
    other_serialized = serialize_profile(recipient)
    unread_count = repository.count_unread_messages_for_conversation(session, conv.id, user_id)
    latest_msg = repository.get_latest_message_for_conversation(session, conv.id)
    return {
        "id": conv.id,
        "other_participant": other_serialized,
        "latest_message": serialize_message(latest_msg) if latest_msg else None,
        "unread_count": unread_count,
        "workspace": serialize_conversation_workspace(session, conv.id),
        "created_at": conv.created_at,
        "updated_at": conv.updated_at,
        "last_message_at": conv.last_message_at,
    }


def get_conversation_detail(session: Session, user_id: str, conversation_id: str) -> dict[str, Any]:
    conv = verify_conversation_participant(session, conversation_id, user_id)
    other_id = conv.participant_two_id if conv.participant_one_id == user_id else conv.participant_one_id
    other_profile = repository.get_profile(session, other_id)
    other_serialized = serialize_profile(other_profile) if other_profile else None
    latest_msg = repository.get_latest_message_for_conversation(session, conv.id)
    unread_count = repository.count_unread_messages_for_conversation(session, conv.id, user_id)
    return {
        "id": conv.id,
        "other_participant": other_serialized,
        "latest_message": serialize_message(latest_msg) if latest_msg else None,
        "unread_count": unread_count,
        "workspace": serialize_conversation_workspace(session, conv.id),
        "created_at": conv.created_at,
        "updated_at": conv.updated_at,
        "last_message_at": conv.last_message_at,
    }


def list_conversation_messages(
    session: Session,
    user_id: str,
    conversation_id: str,
    *,
    limit: int = 50,
    before_created_at: int | None = None,
    before_id: str | None = None,
) -> dict[str, Any]:
    verify_conversation_participant(session, conversation_id, user_id)
    if limit < 1 or limit > 100:
        raise ApiError(400, "invalid_limit", "limit must be between 1 and 100.")
    messages = repository.list_messages_for_conversation(
        session,
        conversation_id,
        limit=limit,
        before_created_at=before_created_at,
        before_id=before_id,
    )
    serialized = [serialize_message(m) for m in messages]
    has_more = len(messages) == limit
    next_cursor = None
    if has_more and messages:
        oldest = messages[0]
        next_cursor = {"before_created_at": oldest.created_at, "before_id": oldest.id}
    return {
        "messages": serialized,
        "count": len(serialized),
        "has_more": has_more,
        "next_cursor": next_cursor,
    }


def send_message(
    session: Session, user_id: str, conversation_id: str, body: Any
) -> dict[str, Any]:
    conv = verify_conversation_participant(session, conversation_id, user_id)
    if not isinstance(body, str):
        raise ApiError(400, "invalid_message", "body must be a string.")
    cleaned = body.strip()
    if not cleaned:
        raise ApiError(400, "empty_message", "Message body must not be empty.")
    if len(cleaned) > 5000:
        raise ApiError(400, "message_too_long", "Message body exceeds maximum length of 5000 characters.")

    now_ms = utc_now_ms()
    msg_id = str(uuid4())
    msg = repository.create_message(
        session,
        {
            "id": msg_id,
            "conversation_id": conv.id,
            "sender_id": user_id,
            "body": cleaned,
            "created_at": now_ms,
            "read_at": None,
        },
    )
    conv.updated_at = now_ms
    conv.last_message_at = now_ms
    session.flush()
    touch_profile_activity(session, user_id, now_ms)
    return serialize_message(msg)


def touch_profile_activity(session: Session, profile_id: str, now_ms: int) -> None:
    repository.touch_profile_activity(session, profile_id, now_ms)


def mark_conversation_read(
    session: Session, user_id: str, conversation_id: str
) -> dict[str, Any]:
    conv = verify_conversation_participant(session, conversation_id, user_id)
    now_ms = utc_now_ms()
    count = repository.mark_messages_read(session, conv.id, user_id, now_ms)
    return {
        "conversation_id": conv.id,
        "read_count": count,
        "unread_count": 0,
    }


def get_user_unread_summary(session: Session, user_id: str) -> dict[str, Any]:
    total_unread = repository.count_total_unread_for_user(session, user_id)
    return {"unread_count": total_unread}


# ---------------------------------------------------------------------------
# Day 5: Collaboration Workspaces
# ---------------------------------------------------------------------------

_WORKSPACE_STATUS_ALIASES: dict[str, str] = {"active": "active", "completed": "completed"}
_WORKSPACE_TASK_STATUS_ALIASES: dict[str, str] = {
    "todo": "todo",
    "to do": "todo",
    "in progress": "in_progress",
    "in_progress": "in_progress",
    "done": "done",
}
_WORKSPACE_TASK_PRIORITY_ALIASES: dict[str, str] = {
    "low": "low",
    "medium": "medium",
    "high": "high",
}
_WORKSPACE_CONTENT_FIELDS: tuple[str, ...] = ("name", "description", "objective")
_WORKSPACE_TASK_WRITABLE_FIELDS: tuple[str, ...] = (
    "title",
    "description",
    "status",
    "priority",
    "assigned_to",
)
_WORKSPACE_PROTECTED_FIELD_MESSAGES: dict[str, str] = {
    "id": "Workspace ids are generated by the server.",
    "created_by": "created_by is derived from the signed-in demo session.",
    "conversation_id": "A workspace's conversation cannot be changed.",
    "created_at": "created_at cannot be changed.",
    "updated_at": "updated_at is managed by the server.",
    "members": "Workspace members are created automatically from the conversation.",
    "role": "Workspace roles cannot be set through this endpoint.",
}
_WORKSPACE_CREATE_PROTECTED_FIELD_MESSAGES: dict[str, str] = {
    **_WORKSPACE_PROTECTED_FIELD_MESSAGES,
    "status": "New workspaces always start as active.",
}
_WORKSPACE_TASK_PROTECTED_FIELD_MESSAGES: dict[str, str] = {
    "id": "Task ids are generated by the server.",
    "workspace_id": "Task workspace cannot be changed.",
    "created_by": "created_by is derived from the signed-in demo session.",
    "created_at": "created_at cannot be changed.",
    "updated_at": "updated_at is managed by the server.",
    "completed_at": "completed_at is managed by the server based on task status.",
}
_WORKSPACE_NOTE_PROTECTED_FIELD_MESSAGES: dict[str, str] = {
    "id": "Note ids are generated by the server.",
    "workspace_id": "Note workspace cannot be changed.",
    "created_by": "created_by is derived from the signed-in demo session.",
    "created_at": "created_at cannot be changed.",
    "updated_at": "updated_at is managed by the server.",
}
_WORKSPACE_RESOURCE_PROTECTED_FIELD_MESSAGES: dict[str, str] = {
    "id": "Resource ids are generated by the server.",
    "workspace_id": "Resource workspace cannot be changed.",
    "added_by": "added_by is derived from the signed-in demo session.",
    "created_at": "created_at cannot be changed.",
}


def _normalize_workspace_enum(
    value: Any,
    *,
    field: str,
    label: str,
    aliases: Mapping[str, str],
    allowed: tuple[str, ...],
    labels: Mapping[str, str],
) -> str:
    if value is None:
        raise _validation_error(field, f"{label} is required.")
    if not isinstance(value, str):
        raise _validation_error(field, f"{label} must be text.")
    key = " ".join(value.strip().split()).lower().replace("-", " ").replace("_", " ")
    canonical = aliases.get(key)
    if canonical is None or canonical not in allowed:
        choices = ", ".join(labels.get(item, item) for item in allowed)
        raise _validation_error(field, f"{label} must be one of: {choices}.")
    return canonical


def _clean_workspace_status(value: Any) -> str:
    return _normalize_workspace_enum(
        value,
        field="status",
        label="Workspace status",
        aliases=_WORKSPACE_STATUS_ALIASES,
        allowed=WORKSPACE_STATUSES,
        labels=WORKSPACE_STATUS_LABELS,
    )


def _clean_task_status(value: Any) -> str:
    return _normalize_workspace_enum(
        value,
        field="status",
        label="Task status",
        aliases=_WORKSPACE_TASK_STATUS_ALIASES,
        allowed=WORKSPACE_TASK_STATUSES,
        labels=WORKSPACE_TASK_STATUS_LABELS,
    )


def _clean_task_priority(value: Any) -> str:
    return _normalize_workspace_enum(
        value,
        field="priority",
        label="Task priority",
        aliases=_WORKSPACE_TASK_PRIORITY_ALIASES,
        allowed=WORKSPACE_TASK_PRIORITIES,
        labels=WORKSPACE_TASK_PRIORITY_LABELS,
    )


def _require_workspace_member(
    session: Session, workspace_id: str, user_id: str
) -> tuple[Workspace, WorkspaceMember]:
    _require_profile(session, user_id)
    workspace = repository.get_workspace(session, workspace_id)
    if workspace is None:
        raise ApiError(
            404,
            "workspace_not_found",
            f"No workspace exists with id {workspace_id!r}.",
        )
    member = repository.get_workspace_member(session, workspace.id, user_id)
    if member is None:
        raise ApiError(
            403,
            "workspace_forbidden",
            "You do not belong to this workspace.",
        )
    return workspace, member


def _require_active_workspace(workspace: Workspace) -> None:
    if workspace.status == "completed":
        raise ApiError(
            409,
            "workspace_completed",
            "Completed workspaces are read-only. The owner must reopen this workspace before changes can be made.",
        )


def _workspace_task_counts(session: Session, workspace_id: str) -> dict[str, int]:
    raw = repository.count_workspace_tasks_by_status(session, workspace_id)
    counts = {"total": 0, "todo": 0, "in_progress": 0, "done": 0}
    for status in WORKSPACE_TASK_STATUSES:
        counts[status] = int(raw.get(status, 0))
    counts["total"] = sum(counts[status] for status in WORKSPACE_TASK_STATUSES)
    return counts


def _workspace_progress_percent(counts: Mapping[str, int]) -> int:
    total = int(counts.get("total", 0))
    if total <= 0:
        return 0
    return int(round((int(counts.get("done", 0)) / total) * 100))


def serialize_workspace_activity(
    session: Session, activity: WorkspaceActivity
) -> dict[str, Any]:
    actor = repository.get_profile(session, activity.actor_id)
    return {
        "id": activity.id,
        "workspace_id": activity.workspace_id,
        "actor_id": activity.actor_id,
        "actor": serialize_profile(actor) if actor is not None else None,
        "activity_type": activity.activity_type,
        "description": activity.description,
        "created_at": activity.created_at,
    }


def serialize_workspace_member(
    session: Session, member: WorkspaceMember
) -> dict[str, Any]:
    profile = repository.get_profile(session, member.user_id)
    return {
        "id": member.id,
        "workspace_id": member.workspace_id,
        "user_id": member.user_id,
        "role": member.role,
        "joined_at": member.joined_at,
        "profile": serialize_profile(profile) if profile is not None else None,
    }


def serialize_workspace_task(session: Session, task: WorkspaceTask) -> dict[str, Any]:
    assignee = (
        repository.get_profile(session, task.assigned_to)
        if task.assigned_to is not None
        else None
    )
    creator = repository.get_profile(session, task.created_by)
    return {
        "id": task.id,
        "workspace_id": task.workspace_id,
        "title": task.title,
        "description": task.description,
        "status": task.status,
        "priority": task.priority,
        "assigned_to": task.assigned_to,
        "assigned_to_profile": serialize_profile(assignee) if assignee is not None else None,
        "created_by": task.created_by,
        "created_by_profile": serialize_profile(creator) if creator is not None else None,
        "created_at": task.created_at,
        "updated_at": task.updated_at,
        "completed_at": task.completed_at,
    }


def serialize_workspace_note(session: Session, note: WorkspaceNote) -> dict[str, Any]:
    creator = repository.get_profile(session, note.created_by)
    return {
        "id": note.id,
        "workspace_id": note.workspace_id,
        "content": note.content,
        "created_by": note.created_by,
        "created_by_profile": serialize_profile(creator) if creator is not None else None,
        "created_at": note.created_at,
        "updated_at": note.updated_at,
    }


def serialize_workspace_resource(
    session: Session, resource: WorkspaceResource
) -> dict[str, Any]:
    adder = repository.get_profile(session, resource.added_by)
    return {
        "id": resource.id,
        "workspace_id": resource.workspace_id,
        "title": resource.title,
        "url": resource.url,
        "description": resource.description,
        "added_by": resource.added_by,
        "added_by_profile": serialize_profile(adder) if adder is not None else None,
        "created_at": resource.created_at,
    }


def serialize_workspace_summary(
    session: Session,
    workspace: Workspace,
    user_id: str,
    member: WorkspaceMember | None = None,
) -> dict[str, Any]:
    member_row = member or repository.get_workspace_member(session, workspace.id, user_id)
    conversation = repository.get_conversation(session, workspace.conversation_id)
    other_profile: Profile | None = None
    if conversation is not None:
        other_id = (
            conversation.participant_two_id
            if conversation.participant_one_id == user_id
            else conversation.participant_one_id
        )
        other_profile = repository.get_profile(session, other_id)
    counts = _workspace_task_counts(session, workspace.id)
    latest_activity = repository.get_latest_workspace_activity(session, workspace.id)
    return {
        "id": workspace.id,
        "name": workspace.name,
        "description": workspace.description,
        "objective": workspace.objective,
        "status": workspace.status,
        "created_by": workspace.created_by,
        "conversation_id": workspace.conversation_id,
        "created_at": workspace.created_at,
        "updated_at": workspace.updated_at,
        "role": member_row.role if member_row is not None else None,
        "other_participant": (
            serialize_profile(other_profile) if other_profile is not None else None
        ),
        "task_counts": counts,
        "progress_percent": _workspace_progress_percent(counts),
        "latest_activity": (
            serialize_workspace_activity(session, latest_activity)
            if latest_activity is not None
            else None
        ),
    }


def serialize_workspace_detail(
    session: Session,
    workspace: Workspace,
    user_id: str,
    member: WorkspaceMember | None = None,
) -> dict[str, Any]:
    summary = serialize_workspace_summary(session, workspace, user_id, member)
    members = [
        serialize_workspace_member(session, item)
        for item in repository.list_workspace_members(session, workspace.id)
    ]
    recent = [
        serialize_workspace_activity(session, item)
        for item in repository.list_workspace_activity(session, workspace.id, limit=10)
    ]
    return {
        **summary,
        "members": members,
        "recent_activity": recent,
    }


def _record_workspace_activity(
    session: Session,
    workspace: Workspace,
    actor_id: str,
    activity_type: str,
    description: str,
    at_ms: int,
) -> WorkspaceActivity:
    activity = repository.create_workspace_activity(
        session,
        {
            "id": f"wact_{uuid4().hex}",
            "workspace_id": workspace.id,
            "actor_id": actor_id,
            "activity_type": activity_type,
            "description": description,
            "created_at": at_ms,
        },
    )
    repository.touch_workspace(session, workspace, at_ms)
    return activity


def _clean_task_assignee(
    session: Session, workspace_id: str, value: Any
) -> str | None:
    if value is None:
        return None
    if not isinstance(value, str) or not value.strip():
        raise _validation_error(
            "assigned_to",
            "Assigned user must be a workspace member's profile id or null.",
        )
    candidate = value.strip()
    if repository.get_workspace_member(session, workspace_id, candidate) is None:
        raise _validation_error(
            "assigned_to", "Assigned user must be a member of this workspace."
        )
    return candidate


def _clean_resource_url(value: Any) -> str:
    if value is None:
        raise _validation_error("url", "URL is required.")
    if not isinstance(value, str):
        raise _validation_error("url", "URL must be text.")
    cleaned = value.strip()
    if not cleaned:
        raise _validation_error("url", "URL is required.")
    if len(cleaned) > WORKSPACE_RESOURCE_URL_MAX_LENGTH:
        raise _validation_error(
            "url",
            f"URL must be {WORKSPACE_RESOURCE_URL_MAX_LENGTH} characters or fewer.",
        )
    if any(character.isspace() or ord(character) < 32 for character in cleaned):
        raise _validation_error(
            "url", "URL must be a valid http:// or https:// link without spaces."
        )
    try:
        parsed = urlparse(cleaned)
        hostname = parsed.hostname
        _ = parsed.port
    except ValueError as exc:
        raise _validation_error("url", "URL must be a valid http:// or https:// link.") from exc
    if parsed.scheme.lower() not in ("http", "https") or not parsed.netloc:
        raise _validation_error(
            "url", "URL must start with http:// or https:// and include a host."
        )
    if not hostname or ("." not in hostname and hostname != "localhost"):
        raise _validation_error("url", "URL must include a valid host name.")
    if parsed.username is not None or parsed.password is not None:
        raise _validation_error("url", "URL must not include a username or password.")
    return cleaned


def create_workspace(
    session: Session,
    user_id: str,
    payload: Mapping[str, Any],
    *,
    now_ms: int | None = None,
) -> dict[str, Any]:
    actor = _require_profile(session, user_id)
    _ensure_only_fields(
        payload,
        ("conversation_id", "name", "description", "objective"),
        _WORKSPACE_CREATE_PROTECTED_FIELD_MESSAGES,
    )
    conversation_id = payload.get("conversation_id")
    if not isinstance(conversation_id, str) or not conversation_id.strip():
        raise _validation_error("conversation_id", "Conversation id is required.")
    conversation = verify_conversation_participant(
        session, conversation_id.strip(), user_id
    )
    existing = repository.get_workspace_by_conversation(session, conversation.id)
    if existing is not None:
        raise ApiError(
            409,
            "workspace_exists",
            "A workspace already exists for this conversation.",
            {"workspace_id": existing.id},
        )

    name = _clean_text(
        payload.get("name"),
        field="name",
        label="Workspace name",
        max_length=WORKSPACE_NAME_MAX_LENGTH,
        required=True,
        single_line=True,
    )
    description = _clean_text(
        payload.get("description", ""),
        field="description",
        label="Description",
        max_length=WORKSPACE_DESCRIPTION_MAX_LENGTH,
        required=False,
    )
    objective = _clean_text(
        payload.get("objective", ""),
        field="objective",
        label="Shared objective",
        max_length=WORKSPACE_OBJECTIVE_MAX_LENGTH,
        required=False,
    )
    timestamp = utc_now_ms() if now_ms is None else int(now_ms)
    try:
        workspace = repository.create_workspace(
            session,
            {
                "id": f"ws_{uuid4().hex}",
                "name": name,
                "description": description,
                "objective": objective,
                "status": "active",
                "created_by": user_id,
                "conversation_id": conversation.id,
                "created_at": timestamp,
                "updated_at": timestamp,
            },
        )
    except IntegrityError as exc:
        session.rollback()
        existing = repository.get_workspace_by_conversation(session, conversation.id)
        raise ApiError(
            409,
            "workspace_exists",
            "A workspace already exists for this conversation.",
            {"workspace_id": existing.id} if existing is not None else None,
        ) from exc

    participant_ids = (
        conversation.participant_one_id,
        conversation.participant_two_id,
    )
    for participant_id in participant_ids:
        repository.create_workspace_member(
            session,
            {
                "id": f"wsm_{uuid4().hex}",
                "workspace_id": workspace.id,
                "user_id": participant_id,
                "role": "owner" if participant_id == user_id else "member",
                "joined_at": timestamp,
            },
        )

    _record_workspace_activity(
        session,
        workspace,
        user_id,
        "workspace_created",
        f"{actor.display_name} created the workspace.",
        timestamp,
    )
    repository.touch_profile_activity(session, user_id, timestamp)
    return serialize_workspace_detail(session, workspace, user_id)


def list_user_workspaces(session: Session, user_id: str) -> list[dict[str, Any]]:
    _require_profile(session, user_id)
    workspaces = repository.list_workspaces_for_user(session, user_id)
    return [
        serialize_workspace_summary(session, workspace, user_id)
        for workspace in workspaces
    ]


def get_workspace_detail(
    session: Session, user_id: str, workspace_id: str
) -> dict[str, Any]:
    workspace, member = _require_workspace_member(session, workspace_id, user_id)
    return serialize_workspace_detail(session, workspace, user_id, member)


def get_conversation_workspace(
    session: Session, user_id: str, conversation_id: str
) -> dict[str, Any]:
    verify_conversation_participant(session, conversation_id, user_id)
    workspace = repository.get_workspace_by_conversation(session, conversation_id)
    if workspace is None:
        return {"workspace": None}
    member = repository.get_workspace_member(session, workspace.id, user_id)
    return {"workspace": serialize_workspace_summary(session, workspace, user_id, member)}


def update_workspace(
    session: Session,
    user_id: str,
    workspace_id: str,
    payload: Mapping[str, Any],
    *,
    now_ms: int | None = None,
) -> dict[str, Any]:
    workspace, member = _require_workspace_member(session, workspace_id, user_id)
    actor = _require_profile(session, user_id)
    _ensure_only_fields(
        payload,
        ("name", "description", "objective", "status"),
        _WORKSPACE_PROTECTED_FIELD_MESSAGES,
    )
    if not payload:
        raise _validation_error(
            "", "Provide at least one workspace field or status to update."
        )

    requested_status: str | None = None
    if "status" in payload:
        requested_status = _clean_workspace_status(payload["status"])
        if member.role != "owner":
            raise ApiError(
                403,
                "owner_required",
                "Only the workspace owner can complete or reopen this workspace.",
            )

    timestamp = utc_now_ms() if now_ms is None else int(now_ms)

    if workspace.status == "completed":
        content_fields_present = any(
            field in payload for field in _WORKSPACE_CONTENT_FIELDS
        )
        if requested_status == "active" and not content_fields_present:
            repository.apply_workspace_update(
                session, workspace, {"status": "active", "updated_at": timestamp}
            )
            _record_workspace_activity(
                session,
                workspace,
                user_id,
                "workspace_reopened",
                f"{actor.display_name} reopened the workspace.",
                timestamp,
            )
            repository.touch_profile_activity(session, user_id, timestamp)
            return serialize_workspace_detail(session, workspace, user_id, member)
        if requested_status == "completed":
            raise ApiError(
                409,
                "invalid_workspace_transition",
                "This workspace is already completed.",
            )
        raise ApiError(
            409,
            "workspace_completed",
            "Completed workspaces are read-only. Reopen the workspace before making changes.",
        )

    normalized: dict[str, Any] = {}
    if "name" in payload:
        normalized["name"] = _clean_text(
            payload["name"],
            field="name",
            label="Workspace name",
            max_length=WORKSPACE_NAME_MAX_LENGTH,
            required=True,
            single_line=True,
        )
    if "description" in payload:
        normalized["description"] = _clean_text(
            payload["description"],
            field="description",
            label="Description",
            max_length=WORKSPACE_DESCRIPTION_MAX_LENGTH,
            required=False,
        )
    if "objective" in payload:
        normalized["objective"] = _clean_text(
            payload["objective"],
            field="objective",
            label="Shared objective",
            max_length=WORKSPACE_OBJECTIVE_MAX_LENGTH,
            required=False,
        )

    updates: dict[str, Any] = {
        field: value
        for field, value in normalized.items()
        if getattr(workspace, field) != value
    }
    completion_requested = requested_status == "completed"
    if not updates and not completion_requested:
        return serialize_workspace_detail(session, workspace, user_id, member)

    if completion_requested:
        updates["status"] = "completed"
    updates["updated_at"] = timestamp
    workspace = repository.apply_workspace_update(session, workspace, updates)

    if completion_requested:
        _record_workspace_activity(
            session,
            workspace,
            user_id,
            "workspace_completed",
            f"{actor.display_name} marked the workspace as completed.",
            timestamp,
        )
    else:
        _record_workspace_activity(
            session,
            workspace,
            user_id,
            "workspace_updated",
            f"{actor.display_name} updated the workspace details.",
            timestamp,
        )
    repository.touch_profile_activity(session, user_id, timestamp)
    return serialize_workspace_detail(session, workspace, user_id, member)


def list_workspace_tasks(
    session: Session, user_id: str, workspace_id: str
) -> list[dict[str, Any]]:
    _require_workspace_member(session, workspace_id, user_id)
    tasks = repository.list_workspace_tasks(session, workspace_id)
    return [serialize_workspace_task(session, task) for task in tasks]


def create_workspace_task(
    session: Session,
    user_id: str,
    workspace_id: str,
    payload: Mapping[str, Any],
    *,
    now_ms: int | None = None,
) -> dict[str, Any]:
    workspace, _member = _require_workspace_member(session, workspace_id, user_id)
    _require_active_workspace(workspace)
    actor = _require_profile(session, user_id)
    _ensure_only_fields(
        payload,
        _WORKSPACE_TASK_WRITABLE_FIELDS,
        _WORKSPACE_TASK_PROTECTED_FIELD_MESSAGES,
    )
    title = _clean_text(
        payload.get("title"),
        field="title",
        label="Task title",
        max_length=WORKSPACE_TASK_TITLE_MAX_LENGTH,
        required=True,
        single_line=True,
    )
    description = _clean_text(
        payload.get("description", ""),
        field="description",
        label="Description",
        max_length=WORKSPACE_TASK_DESCRIPTION_MAX_LENGTH,
        required=False,
    )
    status = _clean_task_status(payload.get("status", "todo"))
    priority = _clean_task_priority(payload.get("priority", "medium"))
    assigned_to = _clean_task_assignee(
        session, workspace.id, payload.get("assigned_to")
    )
    timestamp = utc_now_ms() if now_ms is None else int(now_ms)
    task = repository.create_workspace_task(
        session,
        {
            "id": f"wtask_{uuid4().hex}",
            "workspace_id": workspace.id,
            "title": title,
            "description": description,
            "status": status,
            "priority": priority,
            "assigned_to": assigned_to,
            "created_by": user_id,
            "created_at": timestamp,
            "updated_at": timestamp,
            "completed_at": timestamp if status == "done" else None,
        },
    )
    _record_workspace_activity(
        session,
        workspace,
        user_id,
        "task_created",
        f"{actor.display_name} created task “{title}”.",
        timestamp,
    )
    repository.touch_profile_activity(session, user_id, timestamp)
    return serialize_workspace_task(session, task)


def update_workspace_task(
    session: Session,
    user_id: str,
    workspace_id: str,
    task_id: str,
    payload: Mapping[str, Any],
    *,
    now_ms: int | None = None,
) -> dict[str, Any]:
    workspace, _member = _require_workspace_member(session, workspace_id, user_id)
    _require_active_workspace(workspace)
    actor = _require_profile(session, user_id)
    task = repository.get_workspace_task(session, workspace.id, task_id)
    if task is None:
        raise ApiError(
            404, "task_not_found", f"No task exists with id {task_id!r} in this workspace."
        )
    _ensure_only_fields(
        payload,
        _WORKSPACE_TASK_WRITABLE_FIELDS,
        _WORKSPACE_TASK_PROTECTED_FIELD_MESSAGES,
    )
    if not payload:
        raise _validation_error("", "Provide at least one task field to update.")

    old_title = task.title
    updates: dict[str, Any] = {}
    if "title" in payload:
        title = _clean_text(
            payload["title"],
            field="title",
            label="Task title",
            max_length=WORKSPACE_TASK_TITLE_MAX_LENGTH,
            required=True,
            single_line=True,
        )
        if title != task.title:
            updates["title"] = title
    if "description" in payload:
        description = _clean_text(
            payload["description"],
            field="description",
            label="Description",
            max_length=WORKSPACE_TASK_DESCRIPTION_MAX_LENGTH,
            required=False,
        )
        if description != task.description:
            updates["description"] = description
    if "status" in payload:
        status = _clean_task_status(payload["status"])
        if status != task.status:
            updates["status"] = status
    if "priority" in payload:
        priority = _clean_task_priority(payload["priority"])
        if priority != task.priority:
            updates["priority"] = priority
    if "assigned_to" in payload:
        assigned_to = _clean_task_assignee(
            session, workspace.id, payload["assigned_to"]
        )
        if assigned_to != task.assigned_to:
            updates["assigned_to"] = assigned_to

    if not updates:
        return serialize_workspace_task(session, task)

    timestamp = utc_now_ms() if now_ms is None else int(now_ms)
    status_changed = "status" in updates
    final_status = updates.get("status", task.status)
    if status_changed:
        updates["completed_at"] = timestamp if final_status == "done" else None
    updates["updated_at"] = timestamp
    task = repository.apply_workspace_task_update(session, task, updates)

    activity_type = "task_updated"
    if status_changed and final_status == "done":
        activity_type = "task_completed"
        description_text = f"{actor.display_name} completed task “{task.title}”."
    elif status_changed:
        description_text = (
            f"{actor.display_name} moved task “{task.title}” to "
            f"{WORKSPACE_TASK_STATUS_LABELS[final_status]}."
        )
    elif "assigned_to" in updates:
        if task.assigned_to is not None:
            assignee = repository.get_profile(session, task.assigned_to)
            assignee_name = assignee.display_name if assignee is not None else "a member"
            description_text = (
                f"{actor.display_name} assigned task “{task.title}” to {assignee_name}."
            )
        else:
            description_text = (
                f"{actor.display_name} unassigned task “{task.title}”."
            )
    elif "title" in updates:
        description_text = (
            f"{actor.display_name} renamed task “{old_title}” to “{task.title}”."
        )
    elif "priority" in updates:
        description_text = (
            f"{actor.display_name} changed the priority of task “{task.title}” to "
            f"{WORKSPACE_TASK_PRIORITY_LABELS[task.priority]}."
        )
    else:
        description_text = f"{actor.display_name} updated task “{task.title}”."

    _record_workspace_activity(
        session,
        workspace,
        user_id,
        activity_type,
        description_text,
        timestamp,
    )
    repository.touch_profile_activity(session, user_id, timestamp)
    return serialize_workspace_task(session, task)


def delete_workspace_task(
    session: Session,
    user_id: str,
    workspace_id: str,
    task_id: str,
    *,
    now_ms: int | None = None,
) -> dict[str, Any]:
    workspace, _member = _require_workspace_member(session, workspace_id, user_id)
    _require_active_workspace(workspace)
    actor = _require_profile(session, user_id)
    task = repository.get_workspace_task(session, workspace.id, task_id)
    if task is None:
        raise ApiError(
            404, "task_not_found", f"No task exists with id {task_id!r} in this workspace."
        )
    title = task.title
    timestamp = utc_now_ms() if now_ms is None else int(now_ms)
    repository.delete_workspace_task(session, task)
    _record_workspace_activity(
        session,
        workspace,
        user_id,
        "task_deleted",
        f"{actor.display_name} deleted task “{title}”.",
        timestamp,
    )
    repository.touch_profile_activity(session, user_id, timestamp)
    return {"deleted": True, "task_id": task_id}


def list_workspace_notes(
    session: Session, user_id: str, workspace_id: str
) -> list[dict[str, Any]]:
    _require_workspace_member(session, workspace_id, user_id)
    notes = repository.list_workspace_notes(session, workspace_id)
    return [serialize_workspace_note(session, note) for note in notes]


def create_workspace_note(
    session: Session,
    user_id: str,
    workspace_id: str,
    payload: Mapping[str, Any],
    *,
    now_ms: int | None = None,
) -> dict[str, Any]:
    workspace, _member = _require_workspace_member(session, workspace_id, user_id)
    _require_active_workspace(workspace)
    actor = _require_profile(session, user_id)
    _ensure_only_fields(payload, ("content",), _WORKSPACE_NOTE_PROTECTED_FIELD_MESSAGES)
    content = _clean_text(
        payload.get("content"),
        field="content",
        label="Note content",
        max_length=WORKSPACE_NOTE_MAX_LENGTH,
        required=True,
    )
    timestamp = utc_now_ms() if now_ms is None else int(now_ms)
    note = repository.create_workspace_note(
        session,
        {
            "id": f"wnote_{uuid4().hex}",
            "workspace_id": workspace.id,
            "content": content,
            "created_by": user_id,
            "created_at": timestamp,
            "updated_at": timestamp,
        },
    )
    _record_workspace_activity(
        session,
        workspace,
        user_id,
        "note_added",
        f"{actor.display_name} added a note.",
        timestamp,
    )
    repository.touch_profile_activity(session, user_id, timestamp)
    return serialize_workspace_note(session, note)


def update_workspace_note(
    session: Session,
    user_id: str,
    workspace_id: str,
    note_id: str,
    payload: Mapping[str, Any],
    *,
    now_ms: int | None = None,
) -> dict[str, Any]:
    workspace, _member = _require_workspace_member(session, workspace_id, user_id)
    _require_active_workspace(workspace)
    actor = _require_profile(session, user_id)
    note = repository.get_workspace_note(session, workspace.id, note_id)
    if note is None:
        raise ApiError(
            404, "note_not_found", f"No note exists with id {note_id!r} in this workspace."
        )
    _ensure_only_fields(payload, ("content",), _WORKSPACE_NOTE_PROTECTED_FIELD_MESSAGES)
    if "content" not in payload:
        raise _validation_error("content", "Note content is required.")
    content = _clean_text(
        payload["content"],
        field="content",
        label="Note content",
        max_length=WORKSPACE_NOTE_MAX_LENGTH,
        required=True,
    )
    if content == note.content:
        return serialize_workspace_note(session, note)
    timestamp = utc_now_ms() if now_ms is None else int(now_ms)
    note = repository.apply_workspace_note_update(
        session, note, {"content": content, "updated_at": timestamp}
    )
    _record_workspace_activity(
        session,
        workspace,
        user_id,
        "note_updated",
        f"{actor.display_name} updated a note.",
        timestamp,
    )
    repository.touch_profile_activity(session, user_id, timestamp)
    return serialize_workspace_note(session, note)


def delete_workspace_note(
    session: Session,
    user_id: str,
    workspace_id: str,
    note_id: str,
    *,
    now_ms: int | None = None,
) -> dict[str, Any]:
    workspace, _member = _require_workspace_member(session, workspace_id, user_id)
    _require_active_workspace(workspace)
    actor = _require_profile(session, user_id)
    note = repository.get_workspace_note(session, workspace.id, note_id)
    if note is None:
        raise ApiError(
            404, "note_not_found", f"No note exists with id {note_id!r} in this workspace."
        )
    timestamp = utc_now_ms() if now_ms is None else int(now_ms)
    repository.delete_workspace_note(session, note)
    _record_workspace_activity(
        session,
        workspace,
        user_id,
        "note_deleted",
        f"{actor.display_name} deleted a note.",
        timestamp,
    )
    repository.touch_profile_activity(session, user_id, timestamp)
    return {"deleted": True, "note_id": note_id}


def list_workspace_resources(
    session: Session, user_id: str, workspace_id: str
) -> list[dict[str, Any]]:
    _require_workspace_member(session, workspace_id, user_id)
    resources = repository.list_workspace_resources(session, workspace_id)
    return [serialize_workspace_resource(session, resource) for resource in resources]


def create_workspace_resource(
    session: Session,
    user_id: str,
    workspace_id: str,
    payload: Mapping[str, Any],
    *,
    now_ms: int | None = None,
) -> dict[str, Any]:
    workspace, _member = _require_workspace_member(session, workspace_id, user_id)
    _require_active_workspace(workspace)
    actor = _require_profile(session, user_id)
    _ensure_only_fields(
        payload,
        ("title", "url", "description"),
        _WORKSPACE_RESOURCE_PROTECTED_FIELD_MESSAGES,
    )
    title = _clean_text(
        payload.get("title"),
        field="title",
        label="Resource title",
        max_length=WORKSPACE_RESOURCE_TITLE_MAX_LENGTH,
        required=True,
        single_line=True,
    )
    url = _clean_resource_url(payload.get("url"))
    description = _clean_text(
        payload.get("description", ""),
        field="description",
        label="Description",
        max_length=WORKSPACE_RESOURCE_DESCRIPTION_MAX_LENGTH,
        required=False,
    )
    timestamp = utc_now_ms() if now_ms is None else int(now_ms)
    resource = repository.create_workspace_resource(
        session,
        {
            "id": f"wres_{uuid4().hex}",
            "workspace_id": workspace.id,
            "title": title,
            "url": url,
            "description": description,
            "added_by": user_id,
            "created_at": timestamp,
        },
    )
    _record_workspace_activity(
        session,
        workspace,
        user_id,
        "resource_added",
        f"{actor.display_name} shared resource “{title}”.",
        timestamp,
    )
    repository.touch_profile_activity(session, user_id, timestamp)
    return serialize_workspace_resource(session, resource)


def delete_workspace_resource(
    session: Session,
    user_id: str,
    workspace_id: str,
    resource_id: str,
    *,
    now_ms: int | None = None,
) -> dict[str, Any]:
    workspace, _member = _require_workspace_member(session, workspace_id, user_id)
    _require_active_workspace(workspace)
    actor = _require_profile(session, user_id)
    resource = repository.get_workspace_resource(session, workspace.id, resource_id)
    if resource is None:
        raise ApiError(
            404,
            "resource_not_found",
            f"No resource exists with id {resource_id!r} in this workspace.",
        )
    title = resource.title
    timestamp = utc_now_ms() if now_ms is None else int(now_ms)
    repository.delete_workspace_resource(session, resource)
    _record_workspace_activity(
        session,
        workspace,
        user_id,
        "resource_removed",
        f"{actor.display_name} removed resource “{title}”.",
        timestamp,
    )
    repository.touch_profile_activity(session, user_id, timestamp)
    return {"deleted": True, "resource_id": resource_id}


def list_workspace_activity(
    session: Session,
    user_id: str,
    workspace_id: str,
    *,
    limit: int = WORKSPACE_ACTIVITY_DEFAULT_LIMIT,
    before_created_at: int | None = None,
    before_id: str | None = None,
) -> dict[str, Any]:
    _require_workspace_member(session, workspace_id, user_id)
    if limit < 1 or limit > WORKSPACE_ACTIVITY_MAX_LIMIT:
        raise ApiError(
            400,
            "invalid_limit",
            f"limit must be an integer between 1 and {WORKSPACE_ACTIVITY_MAX_LIMIT}.",
        )
    if (before_created_at is None) != (before_id is None):
        raise ApiError(
            400,
            "invalid_cursor",
            "before_created_at and before_id must be provided together.",
        )
    if before_id is not None and (not isinstance(before_id, str) or not before_id.strip()):
        raise ApiError(400, "invalid_cursor", "before_id must be a non-empty string.")
    rows = repository.list_workspace_activity(
        session,
        workspace_id,
        limit=limit,
        before_created_at=before_created_at,
        before_id=before_id.strip() if before_id is not None else None,
    )
    serialized = [serialize_workspace_activity(session, row) for row in rows]
    has_more = len(rows) == limit
    next_cursor = None
    if has_more and rows:
        oldest = rows[-1]
        next_cursor = {
            "before_created_at": oldest.created_at,
            "before_id": oldest.id,
        }
    return {
        "activity": serialized,
        "count": len(serialized),
        "has_more": has_more,
        "next_cursor": next_cursor,
    }
