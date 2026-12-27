"""VibeSort Flask application factory and explicit local maintenance commands."""

from __future__ import annotations

import re
from collections.abc import Mapping
from datetime import timedelta
from typing import Any

import click
from flask import Flask, jsonify, request
from flask_cors import CORS
from sqlalchemy.exc import SQLAlchemyError
from werkzeug.exceptions import HTTPException

from .config import Settings, load_settings
from .constants import DEMO_SESSION_COOKIE_NAME
from .db import Database
from .embeddings import EmbeddingError, backfill, prepare_model_and_version
from .errors import (
    ApiError,
    DatabaseNotInitializedError,
    DatabaseVersionError,
)
from .matching import MatchingError
from .routes import api_bp
from .services import SeedSummary, seed_demo_data


def _seed_demo(database: Database, settings: Settings) -> SeedSummary:
    try:
        with database.session() as db_session:
            return seed_demo_data(db_session, settings.fixtures_dir)
    except (OSError, ValueError) as exc:
        raise click.ClickException(str(exc)) from exc


def _register_cli(app: Flask) -> None:
    @app.cli.command("init-db")
    def init_db_command() -> None:
        """Initialize or verify the versioned SQLite schema."""

        database: Database = app.extensions["vibesort_db"]
        version = database.init_schema()
        click.echo(f"SQLite schema version {version} is ready at {database.path}")

    @app.cli.command("seed-demo")
    def seed_demo_command() -> None:
        """Insert missing synthetic demo profiles and Sparks idempotently."""

        database: Database = app.extensions["vibesort_db"]
        settings: Settings = app.extensions["vibesort_settings"]
        database.init_schema()
        summary = _seed_demo(database, settings)
        click.echo(
            "Demo seed complete: "
            f"{summary.profiles_inserted} profiles inserted, "
            f"{summary.profiles_skipped} already present; "
            f"{summary.sparks_inserted} Sparks inserted, "
            f"{summary.sparks_skipped} already present. "
            f"Totals: {summary.total_profiles} profiles, {summary.total_sparks} Sparks."
        )

    @app.cli.command("setup-demo")
    def setup_demo_command() -> None:
        """Initialize the schema and seed the demo data in one step."""

        database: Database = app.extensions["vibesort_db"]
        settings: Settings = app.extensions["vibesort_settings"]
        version = database.init_schema()
        summary = _seed_demo(database, settings)
        click.echo(f"SQLite schema version {version} is ready at {database.path}")
        click.echo(
            "Demo data ready: "
            f"{summary.total_profiles} profiles and {summary.total_sparks} Sparks "
            f"({summary.profiles_inserted} profiles and {summary.sparks_inserted} "
            "Sparks inserted this run)."
        )

    @app.cli.command("prepare-model")
    def prepare_model_command() -> None:
        """Explicitly download, validate, and register the local FastEmbed model."""

        database: Database = app.extensions["vibesort_db"]
        settings: Settings = app.extensions["vibesort_settings"]
        database.init_schema()
        try:
            prepared = prepare_model_and_version(
                database,
                settings.model_cache_dir,
                progress=click.echo,
            )
        except EmbeddingError as exc:
            raise click.ClickException(f"[{exc.code}] {exc.message}") from exc

        click.echo(
            f"Prepared model {prepared.descriptor.model_id} (version {prepared.version_id}, state '{prepared.version_state}')."
        )

    @app.cli.command("backfill-embeddings")
    def backfill_embeddings_command() -> None:
        """Generate missing or outdated embeddings for the active or building version."""

        database: Database = app.extensions["vibesort_db"]
        settings: Settings = app.extensions["vibesort_settings"]
        database.init_schema()
        try:
            summary = backfill(database=database, cache_dir=settings.model_cache_dir)
        except EmbeddingError as exc:
            raise click.ClickException(f"[{exc.code}] {exc.message}") from exc

        click.echo(
            "Backfill summary for version "
            f"{summary.version_id} (state '{summary.state}'): "
            f"processed {summary.processed}, ready {summary.ready}, "
            f"failed {summary.failed}, skipped {summary.skipped}, "
            f"activated {summary.activated}."
        )


