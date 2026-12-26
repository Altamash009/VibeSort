from __future__ import annotations

from pathlib import Path

from app import create_app


def test_health_reports_foundation_status_honestly(seeded_app) -> None:
    client = seeded_app.test_client()
    response = client.get("/api/health")
    assert response.status_code == 200
    payload = response.get_json()

    assert payload["status"] == "ok"
    assert payload["service"] == "vibesort-api"
    assert payload["database"]["status"] == "ok"
    assert payload["database"]["schema_version"] == 1
    assert payload["database"]["profiles"] == 8
    assert payload["database"]["sparks"] == 14
    assert payload["database"]["published_sparks"] == 12
    assert payload["database"]["spark_status_counts"] == {
        "published": 12,
        "draft": 1,
        "closed": 1,
    }
    assert payload["encoder"]["status"] == "not_prepared"
    assert payload["encoder"]["prepared"] is False
    assert payload["encoder"]["model_id"] == "sentence-transformers/all-MiniLM-L6-v2"
    assert payload["encoder"]["dimensions"] == 384
    assert payload["vector_search"] == {"status": "not_implemented"}
    assert payload["active_embedding_version_id"] is None
    assert payload["embedding_coverage"]["profiles"] == {
        "total": 8,
        "ready": 0,
        "pending": 0,
        "failed": 0,
        "missing": 8,
    }
    assert payload["embedding_coverage"]["sparks"] == {
        "total": 14,
        "ready": 0,
        "pending": 0,
        "failed": 0,
        "missing": 14,
    }


def test_health_returns_503_when_database_is_not_initialized(tmp_path: Path) -> None:
    application = create_app(
        {
            "TESTING": True,
            "DATABASE_PATH": str(tmp_path / "not_created.db"),
            "INSTANCE_PATH": str(tmp_path / "instance"),
            "SECRET_KEY": "test-secret",
        }
    )
    try:
        client = application.test_client()
        response = client.get("/api/health")
        assert response.status_code == 503
        assert response.get_json()["status"] == "error"
        assert response.get_json()["error"]["code"] == "database_unavailable"

        profiles_response = client.get("/api/profiles")
        assert profiles_response.status_code == 503
        assert (
            profiles_response.get_json()["error"]["code"]
            == "database_not_initialized"
        )
    finally:
        application.extensions["vibesort_db"].dispose()


def test_profiles_directory_lists_seeded_demo_profiles(seeded_app) -> None:
    client = seeded_app.test_client()
    response = client.get("/api/profiles")
    assert response.status_code == 200
    payload = response.get_json()
    assert payload["count"] == 8
    assert len(payload["profiles"]) == 8

    by_id = {profile["id"]: profile for profile in payload["profiles"]}
    maya = by_id["profile_maya_chen"]
    assert maya["display_name"] == "Maya Chen"
    assert "React" in maya["offered_skills"]
    assert "coders" in maya["communities"]
    assert "password" not in maya


def test_demo_session_select_persist_and_clear(seeded_app) -> None:
    client = seeded_app.test_client()

    initial = client.get("/api/session")
    assert initial.status_code == 200
    assert initial.get_json() == {"authenticated": False, "profile": None}

    selected = client.post(
        "/api/session", json={"profile_id": "profile_maya_chen"}
    )
    assert selected.status_code == 200
    selected_payload = selected.get_json()
    assert selected_payload["authenticated"] is True
    assert selected_payload["profile"]["id"] == "profile_maya_chen"
    set_cookie = selected.headers.get("Set-Cookie", "")
    assert "vibesort_session=" in set_cookie
    assert "HttpOnly" in set_cookie
    assert "SameSite=Lax" in set_cookie
    assert "Expires=" in set_cookie

    refreshed = client.get("/api/session")
    assert refreshed.status_code == 200
    assert refreshed.get_json()["authenticated"] is True
    assert refreshed.get_json()["profile"]["id"] == "profile_maya_chen"

    other_browser = seeded_app.test_client()
    assert other_browser.get("/api/session").get_json() == {
        "authenticated": False,
        "profile": None,
    }

    cleared = client.delete("/api/session")
    assert cleared.status_code == 200
    assert cleared.get_json() == {"authenticated": False, "profile": None}
    assert client.get("/api/session").get_json() == {
        "authenticated": False,
        "profile": None,
    }


def test_demo_session_validates_input(seeded_app) -> None:
    client = seeded_app.test_client()

    invalid_json = client.post(
        "/api/session", data="not json", content_type="application/json"
    )
    assert invalid_json.status_code == 400
    assert invalid_json.get_json()["error"]["code"] == "invalid_json"

    list_body = client.post("/api/session", json=["profile_maya_chen"])
    assert list_body.status_code == 400
    assert list_body.get_json()["error"]["code"] == "invalid_json"

    missing_id = client.post("/api/session", json={})
    assert missing_id.status_code == 400
    assert missing_id.get_json()["error"]["code"] == "invalid_profile_id"

    unknown = client.post("/api/session", json={"profile_id": "does_not_exist"})
    assert unknown.status_code == 404
    assert unknown.get_json()["error"]["code"] == "profile_not_found"

    assert client.get("/api/session").get_json() == {
        "authenticated": False,
        "profile": None,
    }


def test_unknown_api_route_returns_json_404(seeded_app) -> None:
    client = seeded_app.test_client()
    response = client.get("/api/does-not-exist")
    assert response.status_code == 404
    assert response.get_json()["error"]["code"] == "not_found"
