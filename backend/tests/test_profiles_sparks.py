from __future__ import annotations

import time


def _login(client, profile_id: str) -> dict:
    response = client.post("/api/session", json={"profile_id": profile_id})
    assert response.status_code == 200
    return response.get_json()["profile"]


def _valid_spark_payload() -> dict:
    return {
        "title": "Looking for a study buddy for a data structures series",
        "description": "I am working through graph algorithms and want a partner for weekly problem-solving sessions.",
        "needed_skills": ["Algorithms", "Graph Theory"],
        "offered_skills": ["Python", "Study Planning"],
        "topics": ["Algorithms", "Learning"],
        "intent": "learn_together",
        "community": "coders",
    }


def _assert_validation_error(
    response, *, field: str | None = None, code: str = "validation_error", status: int = 400
) -> dict:
    assert response.status_code == status
    payload = response.get_json()
    assert payload["error"]["code"] == code
    if field is not None:
        assert payload["error"]["details"]["field"] == field
    return payload["error"]


def test_profile_and_spark_mutations_require_demo_session(seeded_app) -> None:
    client = seeded_app.test_client()

    for response in (
        client.get("/api/me/profile"),
        client.patch("/api/me/profile", json={"bio": "No session"}),
        client.post("/api/sparks", json=_valid_spark_payload()),
        client.get("/api/me/sparks"),
        client.patch("/api/sparks/spark_junior_dev_portfolio", json={"title": "Nope"}),
    ):
        _assert_validation_error(response, code="authentication_required", status=401)

    public = client.get("/api/sparks")
    assert public.status_code == 200
    assert public.get_json()["count"] == 12


def test_get_and_patch_my_profile_persists_and_updates_session(seeded_app) -> None:
    client = seeded_app.test_client()
    _login(client, "profile_maya_chen")

    before = client.get("/api/me/profile")
    assert before.status_code == 200
    original = before.get_json()["profile"]
    assert original["id"] == "profile_maya_chen"

    updated_payload = {
        "display_name": "  Maya   Chen-Rivera ",
        "bio": "  Updated bio.\nSecond line.  ",
        "offered_skills": [" React ", "TypeScript", "react", " Accessibility "],
        "seeking_skills": ["Product Strategy", "User Research"],
        "interests": ["Civic Tech", "Hackathons"],
        "goals": "Ship the neighborhood repair map.",
        "intents": ["team_up", "cofound", "team_up"],
        "communities": ["coders", "entrepreneurs"],
        "discoverable": False,
    }
    response = client.patch("/api/me/profile", json=updated_payload)
    assert response.status_code == 200
    profile = response.get_json()["profile"]

    assert profile["id"] == "profile_maya_chen"
    assert profile["display_name"] == "Maya Chen-Rivera"
    assert profile["bio"] == "Updated bio.\nSecond line."
    assert profile["goals"] == "Ship the neighborhood repair map."
    assert profile["offered_skills"] == ["React", "TypeScript", "Accessibility"]
    assert profile["seeking_skills"] == ["Product Strategy", "User Research"]
    assert profile["interests"] == ["Civic Tech", "Hackathons"]
    assert profile["intents"] == ["team_up", "cofound"]
    assert profile["communities"] == ["coders", "entrepreneurs"]
    assert profile["discoverable"] is False
    assert profile["moderation_state"] == "allowed"
    assert profile["created_at"] == original["created_at"]
    assert profile["updated_at"] == profile["last_active_at"]
    assert profile["updated_at"] > profile["created_at"]

    session_profile = client.get("/api/session").get_json()["profile"]
    assert session_profile["display_name"] == "Maya Chen-Rivera"
    directory = client.get("/api/profiles").get_json()["profiles"]
    by_id = {item["id"]: item for item in directory}
    assert by_id["profile_maya_chen"]["offered_skills"] == [
        "React",
        "TypeScript",
        "Accessibility",
    ]
    assert by_id["profile_omar_haddad"]["display_name"] == "Omar Haddad"

    fresh_client = seeded_app.test_client()
    _login(fresh_client, "profile_maya_chen")
    persisted = fresh_client.get("/api/me/profile").get_json()["profile"]
    assert persisted["display_name"] == "Maya Chen-Rivera"
    assert persisted["discoverable"] is False

    cleared = fresh_client.patch(
        "/api/me/profile", json={"bio": "   ", "offered_skills": []}
    )
    assert cleared.status_code == 200
    cleared_profile = cleared.get_json()["profile"]
    assert cleared_profile["bio"] == ""
    assert cleared_profile["offered_skills"] == []
    assert cleared_profile["display_name"] == "Maya Chen-Rivera"