def _register_error_handlers(app: Flask) -> None:
    @app.errorhandler(ApiError)
    def handle_api_error(error: ApiError) -> Any:
        return jsonify({"error": error.to_payload()}), error.status_code

    @app.errorhandler(MatchingError)
    def handle_matching_error(error: MatchingError) -> Any:
        return (
            jsonify(
                {
                    "error": {
                        "code": error.code,
                        "message": error.message,
                    }
                }
            ),
            error.status_code,
        )

    @app.errorhandler(DatabaseNotInitializedError)
    def handle_uninitialized_database(error: DatabaseNotInitializedError) -> Any:
        return (
            jsonify(
                {
                    "error": {
                        "code": "database_not_initialized",
                        "message": str(error),
                    }
                }
            ),
            503,
        )

    @app.errorhandler(DatabaseVersionError)
    def handle_database_version(error: DatabaseVersionError) -> Any:
        return (
            jsonify(
                {
                    "error": {
                        "code": "database_version_unsupported",
                        "message": str(error),
                    }
                }
            ),
            503,
        )

    @app.errorhandler(SQLAlchemyError)
    def handle_database_error(_error: SQLAlchemyError) -> Any:
        app.logger.exception("Database operation failed")
        return (
            jsonify(
                {
                    "error": {
                        "code": "database_error",
                        "message": "The database operation could not be completed.",
                    }
                }
            ),
            503,
        )

    @app.errorhandler(HTTPException)
    def handle_http_exception(error: HTTPException) -> Any:
        if request.path.startswith("/api/"):
            code = {
                400: "bad_request",
                404: "not_found",
                405: "method_not_allowed",
            }.get(error.code or 500, "http_error")
            return (
                jsonify(
                    {
                        "error": {
                            "code": code,
                            "message": error.description or "Request failed.",
                        }
                    }
                ),
                error.code or 500,
            )
        return error.get_response()

    if not app.config.get("TESTING", False):

        @app.errorhandler(Exception)
        def handle_unexpected_error(_error: Exception) -> Any:
            app.logger.exception("Unhandled application error")
            return (
                jsonify(
                    {
                        "error": {
                            "code": "internal_error",
                            "message": "An unexpected error occurred.",
                        }
                    }
                ),
                500,
            )


def create_app(config: Mapping[str, Any] | None = None) -> Flask:
    """Create the VibeSort Flask application.

    The database schema and demo data are created by explicit CLI commands, not
    implicitly on import or request. This keeps initialization and seeding
    observable and repeatable.
    """

    settings = load_settings(config)
    app = Flask(__name__, instance_path=str(settings.instance_dir))
    app.config.update(
        SECRET_KEY=settings.secret_key,
        SESSION_COOKIE_NAME=DEMO_SESSION_COOKIE_NAME,
        SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SAMESITE=settings.session_cookie_samesite,
        SESSION_COOKIE_SECURE=settings.session_cookie_secure,
        PERMANENT_SESSION_LIFETIME=timedelta(days=settings.session_lifetime_days),
        TESTING=settings.testing,
        PROPAGATE_EXCEPTIONS=settings.testing,
    )
    app.json.sort_keys = False
    app.json.ensure_ascii = False

    if settings.cors_origins:
        CORS(
            app,
            resources={
                r"/api/.*": {
                    "origins": [
                        re.compile(rf"\A{re.escape(origin)}\Z", re.IGNORECASE)
                        for origin in settings.cors_origins
                    ]
                }
            },
            supports_credentials=True,
            allow_headers=["Accept", "Content-Type"],
            methods=["GET", "HEAD", "POST", "PATCH", "DELETE", "OPTIONS"],
            max_age=600,
        )

    database = Database(settings.database_path)
    app.extensions["vibesort_db"] = database
    app.extensions["vibesort_settings"] = settings

    app.register_blueprint(api_bp)
    _register_cli(app)
    _register_error_handlers(app)
    return app


__all__ = ["create_app"]
