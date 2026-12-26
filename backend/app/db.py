"""SQLite initialization, SQLAlchemy models, and session management.

``schema.sql`` is the canonical DDL (including partial unique indexes and
checks). The SQLAlchemy models mirror that schema for typed repository queries
and metadata inspection. Database-specific code stays in this module.
"""

from __future__ import annotations

import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterator

from sqlalchemy import (
    CheckConstraint,
    ForeignKey,
    Index,
    Integer,
    LargeBinary,
    Text,
    UniqueConstraint,
    create_engine,
    event,
    text,
)
from sqlalchemy.engine import Engine, URL
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, sessionmaker

from .constants import SCHEMA_VERSION
from .errors import (
    DatabaseInitializationError,
    DatabaseNotInitializedError,
    DatabaseVersionError,
)


class Base(DeclarativeBase):
    pass


class Profile(Base):
    __tablename__ = "profiles"

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    display_name: Mapped[str] = mapped_column(Text, nullable=False)
    bio: Mapped[str] = mapped_column(Text, nullable=False, default="")
    offered_skills: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    seeking_skills: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    interests: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    goals: Mapped[str] = mapped_column(Text, nullable=False, default="")
    intents: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    communities: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    discoverable: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    moderation_state: Mapped[str] = mapped_column(Text, nullable=False, default="allowed")
    created_at: Mapped[int] = mapped_column(Integer, nullable=False)
    updated_at: Mapped[int] = mapped_column(Integer, nullable=False)
    last_active_at: Mapped[int | None] = mapped_column(Integer, nullable=True)

    __table_args__ = (
        CheckConstraint("discoverable IN (0, 1)", name="ck_profiles_discoverable"),
        CheckConstraint(
            "moderation_state IN ('allowed', 'blocked')",
            name="ck_profiles_moderation_state",
        ),
        CheckConstraint(
            "length(trim(display_name)) > 0",
            name="ck_profiles_display_name_nonempty",
        ),
        CheckConstraint(
            "json_valid(offered_skills) AND json_type(offered_skills) = 'array'",
            name="ck_profiles_offered_skills_array",
        ),
        CheckConstraint(
            "json_valid(seeking_skills) AND json_type(seeking_skills) = 'array'",
            name="ck_profiles_seeking_skills_array",
        ),
        CheckConstraint(
            "json_valid(interests) AND json_type(interests) = 'array'",
            name="ck_profiles_interests_array",
        ),
        CheckConstraint(
            "json_valid(intents) AND json_type(intents) = 'array'",
            name="ck_profiles_intents_array",
        ),
        CheckConstraint(
            "json_valid(communities) AND json_type(communities) = 'array'",
            name="ck_profiles_communities_array",
        ),
        Index("idx_profiles_discoverable", "discoverable", "moderation_state"),
    )