def test_patch_profile_validates_input_and_protects_server_fields(seeded_app) -> None:
    client = seeded_app.test_client()
    _login(client, "profile_maya_chen")
    original = client.get("/api/me/profile").get_json()["profile"]

    too_many_skills = [f"Skill {index}" for index in range(21)]
    cases: list[tuple[dict, str | None]] = [
        ({}, None),
        ({"display_name": "   "}, "display_name"),
        ({"display_name": "x" * 81}, "display_name"),
        ({"display_name": 42}, "display_name"),
        ({"bio": 123}, "bio"),
        ({"bio": "x" * 601}, "bio"),
        ({"goals": ["not", "text"]}, "goals"),
        ({"offered_skills": "React"}, "offered_skills"),
        ({"offered_skills": ["React", "   "]}, "offered_skills"),
        ({"offered_skills": [123]}, "offered_skills"),
        ({"offered_skills": ["x" * 61]}, "offered_skills"),
        ({"offered_skills": too_many_skills}, "offered_skills"),
        ({"intents": ["world_domination"]}, "intents"),
        ({"intents": "team_up"}, "intents"),
        ({"communities": ["coders", "aliens"]}, "communities"),
        ({"discoverable": 1}, "discoverable"),
        ({"discoverable": "yes"}, "discoverable"),
        ({"id": "profile_other"}, "id"),
        ({"moderation_state": "blocked"}, "moderation_state"),
        ({"created_at": 123}, "created_at"),
        ({"last_active_at": 123}, "last_active_at"),
        ({"unexpected": True}, "unexpected"),
    ]

    for payload, field in cases:
        response = client.patch("/api/me/profile", json=payload)
        error = _assert_validation_error(response, field=field)
        if field == "id":
            assert "cannot be changed" in error["message"]

    invalid_json = client.patch(
        "/api/me/profile", data="not json", content_type="application/json"
    )
    _assert_validation_error(invalid_json, code="invalid_json", status=400)
    list_body = client.patch("/api/me/profile", json=["profile_maya_chen"])
    _assert_validation_error(list_body, code="invalid_json", status=400)

    after = client.get("/api/me/profile").get_json()["profile"]
    assert after == original


def test_published_sparks_listing_and_filters(seeded_app) -> None:
    client = seeded_app.test_client()

    response = client.get("/api/sparks")
    assert response.status_code == 200
    payload = response.get_json()
    assert payload["count"] == 12
    assert len(payload["sparks"]) == 12
    assert all(spark["status"] == "published" for spark in payload["sparks"])
    assert all(
        spark["moderation_state"] == "allowed" for spark in payload["sparks"]
    )
    ids = {spark["id"] for spark in payload["sparks"]}
    assert "spark_react_civic_hackathon" in ids
    assert "spark_junior_dev_portfolio" not in ids
    assert "spark_old_game_jam_team" not in ids

    published_times = [spark["published_at"] for spark in payload["sparks"]]
    assert all(value is not None for value in published_times)
    assert published_times == sorted(published_times, reverse=True)

    sample = payload["sparks"][0]
    assert set(sample) == {
        "id",
        "owner_id",
        "title",
        "description",
        "needed_skills",
        "offered_skills",
        "topics",
        "intent",
        "community",
        "status",
        "moderation_state",
        "created_at",
        "updated_at",
        "published_at",
    }

    entrepreneurs = client.get("/api/sparks?community=entrepreneurs").get_json()
    assert entrepreneurs["count"] == 4
    assert all(spark["community"] == "entrepreneurs" for spark in entrepreneurs["sparks"])

    mentor = client.get(
        "/api/sparks?community=coders&intent=seek_mentor"
    ).get_json()
    assert mentor["count"] == 1
    assert mentor["sparks"][0]["id"] == "spark_ml_portfolio_mentor"

    cofounders = client.get("/api/sparks?intent=cofound").get_json()
    assert cofounders["count"] == 2
    assert {spark["id"] for spark in cofounders["sparks"]} == {
        "spark_climate_cofounder",
        "spark_growth_cofounder",
    }

    no_matches = client.get(
        "/api/sparks?community=gamers&intent=cofound"
    ).get_json()
    assert no_matches == {"sparks": [], "count": 0}

    _assert_validation_error(
        client.get("/api/sparks?community=wizards"), field="community"
    )
    _assert_validation_error(
        client.get("/api/sparks?intent=world_domination"), field="intent"
    )
    _assert_validation_error(client.get("/api/sparks?community="), field="community")
    _assert_validation_error(client.get("/api/sparks?intent="), field="intent")


