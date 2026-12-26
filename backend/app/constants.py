"""Shared, versioned vocabulary and constants for the VibeSort backend."""

from __future__ import annotations

from typing import Final

SCHEMA_VERSION: Final = 1

COMMUNITIES: Final[tuple[str, ...]] = (
    "coders",
    "entrepreneurs",
    "gamers",
    "content_creators",
)

INTENTS: Final[tuple[str, ...]] = (
    "team_up",
    "cofound",
    "learn_together",
    "seek_mentor",
    "offer_mentorship",
    "game_together",
    "create_together",
)

SPARK_STATUSES: Final[tuple[str, ...]] = ("draft", "published", "closed", "deleted")
SPARK_WRITABLE_STATUSES: Final[tuple[str, ...]] = ("draft", "published", "closed")
SPARK_STATUS_TRANSITIONS: Final[frozenset[tuple[str, str]]] = frozenset(
    {
        ("draft", "published"),
        ("draft", "closed"),
        ("published", "closed"),
    }
)
MODERATION_STATES: Final[tuple[str, ...]] = ("allowed", "blocked")

PROFILE_EDITABLE_FIELDS: Final[tuple[str, ...]] = (
    "display_name",
    "bio",
    "offered_skills",
    "seeking_skills",
    "interests",
    "goals",
    "intents",
    "communities",
    "discoverable",
)
SPARK_CONTENT_FIELDS: Final[tuple[str, ...]] = (
    "title",
    "description",
    "needed_skills",
    "offered_skills",
    "topics",
    "intent",
    "community",
)
SPARK_PATCH_FIELDS: Final[tuple[str, ...]] = SPARK_CONTENT_FIELDS + ("status",)

PROFILE_DISPLAY_NAME_MAX_LENGTH: Final = 80
PROFILE_BIO_MAX_LENGTH: Final = 600
PROFILE_GOALS_MAX_LENGTH: Final = 600
SPARK_TITLE_MAX_LENGTH: Final = 120
SPARK_DESCRIPTION_MAX_LENGTH: Final = 2000
LIST_FIELD_MAX_ITEMS: Final = 20
LIST_ITEM_MAX_LENGTH: Final = 60
CONNECTION_STATUSES: Final[tuple[str, ...]] = (
    "pending",
    "accepted",
    "declined",
    "cancelled",
)
EMBEDDING_STATUSES: Final[tuple[str, ...]] = ("pending", "ready", "failed")
EMBEDDING_VERSION_STATES: Final[tuple[str, ...]] = ("building", "active", "retired")

WORKSPACE_STATUSES: Final[tuple[str, ...]] = ("active", "completed")
WORKSPACE_STATUS_LABELS: Final[dict[str, str]] = {
    "active": "Active",
    "completed": "Completed",
}
WORKSPACE_ROLES: Final[tuple[str, ...]] = ("owner", "member")
WORKSPACE_ROLE_LABELS: Final[dict[str, str]] = {
    "owner": "Owner",
    "member": "Member",
}
WORKSPACE_TASK_STATUSES: Final[tuple[str, ...]] = ("todo", "in_progress", "done")
WORKSPACE_TASK_STATUS_LABELS: Final[dict[str, str]] = {
    "todo": "Todo",
    "in_progress": "In Progress",
    "done": "Done",
}
WORKSPACE_TASK_PRIORITIES: Final[tuple[str, ...]] = ("low", "medium", "high")
WORKSPACE_TASK_PRIORITY_LABELS: Final[dict[str, str]] = {
    "low": "Low",
    "medium": "Medium",
    "high": "High",
}
WORKSPACE_NAME_MAX_LENGTH: Final = 120
WORKSPACE_DESCRIPTION_MAX_LENGTH: Final = 2000
WORKSPACE_OBJECTIVE_MAX_LENGTH: Final = 2000
WORKSPACE_TASK_TITLE_MAX_LENGTH: Final = 160
WORKSPACE_TASK_DESCRIPTION_MAX_LENGTH: Final = 2000
WORKSPACE_NOTE_MAX_LENGTH: Final = 5000
WORKSPACE_RESOURCE_TITLE_MAX_LENGTH: Final = 160
WORKSPACE_RESOURCE_DESCRIPTION_MAX_LENGTH: Final = 1000
WORKSPACE_RESOURCE_URL_MAX_LENGTH: Final = 2048
WORKSPACE_ACTIVITY_DEFAULT_LIMIT: Final = 50
WORKSPACE_ACTIVITY_MAX_LIMIT: Final = 100

ACTIVE_CONVERSATION_WINDOW_DAYS: Final = 30
CONNECTIONS_DEFAULT_LIMIT: Final = 20
CONNECTIONS_MAX_LIMIT: Final = 50
SIMILAR_PEOPLE_DEFAULT_LIMIT: Final = 10
SIMILAR_PEOPLE_MAX_LIMIT: Final = 20

EMBEDDING_MODEL_ID: Final = "sentence-transformers/all-MiniLM-L6-v2"
EMBEDDING_ARTIFACT_SOURCE: Final = "Qdrant/all-MiniLM-L6-v2-onnx"
EMBEDDING_DIMENSIONS: Final = 384
EMBEDDING_DTYPE: Final = "float32_le"
EMBEDDING_NORMALIZATION: Final = "l2"
EMBEDDING_INPUT_RECIPE_VERSION: Final = "v1"
EMBEDDING_VECTOR_BYTES: Final = EMBEDDING_DIMENSIONS * 4

DEMO_SESSION_COOKIE_NAME: Final = "vibesort_session"
DEMO_SESSION_LIFETIME_DAYS: Final = 7
