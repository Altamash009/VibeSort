from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path

import pytest

from app import create_app
from app.db import Database, init_db
from app.services import seed_demo_data

FIXED_NOW_MS = 1_800_000_000_000
FIXTURES_DIR = Path(__file__).resolve().parent.parent / "fixtures"


@pytest.fixture()
def database_path(tmp_path: Path) -> Path:
    return tmp_path / "test_vibesort.db"


@pytest.fixture()
def database(database_path: Path) -> Iterator[Database]:
    init_db(database_path)
    db = Database(database_path)
    try:
        yield db
    finally:
        db.dispose()


@pytest.fixture()
def app(database_path: Path, tmp_path: Path) -> Iterator:
    init_db(database_path)
    application = create_app(
        {
            "TESTING": True,
            "DATABASE_PATH": str(database_path),
            "INSTANCE_PATH": str(tmp_path / "instance"),
            "FIXTURES_DIR": str(FIXTURES_DIR),
            "SECRET_KEY": "test-secret-key",
            "GEMINI_API_KEY": "",
            "LLM_MATCHING_TIMEOUT_SECONDS": 0.1,
        }
    )
    try:
        yield application
    finally:
        application.extensions["vibesort_db"].dispose()


@pytest.fixture()
def seeded_app(app) -> object:
    database: Database = app.extensions["vibesort_db"]
    with database.session() as session:
        seed_demo_data(session, FIXTURES_DIR, now_ms=FIXED_NOW_MS)
    return app