def test_create_spark_derives_owner_starts_as_draft_and_persists(seeded_app) -> None:
    anonymous = seeded_app.test_client()
    _assert_validation_error(
        anonymous.post("/api/sparks", json=_valid_spark_payload()),
        code="authentication_required",
        status=401,
    )

    client = seeded_app.test_client()
    _login(client, "profile_maya_chen")
    before_ms = int(time.time() * 1000)
    payload = _valid_spark_payload()
    payload["title"] = "  Looking   for a study buddy for a data structures series "
    payload["needed_skills"] = [" Algorithms ", "Graph Theory", "algorithms"]
    response = client.post("/api/sparks", json=payload)
    after_ms = int(time.time() * 1000)
    assert response.status_code == 201
    spark = response.get_json()["spark"]

    assert spark["id"].startswith("spark_")
    assert spark["owner_id"] == "profile_maya_chen"
    assert spark["title"] == "Looking for a study buddy for a data structures series"
    assert spark["description"] == payload["description"]
    assert spark["needed_skills"] == ["Algorithms", "Graph Theory"]
    assert spark["offered_skills"] == ["Python", "Study Planning"]
    assert spark["topics"] == ["Algorithms", "Learning"]
    assert spark["intent"] == "learn_together"
    assert spark["community"] == "coders"
    assert spark["status"] == "draft"
    assert spark["moderation_state"] == "allowed"
    assert spark["published_at"] is None
    assert before_ms <= spark["created_at"] <= after_ms
    assert spark["updated_at"] == spark["created_at"]

    own = client.get("/api/me/sparks").get_json()
    assert own["count"] == 3
    assert spark["id"] in {item["id"] for item in own["sparks"]}
    assert client.get("/api/me/sparks?status=draft").get_json()["count"] == 2

    public = client.get("/api/sparks").get_json()
    assert public["count"] == 12
    assert spark["id"] not in {item["id"] for item in public["sparks"]}

    owner_detail = client.get(f"/api/sparks/{spark['id']}")
    assert owner_detail.status_code == 200
    assert owner_detail.get_json()["spark"]["id"] == spark["id"]

    other_client = seeded_app.test_client()
    _login(other_client, "profile_omar_haddad")
    assert other_client.get(f"/api/sparks/{spark['id']}").status_code == 404
    assert spark["id"] not in {
        item["id"] for item in other_client.get("/api/me/sparks").get_json()["sparks"]
    }

    health = client.get("/api/health").get_json()["database"]
    assert health["sparks"] == 15
    assert health["published_sparks"] == 12
    assert health["spark_status_counts"] == {
        "published": 12,
        "draft": 2,
        "closed": 1,
    }
    profile = client.get("/api/me/profile").get_json()["profile"]
    assert profile["last_active_at"] == spark["created_at"]


