from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from flask import Flask

from app import create_app
from app.config import load_settings
from app.db import init_db
from app.services import seed_demo_data

FIXED_NOW_MS = 1_800_000_000_000
FIXTURES_DIR = Path(__file__).resolve().parent.parent / "fixtures"
FRONTEND_ORIGIN = "https://vibesort-web.onrender.com"


def _build_app(
    tmp_path: Path, database_path: Path, **overrides: Any
) -> Flask:
    init_db(database_path)
    config: dict[str, Any] = {
        "TESTING": True,
        "DATABASE_PATH": str(database_path),
        "INSTANCE_PATH": str(tmp_path / "instance"),
        "MODEL_CACHE_DIR": str(tmp_path / "models"),
        "FIXTURES_DIR": str(FIXTURES_DIR),
        "SECRET_KEY": "test-secret-key",
        "GEMINI_API_KEY": "",
        "LLM_MATCHING_TIMEOUT_SECONDS": 0.1,
        "SESSION_COOKIE_SECURE": False,
        "SESSION_COOKIE_SAMESITE": "Lax",
        "CORS_ORIGINS": (),
    }
    config.update(overrides)
    application = create_app(config)
    with application.extensions["vibesort_db"].session() as session:
        seed_demo_data(session, FIXTURES_DIR, now_ms=FIXED_NOW_MS)
    return application


@pytest.fixture()
def cors_app(tmp_path: Path, database_path: Path) -> Iterator[Flask]:
    application = _build_app(
        tmp_path,
        database_path,
        CORS_ORIGINS=(
            f"{FRONTEND_ORIGIN}, "
            "https://Preview.Example.com:443/"
        ),
    )
    try:
        yield application
    finally:
        application.extensions["vibesort_db"].dispose()


def test_cors_allows_only_exact_configured_origins_with_credentials(
    cors_app: Flask,
) -> None:
    client = cors_app.test_client()
    for origin in (
        FRONTEND_ORIGIN,
        "https://VIBESORT-WEB.onrender.com",
        "https://preview.example.com",
    ):
        response = client.get("/api/health", headers={"Origin": origin})
        assert response.status_code == 200
        assert response.headers["Access-Control-Allow-Origin"] == origin
        assert response.headers["Access-Control-Allow-Credentials"] == "true"
        assert "Origin" in response.headers.get("Vary", "")

    for origin in (
        f"{FRONTEND_ORIGIN}.evil.example",
        "https://evil-vibesort-web.onrender.com",
        "http://vibesort-web.onrender.com",
        "https://vibesort-web.onrender.com:444",
        "https://preview.example.com.evil.example",
        "null",
    ):
        response = client.get("/api/health", headers={"Origin": origin})
        assert response.status_code == 200
        assert "Access-Control-Allow-Origin" not in response.headers
        assert "Access-Control-Allow-Credentials" not in response.headers


def test_cors_preflight_allows_api_requests_from_configured_origin(
    cors_app: Flask,
) -> None:
    client = cors_app.test_client()
    response = client.options(
        "/api/session",
        headers={
            "Origin": FRONTEND_ORIGIN,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        },
    )
    assert response.status_code == 200
    assert response.headers["Access-Control-Allow-Origin"] == FRONTEND_ORIGIN
    assert response.headers["Access-Control-Allow-Credentials"] == "true"
    assert "POST" in response.headers["Access-Control-Allow-Methods"]
    assert "content-type" in response.headers["Access-Control-Allow-Headers"].lower()

    rejected = client.options(
        "/api/session",
        headers={
            "Origin": f"{FRONTEND_ORIGIN}.evil.example",
            "Access-Control-Request-Method": "POST",
        },
    )
    assert "Access-Control-Allow-Origin" not in rejected.headers


def test_production_cross_origin_session_cookie_is_secure_and_credentialed(
    tmp_path: Path, database_path: Path
) -> None:
    application = _build_app(
        tmp_path,
        database_path,
        CORS_ORIGINS=FRONTEND_ORIGIN,
        SESSION_COOKIE_SECURE=True,
        SESSION_COOKIE_SAMESITE="None",
    )
    try:
        client = application.test_client()
        login = client.post(
            "/api/session",
            json={"profile_id": "profile_maya_chen"},
            headers={"Origin": FRONTEND_ORIGIN},
        )
        assert login.status_code == 200
        assert login.headers["Access-Control-Allow-Origin"] == FRONTEND_ORIGIN
        assert login.headers["Access-Control-Allow-Credentials"] == "true"
        cookie_headers = "; ".join(login.headers.getlist("Set-Cookie"))
        assert "HttpOnly" in cookie_headers
        assert "Secure" in cookie_headers
        assert "SameSite=None" in cookie_headers
        assert "Path=/" in cookie_headers

        profile = client.get(
            "/api/me/profile", headers={"Origin": FRONTEND_ORIGIN}
        )
        assert profile.status_code == 200
        assert profile.get_json()["profile"]["id"] == "profile_maya_chen"
    finally:
        application.extensions["vibesort_db"].dispose()


def test_local_session_cookie_and_cors_defaults_are_safe(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("VIBESORT_SESSION_COOKIE_SECURE", "")
    monkeypatch.setenv("VIBESORT_SESSION_COOKIE_SAMESITE", "")
    monkeypatch.setenv("VIBESORT_CORS_ORIGINS", "")
    settings = load_settings(
        {
            "INSTANCE_PATH": str(tmp_path / "instance"),
            "DATABASE_PATH": str(tmp_path / "vibesort.db"),
            "MODEL_CACHE_DIR": str(tmp_path / "models"),
            "FIXTURES_DIR": str(FIXTURES_DIR),
            "SECRET_KEY": "test-secret-key",
        }
    )
    assert settings.session_cookie_secure is False
    assert settings.session_cookie_samesite == "Lax"
    assert settings.cors_origins == ()


@pytest.mark.parametrize(
    "overrides",
    [
        {"SESSION_COOKIE_SAMESITE": "None", "SESSION_COOKIE_SECURE": False},
        {"SESSION_COOKIE_SAMESITE": "invalid", "SESSION_COOKIE_SECURE": True},
        {"CORS_ORIGINS": "*"},
        {"CORS_ORIGINS": "vibesort-web.onrender.com"},
        {"CORS_ORIGINS": f"{FRONTEND_ORIGIN}/app"},
        {"CORS_ORIGINS": "https://user:pass@vibesort-web.onrender.com"},
    ],
)
def test_config_rejects_unsafe_deployment_values(
    tmp_path: Path, overrides: dict[str, Any]
) -> None:
    values: dict[str, Any] = {
        "INSTANCE_PATH": str(tmp_path / "instance"),
        "DATABASE_PATH": str(tmp_path / "vibesort.db"),
        "MODEL_CACHE_DIR": str(tmp_path / "models"),
        "FIXTURES_DIR": str(FIXTURES_DIR),
        "SECRET_KEY": "test-secret-key",
    }
    values.update(overrides)
    with pytest.raises(ValueError):
        load_settings(values)
