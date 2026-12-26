from __future__ import annotations

import sqlite3
from pathlib import Path

import pytest
from sqlalchemy import func, select, text
from sqlalchemy.exc import IntegrityError

from app.constants import EMBEDDING_DIMENSIONS, EMBEDDING_DTYPE, EMBEDDING_NORMALIZATION
from app.db import (
    Database,
    Embedding,
    EmbeddingVersion,
    Profile,
    Spark,
    init_db,
)
from app.errors import DatabaseNotInitializedError, DatabaseVersionError

EXPECTED_TABLES = {
    "profiles",
    "sparks",
    "connections",
    "conversations",
    "messages",
    "embedding_versions",
    "embeddings",
    "feedback_events",
    "workspaces",
    "workspace_members",
    "workspace_tasks",
    "workspace_notes",
    "workspace_resources",
    "workspace_activity",
}


def _profile(profile_id: str = "profile_a") -> Profile:
    return Profile(
        id=profile_id,
        display_name="Test Profile",
        created_at=1,
        updated_at=1,
    )


def _spark(spark_id: str = "spark_a", owner_id: str = "profile_a") -> Spark:
    return Spark(
        id=spark_id,
        owner_id=owner_id,
        title="Test Spark",
        description="A test Spark description.",
        intent="team_up",
        community="coders",
        created_at=1,
        updated_at=1,
    )


def _version(version_id: str = "version_1", state: str = "building") -> EmbeddingVersion:
    return EmbeddingVersion(
        id=version_id,
        model_id="sentence-transformers/all-MiniLM-L6-v2",
        artifact_source="Qdrant/all-MiniLM-L6-v2-onnx",
        fastembed_version="0.10.0",
        onnxruntime_version="1.0.0",
        dimensions=EMBEDDING_DIMENSIONS,
        dtype=EMBEDDING_DTYPE,
        normalization=EMBEDDING_NORMALIZATION,
        input_recipe_version="v1",
        state=state,
        corpus_revision=0,
        created_at=1,
    )


def _embedding(
    *,
    version_id: str,
    profile_id: str | None = None,
    spark_id: str | None = None,
    status: str = "pending",
    vector: bytes | None = None,
) -> Embedding:
    return Embedding(
        profile_id=profile_id,
        spark_id=spark_id,
        version_id=version_id,
        text_hash="test-hash",
        vector=vector,
        status=status,
        updated_at=1,
    )


def _sqlite_connect(database_path: Path) -> sqlite3.Connection:
    connection = sqlite3.connect(database_path)
    connection.execute("PRAGMA foreign_keys = ON")
    return connection


def test_init_db_creates_seven_tables_and_is_idempotent(database_path: Path) -> None:
    assert init_db(database_path) == 1
    assert init_db(database_path) == 1

    connection = _sqlite_connect(database_path)
    try:
        version = connection.execute("PRAGMA user_version").fetchone()[0]
        tables = {
            row[0]
            for row in connection.execute(
                "SELECT name FROM sqlite_master "
                "WHERE type = 'table' AND name NOT LIKE 'sqlite_%'"
            )
        }
        foreign_key_issues = connection.execute("PRAGMA foreign_key_check").fetchall()
    finally:
        connection.close()

    assert version == 1
    assert tables == EXPECTED_TABLES
    assert foreign_key_issues == []


def test_partial_unique_indexes_are_separate_and_conditioned(database_path: Path) -> None:
    init_db(database_path)
    connection = _sqlite_connect(database_path)
    try:
        index_sql = {
            row[0]: " ".join((row[1] or "").split())
            for row in connection.execute(
                "SELECT name, sql FROM sqlite_master WHERE type = 'index'"
            )
        }
        embedding_indexes = {
            row[1]: {"unique": bool(row[2]), "partial": bool(row[4])}
            for row in connection.execute("PRAGMA index_list('embeddings')")
        }
        version_indexes = {
            row[1]: {"unique": bool(row[2]), "partial": bool(row[4])}
            for row in connection.execute("PRAGMA index_list('embedding_versions')")
        }
    finally:
        connection.close()

    profile_index = index_sql["uq_embeddings_profile_version"]
    spark_index = index_sql["uq_embeddings_spark_version"]
    active_index = index_sql["uq_embedding_versions_one_active"]

    assert "WHERE profile_id IS NOT NULL" in profile_index
    assert "WHERE spark_id IS NOT NULL" in spark_index
    assert "profile_id" not in spark_index.split("WHERE")[0]
    assert "spark_id" not in profile_index.split("WHERE")[0]
    assert embedding_indexes["uq_embeddings_profile_version"] == {
        "unique": True,
        "partial": True,
    }
    assert embedding_indexes["uq_embeddings_spark_version"] == {
        "unique": True,
        "partial": True,
    }
    assert "WHERE state = 'active'" in active_index
    assert version_indexes["uq_embedding_versions_one_active"] == {
        "unique": True,
        "partial": True,
    }