def test_create_spark_rejects_protected_fields(seeded_app) -> None:
    client = seeded_app.test_client()
    _login(client, "profile_maya_chen")
    assert client.get("/api/me/sparks").get_json()["count"] == 2

    cases = [
        ({"owner_id": "profile_omar_haddad"}, "owner_id"),
        ({"status": "published"}, "status"),
        ({"moderation_state": "blocked"}, "moderation_state"),
        ({"published_at": 123}, "published_at"),
        ({"id": "spark_chosen_by_client"}, "id"),
        ({"created_at": 123}, "created_at"),
    ]
    for override, field in cases:
        payload = {**_valid_spark_payload(), **override}
        error = _assert_validation_error(
            client.post("/api/sparks", json=payload), field=field
        )
        if field == "owner_id":
            assert "demo session" in error["message"]
        if field == "status":
            assert "start as drafts" in error["message"]

    assert client.get("/api/me/sparks").get_json()["count"] == 2
    assert client.get("/api/sparks").get_json()["count"] == 12


def test_create_spark_validates_fields_and_allows_minimal_drafts(seeded_app) -> None:
    client = seeded_app.test_client()
    _login(client, "profile_maya_chen")
    base = _valid_spark_payload()

    cases: list[tuple[dict, str]] = [
        ({key: value for key, value in base.items() if key != "title"}, "title"),
        ({**base, "title": "   "}, "title"),
        ({**base, "title": "x" * 121}, "title"),
        ({**base, "title": 12}, "title"),
        ({key: value for key, value in base.items() if key != "description"}, "description"),
        ({**base, "description": "   "}, "description"),
        ({**base, "description": "x" * 2001}, "description"),
        ({key: value for key, value in base.items() if key != "intent"}, "intent"),
        ({**base, "intent": "conquer"}, "intent"),
        ({key: value for key, value in base.items() if key != "community"}, "community"),
        ({**base, "community": "tourists"}, "community"),
        ({**base, "needed_skills": "Algorithms"}, "needed_skills"),
        ({**base, "needed_skills": ["Algorithms", ""]}, "needed_skills"),
        ({**base, "offered_skills": [1]}, "offered_skills"),
        ({**base, "topics": ["x" * 61]}, "topics"),
        ({**base, "topics": [f"Topic {i}" for i in range(21)]}, "topics"),
        ({**base, "unexpected": "value"}, "unexpected"),
    ]
    for payload, field in cases:
        _assert_validation_error(client.post("/api/sparks", json=payload), field=field)

    _assert_validation_error(
        client.post("/api/sparks", data="not json", content_type="application/json"),
        code="invalid_json",
        status=400,
    )
    _assert_validation_error(
        client.post("/api/sparks", json=["not", "an", "object"]),
        code="invalid_json",
        status=400,
    )
    assert client.get("/api/me/sparks").get_json()["count"] == 2

    minimal = {
        "title": "A minimal draft",
        "description": "Details will be filled in later.",
        "intent": "team_up",
        "community": "coders",
    }
    response = client.post("/api/sparks", json=minimal)
    assert response.status_code == 201
    spark = response.get_json()["spark"]
    assert spark["status"] == "draft"
    assert spark["needed_skills"] == []
    assert spark["offered_skills"] == []
    assert spark["topics"] == []
    assert spark["published_at"] is None


def test_spark_detail_visibility_rules(seeded_app) -> None:
    maya = seeded_app.test_client()
    _login(maya, "profile_maya_chen")
    omar = seeded_app.test_client()
    _login(omar, "profile_omar_haddad")
    diego = seeded_app.test_client()
    _login(diego, "profile_diego_santos")
    anonymous = seeded_app.test_client()

    assert (
        maya.get("/api/sparks/spark_junior_dev_portfolio").get_json()["spark"]["status"]
        == "draft"
    )

    omar_draft = omar.post(
        "/api/sparks",
        json={**_valid_spark_payload(), "title": "Omar's private draft"},
    ).get_json()["spark"]
    assert maya.get(f"/api/sparks/{omar_draft['id']}").status_code == 404
    assert anonymous.get(f"/api/sparks/{omar_draft['id']}").status_code == 404

    closed = diego.get("/api/sparks/spark_old_game_jam_team")
    assert closed.status_code == 200
    assert closed.get_json()["spark"]["status"] == "closed"
    assert maya.get("/api/sparks/spark_old_game_jam_team").status_code == 404
    assert anonymous.get("/api/sparks/spark_old_game_jam_team").status_code == 404

    public = anonymous.get("/api/sparks/spark_react_civic_hackathon")
    assert public.status_code == 200
    assert public.get_json()["spark"]["status"] == "published"

    missing = anonymous.get("/api/sparks/spark_does_not_exist")
    _assert_validation_error(missing, code="spark_not_found", status=404)