class Spark(Base):
    __tablename__ = "sparks"

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    owner_id: Mapped[str] = mapped_column(
        Text, ForeignKey("profiles.id", ondelete="RESTRICT"), nullable=False
    )
    title: Mapped[str] = mapped_column(Text, nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    needed_skills: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    offered_skills: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    topics: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    intent: Mapped[str] = mapped_column(Text, nullable=False)
    community: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(Text, nullable=False, default="draft")
    moderation_state: Mapped[str] = mapped_column(Text, nullable=False, default="allowed")
    created_at: Mapped[int] = mapped_column(Integer, nullable=False)
    updated_at: Mapped[int] = mapped_column(Integer, nullable=False)
    published_at: Mapped[int | None] = mapped_column(Integer, nullable=True)

    __table_args__ = (
        CheckConstraint(
            "status IN ('draft', 'published', 'closed', 'deleted')",
            name="ck_sparks_status",
        ),
        CheckConstraint(
            "moderation_state IN ('allowed', 'blocked')",
            name="ck_sparks_moderation_state",
        ),
        CheckConstraint("length(trim(title)) > 0", name="ck_sparks_title_nonempty"),
        CheckConstraint(
            "length(trim(description)) > 0", name="ck_sparks_description_nonempty"
        ),
        CheckConstraint(
            "json_valid(needed_skills) AND json_type(needed_skills) = 'array'",
            name="ck_sparks_needed_skills_array",
        ),
        CheckConstraint(
            "json_valid(offered_skills) AND json_type(offered_skills) = 'array'",
            name="ck_sparks_offered_skills_array",
        ),
        CheckConstraint(
            "json_valid(topics) AND json_type(topics) = 'array'",
            name="ck_sparks_topics_array",
        ),
        CheckConstraint(
            "intent IN ('team_up', 'cofound', 'learn_together', 'seek_mentor', "
            "'offer_mentorship', 'game_together', 'create_together')",
            name="ck_sparks_intent_valid",
        ),
        CheckConstraint(
            "community IN ('coders', 'entrepreneurs', 'gamers', 'content_creators')",
            name="ck_sparks_community_valid",
        ),
        CheckConstraint(
            "status <> 'published' OR published_at IS NOT NULL",
            name="ck_sparks_published_at",
        ),
        Index("idx_sparks_status_published_at", "status", "published_at"),
        Index("idx_sparks_owner_created_at", "owner_id", "created_at"),
        Index("idx_sparks_community_status", "community", "status", "published_at"),
    )


class Connection(Base):
    __tablename__ = "connections"

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    spark_id: Mapped[str] = mapped_column(
        Text, ForeignKey("sparks.id", ondelete="RESTRICT"), nullable=False
    )
    participant_id: Mapped[str] = mapped_column(
        Text, ForeignKey("profiles.id", ondelete="RESTRICT"), nullable=False
    )
    initiated_by_id: Mapped[str] = mapped_column(
        Text, ForeignKey("profiles.id", ondelete="RESTRICT"), nullable=False
    )
    status: Mapped[str] = mapped_column(Text, nullable=False, default="pending")
    created_at: Mapped[int] = mapped_column(Integer, nullable=False)
    updated_at: Mapped[int] = mapped_column(Integer, nullable=False)

    __table_args__ = (
        UniqueConstraint(
            "spark_id", "participant_id", name="uq_connections_spark_participant"
        ),
        CheckConstraint(
            "status IN ('pending', 'accepted', 'declined', 'cancelled')",
            name="ck_connections_status",
        ),
        Index("idx_connections_participant_status", "participant_id", "status", "updated_at"),
        Index("idx_connections_spark_status", "spark_id", "status"),
    )


class Conversation(Base):
    __tablename__ = "conversations"

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    participant_one_id: Mapped[str] = mapped_column(
        Text, ForeignKey("profiles.id", ondelete="RESTRICT"), nullable=False
    )
    participant_two_id: Mapped[str] = mapped_column(
        Text, ForeignKey("profiles.id", ondelete="RESTRICT"), nullable=False
    )
    created_at: Mapped[int] = mapped_column(Integer, nullable=False)
    updated_at: Mapped[int] = mapped_column(Integer, nullable=False)
    last_message_at: Mapped[int | None] = mapped_column(Integer, nullable=True)

    __table_args__ = (
        UniqueConstraint(
            "participant_one_id", "participant_two_id", name="uq_conversations_participants"
        ),
        CheckConstraint(
            "participant_one_id < participant_two_id", name="ck_conversations_distinct"
        ),
        Index("idx_conversations_p1_updated", "participant_one_id", "updated_at", "last_message_at"),
        Index("idx_conversations_p2_updated", "participant_two_id", "updated_at", "last_message_at"),
    )


class Message(Base):
    __tablename__ = "messages"

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    conversation_id: Mapped[str] = mapped_column(
        Text, ForeignKey("conversations.id", ondelete="CASCADE"), nullable=False
    )
    sender_id: Mapped[str] = mapped_column(
        Text, ForeignKey("profiles.id", ondelete="RESTRICT"), nullable=False
    )
    body: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[int] = mapped_column(Integer, nullable=False)
    read_at: Mapped[int | None] = mapped_column(Integer, nullable=True)

    __table_args__ = (
        CheckConstraint("length(trim(body)) > 0", name="ck_messages_body_nonempty"),
        CheckConstraint("length(body) <= 5000", name="ck_messages_body_length"),
        Index("idx_messages_conversation_created_at", "conversation_id", "created_at", "id"),
        Index("idx_messages_unread", "conversation_id", "sender_id", "read_at"),
    )


class Workspace(Base):
    __tablename__ = "workspaces"

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    objective: Mapped[str] = mapped_column(Text, nullable=False, default="")
    status: Mapped[str] = mapped_column(Text, nullable=False, default="active")
    created_by: Mapped[str] = mapped_column(
        Text, ForeignKey("profiles.id", ondelete="RESTRICT"), nullable=False
    )
    conversation_id: Mapped[str] = mapped_column(
        Text, ForeignKey("conversations.id", ondelete="RESTRICT"), nullable=False, unique=True
    )
    created_at: Mapped[int] = mapped_column(Integer, nullable=False)
    updated_at: Mapped[int] = mapped_column(Integer, nullable=False)

    __table_args__ = (
        CheckConstraint("status IN ('active', 'completed')", name="ck_workspaces_status"),
        CheckConstraint("length(trim(name)) > 0", name="ck_workspaces_name_nonempty"),
        CheckConstraint("length(name) <= 120", name="ck_workspaces_name_length"),
        CheckConstraint(
            "length(description) <= 2000", name="ck_workspaces_description_length"
        ),
        CheckConstraint(
            "length(objective) <= 2000", name="ck_workspaces_objective_length"
        ),
        Index("idx_workspaces_updated_at", "updated_at", "created_at"),
        Index("idx_workspaces_created_by", "created_by"),
    )


class WorkspaceMember(Base):
    __tablename__ = "workspace_members"

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    workspace_id: Mapped[str] = mapped_column(
        Text, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False
    )
    user_id: Mapped[str] = mapped_column(
        Text, ForeignKey("profiles.id", ondelete="RESTRICT"), nullable=False
    )
    role: Mapped[str] = mapped_column(Text, nullable=False, default="member")
    joined_at: Mapped[int] = mapped_column(Integer, nullable=False)

    __table_args__ = (
        UniqueConstraint(
            "workspace_id", "user_id", name="uq_workspace_members_workspace_user"
        ),
        CheckConstraint("role IN ('owner', 'member')", name="ck_workspace_members_role"),
        Index("idx_workspace_members_user", "user_id", "workspace_id"),
    )


class WorkspaceTask(Base):
    __tablename__ = "workspace_tasks"

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    workspace_id: Mapped[str] = mapped_column(
        Text, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False
    )
    title: Mapped[str] = mapped_column(Text, nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    status: Mapped[str] = mapped_column(Text, nullable=False, default="todo")
    priority: Mapped[str] = mapped_column(Text, nullable=False, default="medium")
    assigned_to: Mapped[str | None] = mapped_column(
        Text, ForeignKey("profiles.id", ondelete="RESTRICT"), nullable=True
    )
    created_by: Mapped[str] = mapped_column(
        Text, ForeignKey("profiles.id", ondelete="RESTRICT"), nullable=False
    )
    created_at: Mapped[int] = mapped_column(Integer, nullable=False)
    updated_at: Mapped[int] = mapped_column(Integer, nullable=False)
    completed_at: Mapped[int | None] = mapped_column(Integer, nullable=True)

    __table_args__ = (
        CheckConstraint(
            "status IN ('todo', 'in_progress', 'done')",
            name="ck_workspace_tasks_status",
        ),
        CheckConstraint(
            "priority IN ('low', 'medium', 'high')",
            name="ck_workspace_tasks_priority",
        ),
        CheckConstraint(
            "length(trim(title)) > 0", name="ck_workspace_tasks_title_nonempty"
        ),
        CheckConstraint("length(title) <= 160", name="ck_workspace_tasks_title_length"),
        CheckConstraint(
            "length(description) <= 2000", name="ck_workspace_tasks_description_length"
        ),
        CheckConstraint(
            "(status = 'done' AND completed_at IS NOT NULL) "
            "OR (status <> 'done' AND completed_at IS NULL)",
            name="ck_workspace_tasks_completed_at",
        ),
        Index(
            "idx_workspace_tasks_workspace_status",
            "workspace_id",
            "status",
            "created_at",
        ),
        Index("idx_workspace_tasks_assigned", "workspace_id", "assigned_to"),
    )


class WorkspaceNote(Base):
    __tablename__ = "workspace_notes"

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    workspace_id: Mapped[str] = mapped_column(
        Text, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False
    )
    content: Mapped[str] = mapped_column(Text, nullable=False)
    created_by: Mapped[str] = mapped_column(
        Text, ForeignKey("profiles.id", ondelete="RESTRICT"), nullable=False
    )
    created_at: Mapped[int] = mapped_column(Integer, nullable=False)
    updated_at: Mapped[int] = mapped_column(Integer, nullable=False)

    __table_args__ = (
        CheckConstraint(
            "length(trim(content)) > 0", name="ck_workspace_notes_content_nonempty"
        ),
        CheckConstraint(
            "length(content) <= 5000", name="ck_workspace_notes_content_length"
        ),
        Index("idx_workspace_notes_workspace_updated", "workspace_id", "updated_at"),
    )


class WorkspaceResource(Base):
    __tablename__ = "workspace_resources"

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    workspace_id: Mapped[str] = mapped_column(
        Text, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False
    )
    title: Mapped[str] = mapped_column(Text, nullable=False)
    url: Mapped[str] = mapped_column(Text, nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    added_by: Mapped[str] = mapped_column(
        Text, ForeignKey("profiles.id", ondelete="RESTRICT"), nullable=False
    )
    created_at: Mapped[int] = mapped_column(Integer, nullable=False)

    __table_args__ = (
        CheckConstraint(
            "length(trim(title)) > 0", name="ck_workspace_resources_title_nonempty"
        ),
        CheckConstraint(
            "length(title) <= 160", name="ck_workspace_resources_title_length"
        ),
        CheckConstraint(
            "length(trim(url)) > 0", name="ck_workspace_resources_url_nonempty"
        ),
        CheckConstraint(
            "length(url) <= 2048", name="ck_workspace_resources_url_length"
        ),
        CheckConstraint(
            "length(description) <= 1000",
            name="ck_workspace_resources_description_length",
        ),
        Index(
            "idx_workspace_resources_workspace_created",
            "workspace_id",
            "created_at",
        ),
    )


class WorkspaceActivity(Base):
    __tablename__ = "workspace_activity"

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    workspace_id: Mapped[str] = mapped_column(
        Text, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False
    )
    actor_id: Mapped[str] = mapped_column(
        Text, ForeignKey("profiles.id", ondelete="RESTRICT"), nullable=False
    )
    activity_type: Mapped[str] = mapped_column(Text, nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[int] = mapped_column(Integer, nullable=False)

    __table_args__ = (
        CheckConstraint(
            "length(trim(activity_type)) > 0",
            name="ck_workspace_activity_type_nonempty",
        ),
        CheckConstraint(
            "length(trim(description)) > 0",
            name="ck_workspace_activity_description_nonempty",
        ),
        Index(
            "idx_workspace_activity_workspace_created",
            "workspace_id",
            "created_at",
            "id",
        ),
    )


class EmbeddingVersion(Base):
    __tablename__ = "embedding_versions"

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    model_id: Mapped[str] = mapped_column(Text, nullable=False)
    artifact_source: Mapped[str] = mapped_column(Text, nullable=False)
    artifact_revision: Mapped[str | None] = mapped_column(Text, nullable=True)
    artifact_fingerprint: Mapped[str | None] = mapped_column(Text, nullable=True)
    fastembed_version: Mapped[str] = mapped_column(Text, nullable=False)
    onnxruntime_version: Mapped[str] = mapped_column(Text, nullable=False)
    dimensions: Mapped[int] = mapped_column(Integer, nullable=False)
    dtype: Mapped[str] = mapped_column(Text, nullable=False)
    normalization: Mapped[str] = mapped_column(Text, nullable=False)
    input_recipe_version: Mapped[str] = mapped_column(Text, nullable=False)
    state: Mapped[str] = mapped_column(Text, nullable=False, default="building")
    corpus_revision: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[int] = mapped_column(Integer, nullable=False)

    __table_args__ = (
        CheckConstraint("dimensions > 0", name="ck_embedding_versions_dimensions"),
        CheckConstraint("dtype = 'float32_le'", name="ck_embedding_versions_dtype"),
        CheckConstraint("normalization = 'l2'", name="ck_embedding_versions_normalization"),
        CheckConstraint(
            "state IN ('building', 'active', 'retired')",
            name="ck_embedding_versions_state",
        ),
        CheckConstraint("corpus_revision >= 0", name="ck_embedding_versions_corpus_revision"),
        CheckConstraint(
            "length(trim(model_id)) > 0",
            name="ck_embedding_versions_model_id_nonempty",
        ),
        CheckConstraint(
            "length(trim(artifact_source)) > 0",
            name="ck_embedding_versions_artifact_source_nonempty",
        ),
        CheckConstraint(
            "length(trim(fastembed_version)) > 0",
            name="ck_embedding_versions_fastembed_version_nonempty",
        ),
        CheckConstraint(
            "length(trim(onnxruntime_version)) > 0",
            name="ck_embedding_versions_onnxruntime_version_nonempty",
        ),
        CheckConstraint(
            "length(trim(input_recipe_version)) > 0",
            name="ck_embedding_versions_recipe_nonempty",
        ),
        Index("idx_embedding_versions_state", "state"),
        Index(
            "uq_embedding_versions_one_active",
            "state",
            unique=True,
            sqlite_where=text("state = 'active'"),
        ),
    )


class Embedding(Base):
    __tablename__ = "embeddings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    profile_id: Mapped[str | None] = mapped_column(
        Text, ForeignKey("profiles.id", ondelete="CASCADE"), nullable=True
    )
    spark_id: Mapped[str | None] = mapped_column(
        Text, ForeignKey("sparks.id", ondelete="CASCADE"), nullable=True
    )
    version_id: Mapped[str] = mapped_column(
        Text, ForeignKey("embedding_versions.id", ondelete="RESTRICT"), nullable=False
    )
    text_hash: Mapped[str] = mapped_column(Text, nullable=False)
    vector: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    status: Mapped[str] = mapped_column(Text, nullable=False, default="pending")
    updated_at: Mapped[int] = mapped_column(Integer, nullable=False)
    last_error_code: Mapped[str | None] = mapped_column(Text, nullable=True)

    __table_args__ = (
        CheckConstraint(
            "(profile_id IS NOT NULL AND spark_id IS NULL) OR "
            "(profile_id IS NULL AND spark_id IS NOT NULL)",
            name="ck_embeddings_exactly_one_entity",
        ),
        CheckConstraint(
            "status IN ('pending', 'ready', 'failed')",
            name="ck_embeddings_status",
        ),
        CheckConstraint(
            "status <> 'ready' OR vector IS NOT NULL",
            name="ck_embeddings_ready_requires_vector",
        ),
        CheckConstraint(
            "vector IS NULL OR (typeof(vector) = 'blob' AND length(vector) > 0)",
            name="ck_embeddings_vector_blob",
        ),
        CheckConstraint(
            "length(trim(text_hash)) > 0",
            name="ck_embeddings_text_hash_nonempty",
        ),
        Index(
            "uq_embeddings_profile_version",
            "profile_id",
            "version_id",
            unique=True,
            sqlite_where=text("profile_id IS NOT NULL"),
        ),
        Index(
            "uq_embeddings_spark_version",
            "spark_id",
            "version_id",
            unique=True,
            sqlite_where=text("spark_id IS NOT NULL"),
        ),
        Index("idx_embeddings_version_status", "version_id", "status"),
    )


class FeedbackEvent(Base):
    __tablename__ = "feedback_events"

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    dedupe_key: Mapped[str] = mapped_column(Text, nullable=False, unique=True)
    actor_id: Mapped[str] = mapped_column(
        Text, ForeignKey("profiles.id", ondelete="RESTRICT"), nullable=False
    )
    event_type: Mapped[str] = mapped_column(Text, nullable=False)
    target_profile_id: Mapped[str | None] = mapped_column(
        Text, ForeignKey("profiles.id", ondelete="RESTRICT"), nullable=True
    )
    target_spark_id: Mapped[str | None] = mapped_column(
        Text, ForeignKey("sparks.id", ondelete="RESTRICT"), nullable=True
    )
    connection_id: Mapped[str | None] = mapped_column(
        Text, ForeignKey("connections.id", ondelete="RESTRICT"), nullable=True
    )
    request_id: Mapped[str | None] = mapped_column(Text, nullable=True)
    rank: Mapped[int | None] = mapped_column(Integer, nullable=True)
    embedding_version_id: Mapped[str | None] = mapped_column(
        Text, ForeignKey("embedding_versions.id", ondelete="RESTRICT"), nullable=True
    )
    ranking_version: Mapped[str | None] = mapped_column(Text, nullable=True)
    context: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    created_at: Mapped[int] = mapped_column(Integer, nullable=False)

    __table_args__ = (
        CheckConstraint("rank IS NULL OR rank >= 0", name="ck_feedback_rank"),
        CheckConstraint(
            "length(trim(dedupe_key)) > 0", name="ck_feedback_dedupe_key_nonempty"
        ),
        CheckConstraint(
            "length(trim(event_type)) > 0", name="ck_feedback_event_type_nonempty"
        ),
        CheckConstraint(
            "json_valid(context) AND json_type(context) = 'object'",
            name="ck_feedback_context_object",
        ),
        Index("idx_feedback_request_id", "request_id"),
        Index("idx_feedback_actor_created_at", "actor_id", "created_at"),
        Index("idx_feedback_spark_event", "target_spark_id", "event_type"),
    )


def _enable_sqlite_foreign_keys(dbapi_connection: Any, _connection_record: Any) -> None:
    cursor = dbapi_connection.cursor()
    try:
        cursor.execute("PRAGMA foreign_keys = ON")
        cursor.execute("PRAGMA busy_timeout = 5000")
    finally:
        cursor.close()


def create_sqlite_engine(database_path: Path) -> Engine:
    engine = create_engine(
        URL.create("sqlite", database=str(database_path)),
        connect_args={"check_same_thread": False, "timeout": 5},
    )
    event.listen(engine, "connect", _enable_sqlite_foreign_keys)
    return engine


def init_db(database_path: Path, schema_path: Path | None = None) -> int:
    """Create or upgrade the prototype schema idempotently.

    The initial schema is version 1. Future changes should be applied as
    numbered, version-controlled SQL migrations before ``SCHEMA_VERSION`` is
    raised; an unknown newer version is refused rather than overwritten.
    """

    database_path = Path(database_path)
    schema_file = schema_path or (Path(__file__).resolve().parent / "schema.sql")
    if not schema_file.is_file():
        raise DatabaseInitializationError(f"Schema file not found: {schema_file}")
    database_path.parent.mkdir(parents=True, exist_ok=True)

    try:
        connection = sqlite3.connect(database_path, timeout=5)
    except sqlite3.Error as exc:
        raise DatabaseInitializationError(
            f"Could not open SQLite database at {database_path}: {exc}"
        ) from exc

    try:
        connection.execute("PRAGMA foreign_keys = ON")
        current_version = int(connection.execute("PRAGMA user_version").fetchone()[0])
        if current_version not in (0, SCHEMA_VERSION):
            raise DatabaseVersionError(
                f"Database schema version {current_version} is not supported by this "
                f"build (expected {SCHEMA_VERSION})."
            )
        schema_sql = schema_file.read_text(encoding="utf-8")
        connection.executescript(schema_sql)
        connection.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")
        connection.commit()
        return SCHEMA_VERSION
    except (sqlite3.Error, OSError) as exc:
        raise DatabaseInitializationError(
            f"Could not initialize SQLite schema at {database_path}: {exc}"
        ) from exc
    finally:
        connection.close()


def read_schema_version(session: Session) -> int:
    value = session.execute(text("PRAGMA user_version")).scalar_one()
    return int(value)


class Database:
    """Small wrapper around one SQLite engine and its session factory."""

    def __init__(self, path: Path) -> None:
        self.path = Path(path).expanduser().resolve()
        self.engine = create_sqlite_engine(self.path)
        self._session_factory = sessionmaker(
            bind=self.engine, autoflush=False, expire_on_commit=False
        )

    def init_schema(self) -> int:
        return init_db(self.path)

    @contextmanager
    def session(self) -> Iterator[Session]:
        if not self.path.is_file():
            raise DatabaseNotInitializedError(
                "Database is not initialized. Run `uv run flask --app app init-db` "
                "and `uv run flask --app app seed-demo` from the backend directory."
            )
        session = self._session_factory()
        try:
            yield session
            session.commit()
        except Exception:
            session.rollback()
            raise
        finally:
            session.close()

    def dispose(self) -> None:
        self.engine.dispose()