def test_foreign_keys_are_enabled_and_enforced(database: Database) -> None:
    with database.session() as session:
        assert session.execute(text("PRAGMA foreign_keys")).scalar_one() == 1

    with pytest.raises(IntegrityError):
        with database.session() as session:
            session.add(_spark(owner_id="missing_profile"))
            session.flush()

    with database.session() as session:
        session.add(_profile())
        session.add(_spark())
    with pytest.raises(IntegrityError):
        with database.session() as session:
            session.execute(text("DELETE FROM profiles WHERE id = 'profile_a'"))
            session.flush()


def test_profile_embedding_is_unique_per_version(database: Database) -> None:
    with database.session() as session:
        session.add(_profile())
        session.add(_version("v1"))
        session.add(_version("v2"))
    with database.session() as session:
        session.add(_embedding(profile_id="profile_a", version_id="v1"))

    with pytest.raises(IntegrityError):
        with database.session() as session:
            session.add(_embedding(profile_id="profile_a", version_id="v1"))
            session.flush()

    with database.session() as session:
        session.add(_embedding(profile_id="profile_a", version_id="v2"))
    assert True


def test_spark_embedding_is_unique_per_version(database: Database) -> None:
    with database.session() as session:
        session.add(_profile())
        session.add(_spark())
        session.add(_version("v1"))
    with database.session() as session:
        session.add(_embedding(spark_id="spark_a", version_id="v1"))

    with pytest.raises(IntegrityError):
        with database.session() as session:
            session.add(_embedding(spark_id="spark_a", version_id="v1"))
            session.flush()


def test_profile_and_spark_embeddings_share_version_space(database: Database) -> None:
    with database.session() as session:
        session.add_all([_profile(), _spark(), _version("v1")])
    with database.session() as session:
        session.add_all(
            [
                _embedding(profile_id="profile_a", version_id="v1"),
                _embedding(spark_id="spark_a", version_id="v1"),
            ]
        )
    with database.session() as session:
        assert session.scalar(select(func.count()).select_from(Embedding)) == 2


def test_embedding_requires_exactly_one_entity(database: Database) -> None:
    with database.session() as session:
        session.add_all([_profile(), _spark(), _version("v1")])

    with pytest.raises(IntegrityError):
        with database.session() as session:
            session.add(_embedding(version_id="v1"))
            session.flush()

    with pytest.raises(IntegrityError):
        with database.session() as session:
            session.add(
                _embedding(
                    profile_id="profile_a", spark_id="spark_a", version_id="v1"
                )
            )
            session.flush()


def test_ready_embedding_requires_vector(database: Database) -> None:
    with database.session() as session:
        session.add_all([_profile(), _version("v1")])

    with pytest.raises(IntegrityError):
        with database.session() as session:
            session.add(
                _embedding(
                    profile_id="profile_a",
                    version_id="v1",
                    status="ready",
                    vector=None,
                )
            )
            session.flush()

    with database.session() as session:
        session.add(
            _embedding(
                profile_id="profile_a",
                version_id="v1",
                status="ready",
                vector=b"\x00" * (EMBEDDING_DIMENSIONS * 4),
            )
        )


def test_only_one_active_embedding_version(database: Database) -> None:
    with database.session() as session:
        session.add_all(
            [_version("v1", state="active"), _version("v2", state="building")]
        )

    with pytest.raises(IntegrityError):
        with database.session() as session:
            session.add(_version("v3", state="active"))
            session.flush()

    with database.session() as session:
        session.add(_version("v4", state="retired"))
    assert True


def test_unknown_newer_schema_version_is_refused(database_path: Path) -> None:
    connection = _sqlite_connect(database_path)
    try:
        connection.execute("PRAGMA user_version = 99")
        connection.commit()
    finally:
        connection.close()

    with pytest.raises(DatabaseVersionError):
        init_db(database_path)


def test_missing_database_is_not_created_by_session(tmp_path: Path) -> None:
    missing_path = tmp_path / "missing.db"
    database = Database(missing_path)
    try:
        with pytest.raises(DatabaseNotInitializedError):
            with database.session():
                pass
        assert not missing_path.exists()
    finally:
        database.dispose()
