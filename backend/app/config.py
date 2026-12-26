"""Local environment configuration for the VibeSort backend.

Configuration is intentionally small and dependency-free: values come from
process environment variables, an optional ignored ``backend/.env`` file, and
explicit application overrides (used by tests). No paid service is configured.
"""

from __future__ import annotations

import os
import secrets
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Mapping

from .constants import DEMO_SESSION_LIFETIME_DAYS


@dataclass(frozen=True)
class Settings:
    backend_root: Path
    instance_dir: Path
    database_path: Path
    model_cache_dir: Path
    fixtures_dir: Path
    secret_key: str
    session_cookie_secure: bool
    session_lifetime_days: int
    testing: bool
    llm_provider: str = "gemini"
    llm_model: str = "gemma-4-26b-a4b-it"
    gemini_api_key: str | None = field(default=None, repr=False)
    llm_matching_enabled: bool = True
    llm_matching_top_k: int = 15
    llm_cache_enabled: bool = True
    llm_cache_path: Path | None = None
    llm_timeout_seconds: float = 20.0


def _parse_dotenv(path: Path) -> dict[str, str]:
    values: dict[str, str] = {}
    if not path.is_file():
        return values
    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("export "):
            line = line[len("export ") :].strip()
        if "=" not in line:
            continue
        key, raw_value = line.split("=", 1)
        key = key.strip()
        value = raw_value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in {"'", '"'}:
            value = value[1:-1]
        if key:
            values[key] = value
    return values


def _load_dotenv(path: Path) -> None:
    for key, value in _parse_dotenv(path).items():
        if value and key not in os.environ:
            os.environ[key] = value


def _env_value(name: str, default: str | None = None) -> str | None:
    value = os.environ.get(name)
    if value is None or not value.strip():
        return default
    return value.strip()


def _parse_bool(
    name: str, default: bool, *, override: Any = None
) -> bool:
    raw = override if override is not None else _env_value(name)
    if raw is None or (isinstance(raw, str) and not raw.strip()):
        return default
    if isinstance(raw, bool):
        return raw
    value = str(raw).strip()
    normalized = value.lower()
    if normalized in {"1", "true", "yes", "on"}:
        return True
    if normalized in {"0", "false", "no", "off"}:
        return False
    raise ValueError(f"{name} must be a boolean (true/false), got {value!r}.")


def _parse_positive_int(name: str, default: int, *, override: Any = None) -> int:
    raw = override if override is not None else _env_value(name)
    if raw is None or (isinstance(raw, str) and not raw.strip()):
        return default
    if isinstance(raw, bool):
        raise ValueError(f"{name} must be a positive integer, got {raw!r}.")
    try:
        parsed = int(raw)
    except (TypeError, ValueError) as exc:
        raise ValueError(f"{name} must be a positive integer, got {raw!r}.") from exc
    if parsed <= 0:
        raise ValueError(f"{name} must be a positive integer, got {raw!r}.")
    return parsed


def _parse_positive_float(name: str, default: float, *, override: Any = None) -> float:
    raw = override if override is not None else _env_value(name)
    if raw is None or (isinstance(raw, str) and not raw.strip()):
        return default
    if isinstance(raw, bool):
        raise ValueError(f"{name} must be a positive number, got {raw!r}.")
    try:
        parsed = float(raw)
    except (TypeError, ValueError) as exc:
        raise ValueError(f"{name} must be a positive number, got {raw!r}.") from exc
    if parsed <= 0:
        raise ValueError(f"{name} must be a positive number, got {raw!r}.")
    return parsed


def _load_or_create_secret(instance_dir: Path) -> str:
    secret_path = instance_dir / "secret_key"
    if secret_path.is_file():
        existing = secret_path.read_text(encoding="utf-8").strip()
        if existing:
            return existing
    value = secrets.token_hex(32)
    secret_path.write_text(value, encoding="utf-8")
    return value