def test_owner_can_edit_draft_and_failed_edits_do_not_mutate(seeded_app) -> None:
    client = seeded_app.test_client()
    _login(client, "profile_maya_chen")
    initial = client.get("/api/sparks/spark_junior_dev_portfolio").get_json()["spark"]

    before_edit = int(time.time() * 1000)
    response = client.patch(
        "/api/sparks/spark_junior_dev_portfolio",
        json={
            "title": "  Portfolio clinic for early-career developers ",
            "needed_skills": ["UI/UX Design", "Storytelling", "ui/ux design"],
            "topics": ["Portfolios", "Career Growth"],
        },
    )
    after_edit = int(time.time() * 1000)
    assert response.status_code == 200
    updated = response.get_json()["spark"]
    assert updated["title"] == "Portfolio clinic for early-career developers"
    assert updated["needed_skills"] == ["UI/UX Design", "Storytelling"]
    assert updated["topics"] == ["Portfolios", "Career Growth"]
    assert updated["description"] == initial["description"]
    assert updated["offered_skills"] == initial["offered_skills"]
    assert updated["intent"] == initial["intent"]
    assert updated["community"] == initial["community"]
    assert updated["owner_id"] == "profile_maya_chen"
    assert updated["status"] == "draft"
    assert updated["published_at"] is None
    assert updated["created_at"] == initial["created_at"]
    assert before_edit <= updated["updated_at"] <= after_edit

    _assert_validation_error(
        client.patch("/api/sparks/spark_junior_dev_portfolio", json={}),
    )
    _assert_validation_error(
        client.patch(
            "/api/sparks/spark_junior_dev_portfolio", json={"title": "   "}
        ),
        field="title",
    )
    _assert_validation_error(
        client.patch(
            "/api/sparks/spark_junior_dev_portfolio",
            json={"owner_id": "profile_omar_haddad"},
        ),
        field="owner_id",
    )
    _assert_validation_error(
        client.patch(
            "/api/sparks/spark_junior_dev_portfolio",
            data="not json",
            content_type="application/json",
        ),
        code="invalid_json",
        status=400,
    )

    after = client.get("/api/sparks/spark_junior_dev_portfolio").get_json()["spark"]
    assert after == updated


def test_owner_can_publish_draft_and_edit_published_spark_preserving_timestamp(
    seeded_app,
) -> None:
    client = seeded_app.test_client()
    _login(client, "profile_maya_chen")
    spark_id = "spark_junior_dev_portfolio"

    assert client.get("/api/sparks").get_json()["count"] == 12
    before_ms = int(time.time() * 1000)
    response = client.patch(
        f"/api/sparks/{spark_id}", json={"status": "published"}
    )
    after_ms = int(time.time() * 1000)
    assert response.status_code == 200
    spark = response.get_json()["spark"]
    assert spark["status"] == "published"
    assert spark["published_at"] is not None
    assert before_ms <= spark["published_at"] <= after_ms
    assert spark["updated_at"] == spark["published_at"]

    public = client.get("/api/sparks").get_json()
    assert public["count"] == 13
    assert spark_id in {item["id"] for item in public["sparks"]}

    assert client.get("/api/me/sparks?status=draft").get_json() == {
        "sparks": [],
        "count": 0,
    }
    published_ids = {
        item["id"]
        for item in client.get("/api/me/sparks?status=published").get_json()["sparks"]
    }
    assert spark_id in published_ids

    health = client.get("/api/health").get_json()["database"]
    assert health["sparks"] == 14
    assert health["published_sparks"] == 13
    assert health["spark_status_counts"] == {"published": 13, "closed": 1}

    original_published_at = spark["published_at"]
    edit = client.patch(
        f"/api/sparks/{spark_id}",
        json={
            "title": "Portfolio clinic for early-career developers",
            "offered_skills": ["React", "TypeScript", "Mentorship"],
        },
    )
    assert edit.status_code == 200
    edited = edit.get_json()["spark"]
    assert edited["status"] == "published"
    assert edited["title"] == "Portfolio clinic for early-career developers"
    assert edited["offered_skills"] == ["React", "TypeScript", "Mentorship"]
    assert edited["needed_skills"] == spark["needed_skills"]
    assert edited["published_at"] == original_published_at
    assert edited["created_at"] == spark["created_at"]

    public_item = next(
        item
        for item in client.get("/api/sparks").get_json()["sparks"]
        if item["id"] == spark_id
    )
    assert public_item["title"] == "Portfolio clinic for early-career developers"
    assert public_item["published_at"] == original_published_at


