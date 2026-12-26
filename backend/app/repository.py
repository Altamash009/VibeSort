"""Repository functions: the only place that composes SQLAlchemy queries.

Keeping database access here lets services stay independent of SQLite details.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any, Literal

from sqlalchemy import case, delete, func, or_, select, update
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.orm import Session

from .db import (
    Connection,
    Conversation,
    Embedding,
    EmbeddingVersion,
    Message,
    Profile,
    Spark,
    Workspace,
    WorkspaceActivity,
    WorkspaceMember,
    WorkspaceNote,
    WorkspaceResource,
    WorkspaceTask,
)


def list_profiles(session: Session) -> list[Profile]:
    statement = select(Profile).order_by(Profile.display_name, Profile.id)
    return list(session.scalars(statement).all())


def get_profile(session: Session, profile_id: str) -> Profile | None:
    return session.get(Profile, profile_id)


def apply_profile_update(
    session: Session, profile: Profile, values: Mapping[str, Any]
) -> Profile:
    for field, value in values.items():
        setattr(profile, field, value)
    session.flush()
    session.refresh(profile)
    return profile


def list_published_sparks(
    session: Session,
    *,
    community: str | None = None,
    intent: str | None = None,
) -> list[Spark]:
    statement = select(Spark).where(
        Spark.status == "published",
        Spark.moderation_state == "allowed",
    )
    if community is not None:
        statement = statement.where(Spark.community == community)
    if intent is not None:
        statement = statement.where(Spark.intent == intent)
    statement = statement.order_by(Spark.published_at.desc(), Spark.id.asc())
    return list(session.scalars(statement).all())


def list_sparks_by_owner(
    session: Session, owner_id: str, *, status: str | None = None
) -> list[Spark]:
    statement = select(Spark).where(
        Spark.owner_id == owner_id,
        Spark.status != "deleted",
    )
    if status is not None:
        statement = statement.where(Spark.status == status)
    statement = statement.order_by(
        Spark.updated_at.desc(), Spark.created_at.desc(), Spark.id.asc()
    )
    return list(session.scalars(statement).all())


def get_spark(session: Session, spark_id: str) -> Spark | None:
    return session.get(Spark, spark_id)


def create_spark(session: Session, values: Mapping[str, Any]) -> Spark:
    spark = Spark(**dict(values))
    session.add(spark)
    session.flush()
    return spark


def apply_spark_update(
    session: Session, spark: Spark, values: Mapping[str, Any]
) -> Spark:
    for field, value in values.items():
        setattr(spark, field, value)
    session.flush()
    session.refresh(spark)
    return spark


def touch_profile_activity(session: Session, profile_id: str, at_ms: int) -> None:
    statement = (
        update(Profile)
        .where(Profile.id == profile_id)
        .values(last_active_at=at_ms)
    )
    session.execute(statement)


def count_profiles(session: Session) -> int:
    return int(session.scalar(select(func.count()).select_from(Profile)) or 0)


def count_sparks(session: Session) -> int:
    return int(session.scalar(select(func.count()).select_from(Spark)) or 0)


def count_published_sparks(session: Session) -> int:
    statement = (
        select(func.count())
        .select_from(Spark)
        .where(Spark.status == "published")
    )
    return int(session.scalar(statement) or 0)


def count_sparks_by_status(session: Session) -> dict[str, int]:
    statement = select(Spark.status, func.count()).group_by(Spark.status)
    return {str(status): int(count) for status, count in session.execute(statement).all()}


def get_active_embedding_version(session: Session) -> EmbeddingVersion | None:
    statement = select(EmbeddingVersion).where(EmbeddingVersion.state == "active")
    return session.scalars(statement).first()


def get_embedding_status_counts(
    session: Session,
    version_id: str,
    entity_kind: Literal["profile", "spark"],
) -> dict[str, int]:
    statement = select(Embedding.status, func.count()).where(
        Embedding.version_id == version_id
    )
    if entity_kind == "profile":
        statement = statement.where(Embedding.profile_id.is_not(None))
    else:
        statement = statement.where(Embedding.spark_id.is_not(None))
    statement = statement.group_by(Embedding.status)
    return {
        str(status): int(count)
        for status, count in session.execute(statement).all()
    }


def insert_profiles_if_missing(
    session: Session, rows: Sequence[Mapping[str, Any]]
) -> int:
    inserted = 0
    for row in rows:
        statement = (
            sqlite_insert(Profile)
            .values(**dict(row))
            .on_conflict_do_nothing(index_elements=["id"])
        )
        result = session.execute(statement)
        inserted += max(int(result.rowcount or 0), 0)
    return inserted


def insert_sparks_if_missing(
    session: Session, rows: Sequence[Mapping[str, Any]]
) -> int:
    inserted = 0
    for row in rows:
        statement = (
            sqlite_insert(Spark)
            .values(**dict(row))
            .on_conflict_do_nothing(index_elements=["id"])
        )
        result = session.execute(statement)
        inserted += max(int(result.rowcount or 0), 0)
    return inserted

def get_embedding_version(session: Session, version_id: str) -> EmbeddingVersion | None:
    return session.get(EmbeddingVersion, version_id)


def find_embedding_versions(
    session: Session,
    *,
    model_id: str,
    artifact_source: str,
    artifact_fingerprint: str,
    fastembed_version: str,
    onnxruntime_version: str,
    dimensions: int,
    dtype: str,
    normalization: str,
    input_recipe_version: str,
) -> list[EmbeddingVersion]:
    statement = (
        select(EmbeddingVersion)
        .where(
            EmbeddingVersion.model_id == model_id,
            EmbeddingVersion.artifact_source == artifact_source,
            EmbeddingVersion.artifact_fingerprint == artifact_fingerprint,
            EmbeddingVersion.fastembed_version == fastembed_version,
            EmbeddingVersion.onnxruntime_version == onnxruntime_version,
            EmbeddingVersion.dimensions == dimensions,
            EmbeddingVersion.dtype == dtype,
            EmbeddingVersion.normalization == normalization,
            EmbeddingVersion.input_recipe_version == input_recipe_version,
        )
        .order_by(EmbeddingVersion.created_at.desc(), EmbeddingVersion.id.asc())
    )
    return list(session.scalars(statement).all())


def create_embedding_version(
    session: Session, values: Mapping[str, Any]
) -> EmbeddingVersion:
    version = EmbeddingVersion(**dict(values))
    session.add(version)
    session.flush()
    return version


def update_embedding_version(
    session: Session, version: EmbeddingVersion, values: Mapping[str, Any]
) -> EmbeddingVersion:
    for field, value in values.items():
        setattr(version, field, value)
    session.flush()
    return version


def retire_active_embedding_versions(session: Session) -> int:
    statement = (
        update(EmbeddingVersion)
        .where(EmbeddingVersion.state == "active")
        .values(state="retired")
    )
    result = session.execute(statement)
    return int(result.rowcount or 0)


def activate_embedding_version(
    session: Session, version: EmbeddingVersion
) -> EmbeddingVersion:
    retire_active_embedding_versions(session)
    session.flush()
    version.state = "active"
    session.flush()
    return version


def increment_embedding_corpus_revision(
    session: Session, version: EmbeddingVersion
) -> int:
    version.corpus_revision = int(version.corpus_revision) + 1
    session.flush()
    return version.corpus_revision


def get_embedding(
    session: Session,
    entity_kind: Literal["profile", "spark"],
    entity_id: str,
    version_id: str,
) -> Embedding | None:
    statement = select(Embedding).where(Embedding.version_id == version_id)
    if entity_kind == "profile":
        statement = statement.where(Embedding.profile_id == entity_id)
    elif entity_kind == "spark":
        statement = statement.where(Embedding.spark_id == entity_id)
    else:
        raise ValueError(f"Unsupported entity kind: {entity_kind!r}")
    return session.scalars(statement).first()


def create_embedding(session: Session, values: Mapping[str, Any]) -> Embedding:
    embedding = Embedding(**dict(values))
    session.add(embedding)
    session.flush()
    return embedding


def update_embedding(
    session: Session, embedding: Embedding, values: Mapping[str, Any]
) -> Embedding:
    for field, value in values.items():
        setattr(embedding, field, value)
    session.flush()
    return embedding


def delete_embedding(session: Session, embedding: Embedding) -> None:
    session.execute(delete(Embedding).where(Embedding.id == embedding.id))
    session.flush()


def list_embeddings_for_version(
    session: Session, version_id: str
) -> list[Embedding]:
    statement = (
        select(Embedding)
        .where(Embedding.version_id == version_id)
        .order_by(Embedding.id.asc())
    )
    return list(session.scalars(statement).all())


def list_ready_embeddings(
    session: Session,
    version_id: str,
    entity_kind: Literal["profile", "spark"],
) -> list[Embedding]:
    statement = select(Embedding).where(
        Embedding.version_id == version_id,
        Embedding.status == "ready",
        Embedding.vector.is_not(None),
    )
    if entity_kind == "profile":
        statement = statement.where(Embedding.profile_id.is_not(None))
    elif entity_kind == "spark":
        statement = statement.where(Embedding.spark_id.is_not(None))
    else:
        raise ValueError(f"Unsupported entity kind: {entity_kind!r}")
    statement = statement.order_by(Embedding.id.asc())
    return list(session.scalars(statement).all())


def list_all_sparks(session: Session) -> list[Spark]:
    statement = (
        select(Spark)
        .where(Spark.status != "deleted")
        .order_by(Spark.id.asc())
    )
    return list(session.scalars(statement).all())

def excluded_spark_ids_for_participant(session: Session, participant_id: str) -> set[str]:
    statement = select(Connection.spark_id).where(
        Connection.participant_id == participant_id,
        Connection.status.in_(["pending", "accepted"]),
    )
    return {str(value) for value in session.scalars(statement).all()}


def excluded_profile_ids_for_spark(session: Session, spark_id: str) -> set[str]:
    statement = select(Connection.participant_id).where(
        Connection.spark_id == spark_id,
        Connection.status.in_(["pending", "accepted"]),
    )
    return {str(value) for value in session.scalars(statement).all()}


def list_conversations_for_profile(session: Session, profile_id: str) -> list[Conversation]:
    statement = (
        select(Conversation)
        .where(
            (Conversation.participant_one_id == profile_id)
            | (Conversation.participant_two_id == profile_id)
        )
        .order_by(
            Conversation.last_message_at.desc().nullslast(),
            Conversation.updated_at.desc(),
        )
    )
    return list(session.scalars(statement).all())


def get_conversation(session: Session, conversation_id: str) -> Conversation | None:
    return session.get(Conversation, conversation_id)


def find_conversation_between(session: Session, user_a_id: str, user_b_id: str) -> Conversation | None:
    p1, p2 = sorted([user_a_id, user_b_id])
    statement = select(Conversation).where(
        Conversation.participant_one_id == p1,
        Conversation.participant_two_id == p2,
    )
    return session.scalars(statement).first()


def create_conversation(session: Session, values: Mapping[str, Any]) -> Conversation:
    conversation = Conversation(**dict(values))
    session.add(conversation)
    session.flush()
    return conversation


def list_messages_for_conversation(
    session: Session,
    conversation_id: str,
    *,
    limit: int = 50,
    before_created_at: int | None = None,
    before_id: str | None = None,
) -> list[Message]:
    statement = select(Message).where(Message.conversation_id == conversation_id)
    if before_created_at is not None and before_id is not None:
        statement = statement.where(
            (Message.created_at < before_created_at)
            | ((Message.created_at == before_created_at) & (Message.id < before_id))
        )
    statement = statement.order_by(Message.created_at.desc(), Message.id.desc()).limit(limit)
    messages = list(session.scalars(statement).all())
    messages.reverse()
    return messages


def create_message(session: Session, values: Mapping[str, Any]) -> Message:
    message = Message(**dict(values))
    session.add(message)
    session.flush()
    return message


def get_latest_message_for_conversation(session: Session, conversation_id: str) -> Message | None:
    statement = (
        select(Message)
        .where(Message.conversation_id == conversation_id)
        .order_by(Message.created_at.desc(), Message.id.desc())
        .limit(1)
    )
    return session.scalars(statement).first()


def count_unread_messages_for_conversation(
    session: Session, conversation_id: str, user_id: str
) -> int:
    statement = (
        select(func.count())
        .select_from(Message)
        .where(
            Message.conversation_id == conversation_id,
            Message.sender_id != user_id,
            Message.read_at.is_(None),
        )
    )
    return int(session.scalar(statement) or 0)


def count_total_unread_for_user(session: Session, user_id: str) -> int:
    convs = list_conversations_for_profile(session, user_id)
    total = 0
    for conv in convs:
        total += count_unread_messages_for_conversation(session, conv.id, user_id)
    return total


def mark_messages_read(
    session: Session, conversation_id: str, reader_id: str, now_ms: int
) -> int:
    statement = (
        update(Message)
        .where(
            Message.conversation_id == conversation_id,
            Message.sender_id != reader_id,
            Message.read_at.is_(None),
        )
        .values(read_at=now_ms)
    )
    result = session.execute(statement)
    session.flush()
    return int(result.rowcount or 0)


def get_workspace(session: Session, workspace_id: str) -> Workspace | None:
    return session.get(Workspace, workspace_id)


def get_workspace_by_conversation(
    session: Session, conversation_id: str
) -> Workspace | None:
    statement = select(Workspace).where(Workspace.conversation_id == conversation_id)
    return session.scalars(statement).first()


def list_workspaces_for_user(session: Session, user_id: str) -> list[Workspace]:
    statement = (
        select(Workspace)
        .join(WorkspaceMember, WorkspaceMember.workspace_id == Workspace.id)
        .where(WorkspaceMember.user_id == user_id)
        .order_by(
            Workspace.updated_at.desc(),
            Workspace.created_at.desc(),
            Workspace.id.desc(),
        )
    )
    return list(session.scalars(statement).all())


def create_workspace(session: Session, values: Mapping[str, Any]) -> Workspace:
    workspace = Workspace(**dict(values))
    session.add(workspace)
    session.flush()
    return workspace


def apply_workspace_update(
    session: Session, workspace: Workspace, values: Mapping[str, Any]
) -> Workspace:
    for field, value in values.items():
        setattr(workspace, field, value)
    session.flush()
    session.refresh(workspace)
    return workspace


def touch_workspace(session: Session, workspace: Workspace, at_ms: int) -> None:
    workspace.updated_at = at_ms
    session.flush()


def get_workspace_member(
    session: Session, workspace_id: str, user_id: str
) -> WorkspaceMember | None:
    statement = select(WorkspaceMember).where(
        WorkspaceMember.workspace_id == workspace_id,
        WorkspaceMember.user_id == user_id,
    )
    return session.scalars(statement).first()


def list_workspace_members(
    session: Session, workspace_id: str
) -> list[WorkspaceMember]:
    role_order = case((WorkspaceMember.role == "owner", 0), else_=1)
    statement = (
        select(WorkspaceMember)
        .where(WorkspaceMember.workspace_id == workspace_id)
        .order_by(role_order, WorkspaceMember.joined_at.asc(), WorkspaceMember.id.asc())
    )
    return list(session.scalars(statement).all())


def create_workspace_member(
    session: Session, values: Mapping[str, Any]
) -> WorkspaceMember:
    member = WorkspaceMember(**dict(values))
    session.add(member)
    session.flush()
    return member


def list_workspace_tasks(session: Session, workspace_id: str) -> list[WorkspaceTask]:
    statement = (
        select(WorkspaceTask)
        .where(WorkspaceTask.workspace_id == workspace_id)
        .order_by(WorkspaceTask.created_at.asc(), WorkspaceTask.id.asc())
    )
    return list(session.scalars(statement).all())


def get_workspace_task(
    session: Session, workspace_id: str, task_id: str
) -> WorkspaceTask | None:
    statement = select(WorkspaceTask).where(
        WorkspaceTask.workspace_id == workspace_id, WorkspaceTask.id == task_id
    )
    return session.scalars(statement).first()


def create_workspace_task(session: Session, values: Mapping[str, Any]) -> WorkspaceTask:
    task = WorkspaceTask(**dict(values))
    session.add(task)
    session.flush()
    return task


def apply_workspace_task_update(
    session: Session, task: WorkspaceTask, values: Mapping[str, Any]
) -> WorkspaceTask:
    for field, value in values.items():
        setattr(task, field, value)
    session.flush()
    return task


def delete_workspace_task(session: Session, task: WorkspaceTask) -> None:
    session.delete(task)
    session.flush()


def count_workspace_tasks_by_status(
    session: Session, workspace_id: str
) -> dict[str, int]:
    statement = (
        select(WorkspaceTask.status, func.count())
        .where(WorkspaceTask.workspace_id == workspace_id)
        .group_by(WorkspaceTask.status)
    )
    return {str(status): int(count) for status, count in session.execute(statement).all()}


def list_workspace_notes(session: Session, workspace_id: str) -> list[WorkspaceNote]:
    statement = (
        select(WorkspaceNote)
        .where(WorkspaceNote.workspace_id == workspace_id)
        .order_by(
            WorkspaceNote.updated_at.desc(),
            WorkspaceNote.created_at.desc(),
            WorkspaceNote.id.desc(),
        )
    )
    return list(session.scalars(statement).all())


def get_workspace_note(
    session: Session, workspace_id: str, note_id: str
) -> WorkspaceNote | None:
    statement = select(WorkspaceNote).where(
        WorkspaceNote.workspace_id == workspace_id, WorkspaceNote.id == note_id
    )
    return session.scalars(statement).first()


def create_workspace_note(session: Session, values: Mapping[str, Any]) -> WorkspaceNote:
    note = WorkspaceNote(**dict(values))
    session.add(note)
    session.flush()
    return note


def apply_workspace_note_update(
    session: Session, note: WorkspaceNote, values: Mapping[str, Any]
) -> WorkspaceNote:
    for field, value in values.items():
        setattr(note, field, value)
    session.flush()
    return note


def delete_workspace_note(session: Session, note: WorkspaceNote) -> None:
    session.delete(note)
    session.flush()


def list_workspace_resources(
    session: Session, workspace_id: str
) -> list[WorkspaceResource]:
    statement = (
        select(WorkspaceResource)
        .where(WorkspaceResource.workspace_id == workspace_id)
        .order_by(WorkspaceResource.created_at.desc(), WorkspaceResource.id.desc())
    )
    return list(session.scalars(statement).all())


def get_workspace_resource(
    session: Session, workspace_id: str, resource_id: str
) -> WorkspaceResource | None:
    statement = select(WorkspaceResource).where(
        WorkspaceResource.workspace_id == workspace_id,
        WorkspaceResource.id == resource_id,
    )
    return session.scalars(statement).first()


def create_workspace_resource(
    session: Session, values: Mapping[str, Any]
) -> WorkspaceResource:
    resource = WorkspaceResource(**dict(values))
    session.add(resource)
    session.flush()
    return resource


def delete_workspace_resource(session: Session, resource: WorkspaceResource) -> None:
    session.delete(resource)
    session.flush()


def create_workspace_activity(
    session: Session, values: Mapping[str, Any]
) -> WorkspaceActivity:
    activity = WorkspaceActivity(**dict(values))
    session.add(activity)
    session.flush()
    return activity


def get_latest_workspace_activity(
    session: Session, workspace_id: str
) -> WorkspaceActivity | None:
    statement = (
        select(WorkspaceActivity)
        .where(WorkspaceActivity.workspace_id == workspace_id)
        .order_by(
            WorkspaceActivity.created_at.desc(), WorkspaceActivity.id.desc()
        )
        .limit(1)
    )
    return session.scalars(statement).first()


def list_workspace_activity(
    session: Session,
    workspace_id: str,
    *,
    limit: int = 50,
    before_created_at: int | None = None,
    before_id: str | None = None,
) -> list[WorkspaceActivity]:
    statement = select(WorkspaceActivity).where(
        WorkspaceActivity.workspace_id == workspace_id
    )
    if before_created_at is not None and before_id is not None:
        statement = statement.where(
            (WorkspaceActivity.created_at < before_created_at)
            | (
                (WorkspaceActivity.created_at == before_created_at)
                & (WorkspaceActivity.id < before_id)
            )
        )
    statement = statement.order_by(
        WorkspaceActivity.created_at.desc(), WorkspaceActivity.id.desc()
    ).limit(limit)
    return list(session.scalars(statement).all())


# ---------------------------------------------------------------------------
# Day 6: Connections Hub and profile-to-profile discovery
# ---------------------------------------------------------------------------


def _connection_other_id(user_id: str) -> Any:
    return case(
        (Conversation.participant_one_id == user_id, Conversation.participant_two_id),
        else_=Conversation.participant_one_id,
    )


def _connection_activity_at() -> Any:
    return func.coalesce(Conversation.last_message_at, Conversation.updated_at)


def _like_pattern(value: str) -> str:
    escaped = value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped.lower()}%"


def _connection_conditions(
    user_id: str,
    *,
    filter_name: str,
    active_cutoff_ms: int | None,
    search: str | None = None,
) -> list[Any]:
    conditions: list[Any] = [
        or_(
            Conversation.participant_one_id == user_id,
            Conversation.participant_two_id == user_id,
        )
    ]
    if filter_name == "active":
        if active_cutoff_ms is None:
            raise ValueError("active_cutoff_ms is required for the active filter.")
        has_message = (
            select(Message.id)
            .where(Message.conversation_id == Conversation.id)
            .exists()
        )
        conditions.extend(
            [
                Conversation.last_message_at.is_not(None),
                Conversation.last_message_at >= active_cutoff_ms,
                has_message,
            ]
        )
    elif filter_name == "collaborators":
        has_workspace = (
            select(Workspace.id)
            .join(WorkspaceMember, WorkspaceMember.workspace_id == Workspace.id)
            .where(
                Workspace.conversation_id == Conversation.id,
                WorkspaceMember.user_id == user_id,
            )
            .exists()
        )
        conditions.append(has_workspace)
    elif filter_name != "all":
        raise ValueError(f"Unsupported connection filter: {filter_name!r}")

    if search:
        pattern = _like_pattern(search)
        conditions.append(
            or_(
                func.lower(Profile.display_name).like(pattern, escape="\\"),
                func.lower(Profile.bio).like(pattern, escape="\\"),
                func.lower(Profile.goals).like(pattern, escape="\\"),
                func.lower(Profile.offered_skills).like(pattern, escape="\\"),
                func.lower(Profile.seeking_skills).like(pattern, escape="\\"),
                func.lower(Profile.interests).like(pattern, escape="\\"),
                func.lower(Profile.communities).like(pattern, escape="\\"),
            )
        )
    return conditions


def list_connection_conversations(
    session: Session,
    user_id: str,
    *,
    filter_name: str = "all",
    active_cutoff_ms: int | None = None,
    search: str | None = None,
    cursor_activity_at: int | None = None,
    cursor_conversation_id: str | None = None,
    limit: int = 20,
) -> tuple[list[tuple[Conversation, Profile]], bool]:
    """Return one stable page of conversation-derived connections.

    Ordering uses coalesce(last_message_at, updated_at) followed by the
    conversation id so the cursor remains stable across equal timestamps.
    """

    other_id = _connection_other_id(user_id)
    activity_at = _connection_activity_at()
    statement = (
        select(Conversation, Profile)
        .join(Profile, Profile.id == other_id)
        .where(*_connection_conditions(
            user_id,
            filter_name=filter_name,
            active_cutoff_ms=active_cutoff_ms,
            search=search,
        ))
    )
    if cursor_activity_at is not None and cursor_conversation_id is not None:
        statement = statement.where(
            or_(
                activity_at < cursor_activity_at,
                (activity_at == cursor_activity_at)
                & (Conversation.id < cursor_conversation_id),
            )
        )
    statement = (
        statement.order_by(activity_at.desc(), Conversation.id.desc())
        .limit(limit + 1)
    )
    rows = [(conversation, profile) for conversation, profile in session.execute(statement).all()]
    has_more = len(rows) > limit
    return rows[:limit], has_more


def count_connection_conversations(
    session: Session,
    user_id: str,
    *,
    filter_name: str = "all",
    active_cutoff_ms: int | None = None,
    search: str | None = None,
) -> int:
    other_id = _connection_other_id(user_id)
    statement = (
        select(func.count())
        .select_from(Conversation)
        .join(Profile, Profile.id == other_id)
        .where(*_connection_conditions(
            user_id,
            filter_name=filter_name,
            active_cutoff_ms=active_cutoff_ms,
            search=search,
        ))
    )
    return int(session.scalar(statement) or 0)


def get_connection_summary(
    session: Session,
    user_id: str,
    *,
    active_cutoff_ms: int,
) -> dict[str, int]:
    participant_condition = or_(
        Conversation.participant_one_id == user_id,
        Conversation.participant_two_id == user_id,
    )
    total = int(
        session.scalar(
            select(func.count())
            .select_from(Conversation)
            .where(participant_condition)
        )
        or 0
    )
    has_message = (
        select(Message.id)
        .where(Message.conversation_id == Conversation.id)
        .exists()
    )
    active = int(
        session.scalar(
            select(func.count())
            .select_from(Conversation)
            .where(
                participant_condition,
                Conversation.last_message_at.is_not(None),
                Conversation.last_message_at >= active_cutoff_ms,
                has_message,
            )
        )
        or 0
    )
    has_workspace = (
        select(Workspace.id)
        .join(WorkspaceMember, WorkspaceMember.workspace_id == Workspace.id)
        .where(
            Workspace.conversation_id == Conversation.id,
            WorkspaceMember.user_id == user_id,
        )
        .exists()
    )
    collaborators = int(
        session.scalar(
            select(func.count())
            .select_from(Conversation)
            .where(participant_condition, has_workspace)
        )
        or 0
    )
    unread = int(
        session.scalar(
            select(func.count())
            .select_from(Message)
            .join(Conversation, Conversation.id == Message.conversation_id)
            .where(
                participant_condition,
                Message.sender_id != user_id,
                Message.read_at.is_(None),
            )
        )
        or 0
    )
    return {
        "total_connections": total,
        "active_conversations": active,
        "collaborators": collaborators,
        "unread_messages": unread,
    }


def list_latest_messages_by_conversation(
    session: Session, conversation_ids: Sequence[str]
) -> dict[str, Message]:
    if not conversation_ids:
        return {}
    row_number = (
        func.row_number()
        .over(
            partition_by=Message.conversation_id,
            order_by=(Message.created_at.desc(), Message.id.desc()),
        )
        .label("row_number")
    )
    ranked = (
        select(Message, row_number)
        .where(Message.conversation_id.in_(list(conversation_ids)))
        .subquery()
    )
    rows = (
        session.execute(
            select(Message).where(
                Message.id.in_(
                    select(ranked.c.id).where(ranked.c.row_number == 1)
                )
            )
        )
        .scalars()
        .all()
    )
    return {message.conversation_id: message for message in rows}


def count_unread_by_conversation(
    session: Session, user_id: str, conversation_ids: Sequence[str]
) -> dict[str, int]:
    if not conversation_ids:
        return {}
    statement = (
        select(Message.conversation_id, func.count())
        .where(
            Message.conversation_id.in_(list(conversation_ids)),
            Message.sender_id != user_id,
            Message.read_at.is_(None),
        )
        .group_by(Message.conversation_id)
    )
    return {str(conv_id): int(count) for conv_id, count in session.execute(statement).all()}


def list_workspaces_by_conversation(
    session: Session, user_id: str, conversation_ids: Sequence[str]
) -> dict[str, Workspace]:
    if not conversation_ids:
        return {}
    statement = (
        select(Workspace)
        .join(WorkspaceMember, WorkspaceMember.workspace_id == Workspace.id)
        .where(
            Workspace.conversation_id.in_(list(conversation_ids)),
            WorkspaceMember.user_id == user_id,
        )
        .order_by(Workspace.updated_at.desc(), Workspace.id.desc())
    )
    return {workspace.conversation_id: workspace for workspace in session.scalars(statement).all()}


def existing_conversation_profile_ids(session: Session, user_id: str) -> set[str]:
    as_one = select(Conversation.participant_two_id).where(
        Conversation.participant_one_id == user_id
    )
    as_two = select(Conversation.participant_one_id).where(
        Conversation.participant_two_id == user_id
    )
    return {str(value) for value in session.scalars(as_one.union(as_two)).all()}


def list_discoverable_profiles(session: Session) -> list[Profile]:
    statement = (
        select(Profile)
        .where(
            Profile.discoverable == 1,
            Profile.moderation_state == "allowed",
        )
        .order_by(Profile.display_name.asc(), Profile.id.asc())
    )
    return list(session.scalars(statement).all())