def load_settings(overrides: Mapping[str, Any] | None = None) -> Settings:
    """Resolve settings without requiring a paid or external service."""

    override_values = dict(overrides or {})
    backend_root = Path(__file__).resolve().parent.parent
    _load_dotenv(backend_root / ".env")

    raw_instance = override_values.get("INSTANCE_PATH") or _env_value("VIBESORT_INSTANCE_DIR")
    instance_dir = (
        Path(raw_instance) if raw_instance else backend_root / "instance"
    ).expanduser().resolve()
    instance_dir.mkdir(parents=True, exist_ok=True)

    raw_database = override_values.get("DATABASE_PATH") or _env_value("VIBESORT_DATABASE_PATH")
    database_path = (
        Path(raw_database) if raw_database else instance_dir / "vibesort.db"
    ).expanduser().resolve()

    raw_model_cache = override_values.get("MODEL_CACHE_DIR") or _env_value(
        "VIBESORT_MODEL_CACHE_DIR"
    )
    model_cache_dir = (
        Path(raw_model_cache) if raw_model_cache else instance_dir / "models"
    ).expanduser().resolve()
    model_cache_dir.mkdir(parents=True, exist_ok=True)

    raw_fixtures = override_values.get("FIXTURES_DIR") or _env_value("VIBESORT_FIXTURES_DIR")
    fixtures_dir = (
        Path(raw_fixtures) if raw_fixtures else backend_root / "fixtures"
    ).expanduser().resolve()

    testing = bool(override_values.get("TESTING", False))
    secret_key = override_values.get("SECRET_KEY") or _env_value("VIBESORT_SECRET_KEY")
    if not secret_key:
        secret_key = _load_or_create_secret(instance_dir)

    secure_override = override_values.get("SESSION_COOKIE_SECURE")
    if secure_override is not None:
        session_cookie_secure = bool(secure_override)
    else:
        session_cookie_secure = _parse_bool("VIBESORT_SESSION_COOKIE_SECURE", False)

    lifetime_override = override_values.get("SESSION_LIFETIME_DAYS")
    if lifetime_override is not None:
        session_lifetime_days = int(lifetime_override)
        if session_lifetime_days <= 0:
            raise ValueError("SESSION_LIFETIME_DAYS must be a positive integer.")
    else:
        session_lifetime_days = _parse_positive_int(
            "VIBESORT_SESSION_LIFETIME_DAYS", DEMO_SESSION_LIFETIME_DAYS
        )

    raw_provider = override_values.get("LLM_PROVIDER")
    llm_provider = str(
        raw_provider if raw_provider not in (None, "") else _env_value("LLM_PROVIDER", "gemini")
    ).strip().lower()
    if llm_provider != "gemini":
        raise ValueError(
            f"LLM_PROVIDER must be 'gemini', got {llm_provider!r}."
        )

    raw_model = override_values.get("LLM_MODEL")
    llm_model = str(
        raw_model
        if raw_model not in (None, "")
        else _env_value("LLM_MODEL", "gemma-4-26b-a4b-it")
    ).strip()
    if not llm_model:
        raise ValueError("LLM_MODEL must be a non-empty model identifier.")

    if "GEMINI_API_KEY" in override_values:
        raw_api_key = override_values.get("GEMINI_API_KEY")
        gemini_api_key = (
            str(raw_api_key).strip() if raw_api_key is not None else ""
        ) or None
    else:
        gemini_api_key = _env_value("GEMINI_API_KEY")

    llm_matching_enabled = _parse_bool(
        "LLM_MATCHING_ENABLED",
        True,
        override=override_values.get("LLM_MATCHING_ENABLED"),
    )
    llm_matching_top_k = _parse_positive_int(
        "LLM_MATCHING_TOP_K",
        15,
        override=override_values.get("LLM_MATCHING_TOP_K"),
    )
    if llm_matching_top_k > 20:
        raise ValueError("LLM_MATCHING_TOP_K must be between 1 and 20.")
    llm_cache_enabled = _parse_bool(
        "LLM_MATCHING_CACHE_ENABLED",
        True,
        override=override_values.get("LLM_MATCHING_CACHE_ENABLED"),
    )
    llm_timeout_seconds = _parse_positive_float(
        "LLM_MATCHING_TIMEOUT_SECONDS",
        20.0,
        override=override_values.get("LLM_MATCHING_TIMEOUT_SECONDS"),
    )

    raw_cache_path = override_values.get("LLM_CACHE_PATH")
    llm_cache_path = (
        Path(raw_cache_path).expanduser().resolve()
        if raw_cache_path
        else instance_dir / "cache" / "llm_matches.json"
    )

    return Settings(
        backend_root=backend_root,
        instance_dir=instance_dir,
        database_path=database_path,
        model_cache_dir=model_cache_dir,
        fixtures_dir=fixtures_dir,
        secret_key=secret_key,
        session_cookie_secure=session_cookie_secure,
        session_lifetime_days=session_lifetime_days,
        testing=testing,
        llm_provider=llm_provider,
        llm_model=llm_model,
        gemini_api_key=gemini_api_key,
        llm_matching_enabled=llm_matching_enabled,
        llm_matching_top_k=llm_matching_top_k,
        llm_cache_enabled=llm_cache_enabled,
        llm_cache_path=llm_cache_path,
        llm_timeout_seconds=llm_timeout_seconds,
    )