def test_publish_requires_skills_and_rejects_invalid_requests_atomically(
    seeded_app,
) -> None:
    client = seeded_app.test_client()
    _login(client, "profile_maya_chen")
    minimal = {
        "title": "Original incomplete draft",
        "description": "This draft needs both sides of the skill exchange before publishing.",
        "intent": "learn_together",
        "community": "coders",
    }
    created = client.post("/api/sparks", json=minimal).get_json()["spark"]
    spark_id = created["id"]

    response = client.patch(
        f"/api/sparks/{spark_id}",
        json={"title": "Should not be saved", "status": "published"},
    )
    error = _assert_validation_error(
        response, code="spark_incomplete", status=400
    )
    assert error["details"]["missing"] == ["needed_skills", "offered_skills"]
    assert "at least one needed skill and at least one offered skill" in error["message"]

    unchanged = client.get(f"/api/sparks/{spark_id}").get_json()["spark"]
    assert unchanged["title"] == "Original incomplete draft"
    assert unchanged["status"] == "draft"
    assert unchanged["needed_skills"] == []
    assert unchanged["offered_skills"] == []
    assert unchanged["published_at"] is None

    response = client.patch(
        f"/api/sparks/{spark_id}",
        json={"needed_skills": ["Algorithms"], "status": "published"},
    )
    error = _assert_validation_error(
        response, code="spark_incomplete", status=400
    )
    assert error["details"]["missing"] == ["offered_skills"]
    halfway = client.get(f"/api/sparks/{spark_id}").get_json()["spark"]
    assert halfway["needed_skills"] == []
    assert halfway["status"] == "draft"

    response = client.patch(
        f"/api/sparks/{spark_id}",
        json={"offered_skills": ["Python"], "status": "published"},
    )
    error = _assert_validation_error(
        response, code="spark_incomplete", status=400
    )
    assert error["details"]["missing"] == ["needed_skills"]
    halfway = client.get(f"/api/sparks/{spark_id}").get_json()["spark"]
    assert halfway["offered_skills"] == []
    assert halfway["status"] == "draft"

    published = client.patch(
        f"/api/sparks/{spark_id}",
        json={
            "needed_skills": ["Algorithms"],
            "offered_skills": ["Python"],
            "status": "published",
        },
    )
    assert published.status_code == 200
    spark = published.get_json()["spark"]
    assert spark["status"] == "published"
    assert spark["needed_skills"] == ["Algorithms"]
    assert spark["offered_skills"] == ["Python"]
    assert spark["published_at"] is not None


