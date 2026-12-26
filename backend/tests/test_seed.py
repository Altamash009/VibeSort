from __future__ import annotations

import json
from pathlib import Path

from sqlalchemy import select

from app import repository
from app.constants import COMMUNITIES, INTENTS
from app.db import Database, Profile, Spark
from app.services import DAY_MS, seed_demo_data, serialize_profile

FIXED_NOW_MS = 1_800_000_000_000
FIXTURES_DIR = Path(__file__).resolve().parent.parent / "fixtures"


def test_seed_creates_diverse_demo_data(database: Database) -> None:
    with database.session() as session:
        summary = seed_demo_data(session, FIXTURES_DIR, now_ms=FIXED_NOW_MS)

    assert summary.profiles_inserted == 8
    assert summary.profiles_skipped == 0
    assert summary.sparks_inserted == 14
    assert summary.sparks_skipped == 0
    assert summary.total_profiles == 8
    assert summary.total_sparks == 14

    with database.session() as session:
        profiles = session.scalars(select(Profile)).all()
        sparks = session.scalars(select(Spark)).all()
        status_counts = repository.count_sparks_by_status(session)
        published_count = repository.count_published_sparks(session)

        profile_communities = {
            community
            for profile in profiles
            for community in json.loads(profile.communities)
        }
        spark_communities = {spark.community for spark in sparks}
        profile_intents = {
            intent for profile in profiles for intent in json.loads(profile.intents)
        }
        profile_offered = {
            skill for profile in profiles for skill in json.loads(profile.offered_skills)
        }
        spark_needed = {
            skill for spark in sparks for skill in json.loads(spark.needed_skills)
        }

        maya = repository.get_profile(session, "profile_maya_chen")
        assert maya is not None
        assert maya.last_active_at == FIXED_NOW_MS - round(0.2 * DAY_MS)
        maya_public = serialize_profile(maya)

    assert set(profile_communities) == set(COMMUNITIES)
    assert set(spark_communities) == set(COMMUNITIES)
    assert set(profile_intents) == set(INTENTS)
    assert profile_offered & spark_needed
    assert published_count == 12
    assert status_counts == {"published": 12, "draft": 1, "closed": 1}

    drafts = [spark for spark in sparks if spark.status == "draft"]
    closed = [spark for spark in sparks if spark.status == "closed"]
    assert len(drafts) == 1 and drafts[0].published_at is None
    assert len(closed) == 1 and closed[0].published_at is not None
    assert all(
        spark.published_at is not None for spark in sparks if spark.status == "published"
    )
    assert maya_public["offered_skills"][0] == "React"
    assert maya_public["seeking_skills"] == [
        "Product Strategy",
        "User Research",
        "Fundraising",
    ]
    assert maya_public["discoverable"] is True


def test_seed_is_idempotent_and_preserves_user_content(database: Database) -> None:
    with database.session() as session:
        first = seed_demo_data(session, FIXTURES_DIR, now_ms=FIXED_NOW_MS)
    assert first.profiles_inserted == 8
    assert first.sparks_inserted == 14

    with database.session() as session:
        maya = repository.get_profile(session, "profile_maya_chen")
        assert maya is not None
        maya.bio = "Edited by the demo user."
        session.add(
            Profile(
                id="profile_user_created",
                display_name="User Created Profile",
                created_at=FIXED_NOW_MS,
                updated_at=FIXED_NOW_MS,
            )
        )
        session.add(
            Spark(
                id="spark_user_created",
                owner_id="profile_user_created",
                title="User-created Spark",
                description="This record must survive a repeat seed.",
                intent="learn_together",
                community="coders",
                created_at=FIXED_NOW_MS,
                updated_at=FIXED_NOW_MS,
            )
        )

    with database.session() as session:
        second = seed_demo_data(
            session, FIXTURES_DIR, now_ms=FIXED_NOW_MS + 10 * DAY_MS
        )

    assert second.profiles_inserted == 0
    assert second.profiles_skipped == 8
    assert second.sparks_inserted == 0
    assert second.sparks_skipped == 14
    assert second.total_profiles == 9
    assert second.total_sparks == 15

    with database.session() as session:
        assert repository.count_profiles(session) == 9
        assert repository.count_sparks(session) == 15
        maya = repository.get_profile(session, "profile_maya_chen")
        assert maya is not None and maya.bio == "Edited by the demo user."
        assert repository.get_profile(session, "profile_user_created") is not None
        assert session.get(Spark, "spark_user_created") is not None


def test_seed_rejects_missing_fixture_file(database: Database, tmp_path: Path) -> None:
    with database.session() as session:
        try:
            seed_demo_data(session, tmp_path, now_ms=FIXED_NOW_MS)
        except ValueError as exc:
            assert "Fixture file not found" in str(exc)
        else:
            raise AssertionError("Expected a missing-fixture ValueError")