def test_spark_ownership_is_enforced_for_edits_and_transitions(seeded_app) -> None:
    maya = seeded_app.test_client()
    _login(maya, "profile_maya_chen")
    omar = seeded_app.test_client()
    _login(omar, "profile_omar_haddad")
    before = maya.get("/api/sparks/spark_junior_dev_portfolio").get_json()["spark"]

    response = omar.patch(
        "/api/sparks/spark_junior_dev_portfolio", json={"title": "Hijacked draft"}
    )
    _assert_validation_error(response, code="spark_not_owner", status=403)

    response = omar.patch(
        "/api/sparks/spark_junior_dev_portfolio", json={"status": "published"}
    )
    _assert_validation_error(response, code="spark_not_owner", status=403)

    response = omar.patch(
        "/api/sparks/spark_react_civic_hackathon", json={"status": "closed"}
    )
    _assert_validation_error(response, code="spark_not_owner", status=403)

    response = maya.patch(
        "/api/sparks/spark_climate_cofounder", json={"title": "Not Maya's Spark"}
    )
    _assert_validation_error(response, code="spark_not_owner", status=403)

    _assert_validation_error(
        maya.patch(
            "/api/sparks/spark_junior_dev_portfolio",
            json={"owner_id": "profile_omar_haddad"},
        ),
        field="owner_id",
    )

    missing = maya.patch("/api/sparks/spark_missing", json={"title": "Nothing"})
    _assert_validation_error(missing, code="spark_not_found", status=404)

    anonymous = seeded_app.test_client()
    _assert_validation_error(
        anonymous.patch("/api/sparks/spark_junior_dev_portfolio", json={"title": "No"}),
        code="authentication_required",
        status=401,
    )

    after = maya.get("/api/sparks/spark_junior_dev_portfolio").get_json()["spark"]
    assert after == before
    assert maya.get("/api/sparks").get_json()["count"] == 12
    assert (
        maya.get("/api/sparks/spark_climate_cofounder").get_json()["spark"]["status"]
        == "published"
    )


def test_closing_sparks_preserves_history_and_blocks_edits_and_reopen(seeded_app) -> None:
    client = seeded_app.test_client()
    _login(client, "profile_maya_chen")
    draft_id = "spark_junior_dev_portfolio"
    published_id = "spark_react_civic_hackathon"

    _assert_validation_error(
        client.patch(f"/api/sparks/{draft_id}", json={"status": "deleted"}),
        field="status",
    )
    assert client.get(f"/api/sparks/{draft_id}").get_json()["spark"]["status"] == "draft"

    closed_draft_response = client.patch(
        f"/api/sparks/{draft_id}", json={"status": "closed"}
    )
    assert closed_draft_response.status_code == 200
    closed_draft = closed_draft_response.get_json()["spark"]
    assert closed_draft["status"] == "closed"
    assert closed_draft["published_at"] is None
    assert client.get("/api/sparks").get_json()["count"] == 12

    other_client = seeded_app.test_client()
    _login(other_client, "profile_omar_haddad")
    assert other_client.get(f"/api/sparks/{draft_id}").status_code == 404
    assert seeded_app.test_client().get(f"/api/sparks/{draft_id}").status_code == 404

    before_publish = client.get(f"/api/sparks/{published_id}").get_json()["spark"]
    assert before_publish["published_at"] is not None

    response = client.patch(
        f"/api/sparks/{published_id}", json={"status": "draft"}
    )
    _assert_validation_error(
        response, code="invalid_status_transition", status=409
    )
    still_published = client.get(f"/api/sparks/{published_id}").get_json()["spark"]
    assert still_published["status"] == "published"
    assert still_published["published_at"] == before_publish["published_at"]

    closed_published_response = client.patch(
        f"/api/sparks/{published_id}", json={"status": "closed"}
    )
    assert closed_published_response.status_code == 200
    closed_published = closed_published_response.get_json()["spark"]
    assert closed_published["status"] == "closed"
    assert closed_published["published_at"] == before_publish["published_at"]
    assert closed_published["title"] == before_publish["title"]
    assert closed_published["description"] == before_publish["description"]

    public = client.get("/api/sparks").get_json()
    assert public["count"] == 11
    assert published_id not in {item["id"] for item in public["sparks"]}
    assert client.get(f"/api/sparks/{published_id}").status_code == 200
    assert other_client.get(f"/api/sparks/{published_id}").status_code == 404

    for response in (
        client.patch(f"/api/sparks/{published_id}", json={"title": "Reopened"}),
        client.patch(f"/api/sparks/{published_id}", json={"status": "published"}),
        client.patch(f"/api/sparks/{draft_id}", json={"status": "draft"}),
    ):
        _assert_validation_error(response, code="spark_closed", status=409)

    after_close = client.get(f"/api/sparks/{published_id}").get_json()["spark"]
    assert after_close == closed_published

    mine = client.get("/api/me/sparks").get_json()
    assert mine["count"] == 2
    assert {item["id"] for item in mine["sparks"]} == {draft_id, published_id}
    assert all(item["status"] == "closed" for item in mine["sparks"])
    assert client.get("/api/me/sparks?status=closed").get_json()["count"] == 2
    assert client.get("/api/me/sparks?status=published").get_json() == {
        "sparks": [],
        "count": 0,
    }

    health = client.get("/api/health").get_json()["database"]
    assert health["sparks"] == 14
    assert health["published_sparks"] == 11
    assert health["spark_status_counts"] == {"published": 11, "closed": 3}

    fresh_client = seeded_app.test_client()
    _login(fresh_client, "profile_maya_chen")
    assert fresh_client.get("/api/me/sparks?status=closed").get_json()["count"] == 2
    assert fresh_client.get("/api/sparks").get_json()["count"] == 11


def test_my_sparks_lists_only_owned_records_and_supports_status_filters(
    seeded_app,
) -> None:
    anonymous = seeded_app.test_client()
    _assert_validation_error(
        anonymous.get("/api/me/sparks"),
        code="authentication_required",
        status=401,
    )

    maya = seeded_app.test_client()
    _login(maya, "profile_maya_chen")
    all_sparks = maya.get("/api/me/sparks").get_json()
    assert all_sparks["count"] == 2
    assert {item["id"] for item in all_sparks["sparks"]} == {
        "spark_react_civic_hackathon",
        "spark_junior_dev_portfolio",
    }
    assert all(item["owner_id"] == "profile_maya_chen" for item in all_sparks["sparks"])

    drafts = maya.get("/api/me/sparks?status=draft").get_json()
    assert drafts["count"] == 1
    assert drafts["sparks"][0]["id"] == "spark_junior_dev_portfolio"
    published = maya.get("/api/me/sparks?status=published").get_json()
    assert published["count"] == 1
    assert published["sparks"][0]["id"] == "spark_react_civic_hackathon"
    closed = maya.get("/api/me/sparks?status=closed").get_json()
    assert closed == {"sparks": [], "count": 0}

    for status in ("deleted", "archived", ""):
        _assert_validation_error(
            maya.get(f"/api/me/sparks?status={status}"), field="status"
        )

    diego = seeded_app.test_client()
    _login(diego, "profile_diego_santos")
    diego_all = diego.get("/api/me/sparks").get_json()
    assert {item["id"] for item in diego_all["sparks"]} == {
        "spark_cozy_horror_game",
        "spark_old_game_jam_team",
    }
    diego_closed = diego.get("/api/me/sparks?status=closed").get_json()
    assert diego_closed["count"] == 1
    assert diego_closed["sparks"][0]["id"] == "spark_old_game_jam_team"
    assert diego.get("/api/me/sparks?status=draft").get_json() == {
        "sparks": [],
        "count": 0,
    }


def test_spark_lifecycle_persists_across_clients_and_ai_status_stays_honest(
    seeded_app,
) -> None:
    author = seeded_app.test_client()
    _login(author, "profile_omar_haddad")
    created = author.post("/api/sparks", json=_valid_spark_payload())
    assert created.status_code == 201
    spark_id = created.get_json()["spark"]["id"]

    published = author.patch(
        f"/api/sparks/{spark_id}", json={"status": "published"}
    )
    assert published.status_code == 200
    assert published.get_json()["spark"]["status"] == "published"

    fresh_client = seeded_app.test_client()
    _login(fresh_client, "profile_omar_haddad")
    own = fresh_client.get(f"/api/me/sparks?status=published").get_json()
    assert spark_id in {item["id"] for item in own["sparks"]}
    assert fresh_client.get(f"/api/sparks/{spark_id}").status_code == 200

    public_ids = {
        item["id"]
        for item in fresh_client.get("/api/sparks").get_json()["sparks"]
    }
    assert spark_id in public_ids

    health = fresh_client.get("/api/health").get_json()
    assert health["database"]["schema_version"] == 1
    assert health["database"]["sparks"] == 15
    assert health["database"]["published_sparks"] == 13
    assert health["encoder"]["status"] == "not_prepared"
    assert health["encoder"]["prepared"] is False
    assert health["vector_search"] == {"status": "not_implemented"}
    assert health["active_embedding_version_id"] is None
