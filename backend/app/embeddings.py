"""Canonical semantic input, local FastEmbed encoding, and versioned persistence.

The encoder is prepared only by the explicit ``prepare-model`` command. All
other paths load model files with ``local_files_only=True`` and never download
artifacts. Stored vectors are normalized little-endian float32 BLOBs tied to an
embedding version and the SHA-256 hash of their canonical input.
"""

from __future__ import annotations

import hashlib
import importlib.metadata
import json
import math
import re
import sys
import threading
import time
import unicodedata
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Literal
from uuid import uuid4

import numpy as np
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import repository
from .constants import (
    EMBEDDING_ARTIFACT_SOURCE,
    EMBEDDING_DIMENSIONS,
    EMBEDDING_DTYPE,
    EMBEDDING_INPUT_RECIPE_VERSION,
    EMBEDDING_MODEL_ID,
    EMBEDDING_NORMALIZATION,
    EMBEDDING_VECTOR_BYTES,
)
from .contracts import BuiltInput, EntityKind, EntityRef
from .db import Database, EmbeddingVersion

EmbeddingStatus = Literal["pending", "ready", "failed"]

EMBEDDING_THREADS = 2
EMBEDDING_BATCH_SIZE = 16
MIN_VECTOR_NORM = 1e-12
STORED_NORM_TOLERANCE = 1e-3
_CACHE_REPO_DIR = f"models--{EMBEDDING_ARTIFACT_SOURCE.replace('/', '--')}"

_SKILL_ALIASES: dict[str, str] = {
    "react": "react",
    "reactjs": "react",
    "react.js": "react",
    "react js": "react",
    "node": "node.js",
    "nodejs": "node.js",
    "node.js": "node.js",
    "js": "javascript",
    "javascript": "javascript",
    "typescript": "typescript",
    "ui/ux": "ui/ux design",
    "ui/ux design": "ui/ux design",
    "ui-ux design": "ui/ux design",
    "ui ux design": "ui/ux design",
    "ux/ui": "ui/ux design",
    "csharp": "c#",
    "c sharp": "c#",
    "c#": "c#",
    "postgres": "postgresql",
    "postgresql": "postgresql",
    "k8s": "kubernetes",
    "kubernetes": "kubernetes",
    "ml": "machine learning",
    "machine learning": "machine learning",
    "public speaking": "public speaking",
    "public-speaking": "public speaking",
    "product strategy": "product strategy",
    "product-strategy": "product strategy",
    "user research": "user research",
    "storytelling": "storytelling",
    "content strategy": "content strategy",
    "content-strategy": "content strategy",
    "game design": "game design",
    "game-design": "game design",
    "game development": "game development",
    "game-development": "game development",
}

_ENCODER_CACHE: dict[tuple[str, bool], Any] = {}
_ENCODER_CACHE_LOCK = threading.Lock()
_ENCODER_RUN_LOCK = threading.Lock()


class EmbeddingError(RuntimeError):
    """An expected embedding lifecycle failure with a stable code."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


class EmptyEmbeddingInputError(ValueError):
    """Raised when an entity has no meaningful semantic content to encode."""

    code = "empty_input"


class EmbeddingVersionNotFoundError(EmbeddingError):
    def __init__(self, version_id: str) -> None:
        super().__init__(
            "embedding_version_not_found",
            f"No embedding version exists with id {version_id!r}.",
        )


@dataclass(frozen=True)
class ModelDescriptor:
    model_id: str
    artifact_source: str
    artifact_revision: str
    artifact_fingerprint: str
    fastembed_version: str
    onnxruntime_version: str
    dimensions: int
    dtype: str
    normalization: str
    input_recipe_version: str


@dataclass(frozen=True)
class PreparedModel:
    descriptor: ModelDescriptor
    cache_dir: Path
    model_dir: Path
    version_id: str | None = None
    version_state: str | None = None


@dataclass(frozen=True)
class ReadyEmbedding:
    """A persisted, validated embedding for one entity and pipeline version."""

    entity: EntityRef
    version_id: str
    text_hash: str
    vector: tuple[float, ...]
    status: EmbeddingStatus = "ready"


@dataclass(frozen=True)
class EmbeddingRefreshResult:
    """Outcome of attempting to refresh one entity's embedding."""

    entity: EntityRef
    status: EmbeddingStatus
    text_hash: str | None = None
    error_code: str | None = None


@dataclass(frozen=True)
class BackfillSummary:
    """Counts from an explicit local backfill for one embedding version."""

    version_id: str
    processed: int
    ready: int
    failed: int
    skipped: int = 0
    activated: bool = False
    state: str | None = None


def utc_now_ms() -> int:
    return int(time.time() * 1000)


def _canonical_term(value: str) -> str:
    normalized = unicodedata.normalize("NFKC", value).casefold()
    normalized = re.sub(r"\s+", " ", normalized).strip()
    normalized = normalized.strip(" \t\r\n.,;:|")
    return _SKILL_ALIASES.get(normalized, normalized)


def canonical_terms(values: Any) -> tuple[str, ...]:
    """Normalize, alias-canonicalize, deduplicate, and sort set-like terms."""

    items = _coerce_list(values)
    canonical = {_canonical_term(item) for item in items if isinstance(item, str)}
    canonical.discard("")
    return tuple(sorted(canonical))


def _coerce_list(value: Any) -> list[Any]:
    if value is None:
        return []
    if isinstance(value, str):
        try:
            decoded = json.loads(value)
        except (TypeError, json.JSONDecodeError):
            return []
        return decoded if isinstance(decoded, list) else []
    if isinstance(value, (list, tuple)):
        return list(value)
    return []


def _clean_prose(value: Any) -> str:
    if not isinstance(value, str):
        return ""
    normalized = unicodedata.normalize("NFKC", value)
    return re.sub(r"\s+", " ", normalized).strip()


def _clean_enum(value: Any) -> str:
    if not isinstance(value, str):
        return ""
    return _canonical_term(value)


def build_input(entity: Mapping[str, Any]) -> BuiltInput:
    """Build canonical text and its SHA-256 hash for a profile or Spark.

    Structured fields precede long prose so the encoder's token limit keeps
    explicit compatibility evidence. Names, ids, timestamps, private messages,
    and feedback never enter the canonical input.
    """

    if not isinstance(entity, Mapping):
        raise ValueError("Embedding input entity must be a mapping.")

    is_profile = "display_name" in entity and "title" not in entity
    if is_profile:
        sections = [
            ("offered skills", ", ".join(canonical_terms(entity.get("offered_skills")))),
            ("seeking skills", ", ".join(canonical_terms(entity.get("seeking_skills")))),
            ("goals", _clean_prose(entity.get("goals"))),
            ("collaboration intents", ", ".join(canonical_terms(entity.get("intents")))),
            ("interests", ", ".join(canonical_terms(entity.get("interests")))),
            ("communities", ", ".join(canonical_terms(entity.get("communities")))),
            ("bio", _clean_prose(entity.get("bio"))),
        ]
    else:
        sections = [
            ("needed skills", ", ".join(canonical_terms(entity.get("needed_skills")))),
            ("offered skills", ", ".join(canonical_terms(entity.get("offered_skills")))),
            ("collaboration intent", _clean_enum(entity.get("intent"))),
            ("title", _clean_prose(entity.get("title"))),
            ("description", _clean_prose(entity.get("description"))),
            ("topics", ", ".join(canonical_terms(entity.get("topics")))),
            ("community", _clean_enum(entity.get("community"))),
        ]

    meaningful = [(label, value) for label, value in sections if value]
    if not meaningful:
        raise EmptyEmbeddingInputError(
            "This entity has no meaningful skills, goals, interests, or other semantic content."
        )
    text = "\n".join(f"{label}: {value}" for label, value in meaningful)
    digest = hashlib.sha256(text.encode("utf-8")).hexdigest()
    return BuiltInput(
        text=text,
        text_hash=digest,
        recipe_version=EMBEDDING_INPUT_RECIPE_VERSION,
    )


def _package_version(distribution: str) -> str:
    try:
        return importlib.metadata.version(distribution)
    except importlib.metadata.PackageNotFoundError as exc:
        raise EmbeddingError(
            "encoder_dependency_missing",
            f"The required {distribution!r} package is not installed.",
        ) from exc


def _verified_registry_model() -> Any:
    try:
        from fastembed import TextEmbedding
    except ImportError as exc:
        raise EmbeddingError(
            "encoder_dependency_missing",
            "FastEmbed is not installed. Run `uv sync` in backend/.",
        ) from exc
    for model in TextEmbedding.list_supported_models():
        if str(model.get("model", "")).lower() == EMBEDDING_MODEL_ID.lower():
            if int(model.get("dim", 0)) != EMBEDDING_DIMENSIONS:
                raise EmbeddingError(
                    "encoder_registry_mismatch",
                    "The installed FastEmbed registry reports unexpected dimensions for "
                    f"{EMBEDDING_MODEL_ID}.",
                )
            sources = model.get("sources") or {}
            if sources.get("hf") != EMBEDDING_ARTIFACT_SOURCE:
                raise EmbeddingError(
                    "encoder_registry_mismatch",
                    "The installed FastEmbed registry reports an unexpected artifact source "
                    f"for {EMBEDDING_MODEL_ID}.",
                )
            return TextEmbedding
    raise EmbeddingError(
        "encoder_model_unsupported",
        f"The installed FastEmbed registry does not contain {EMBEDDING_MODEL_ID}.",
    )


def find_cached_model_dir(cache_dir: Path) -> Path | None:
    snapshots = Path(cache_dir) / _CACHE_REPO_DIR / "snapshots"
    if not snapshots.is_dir():
        return None
    candidates = sorted(
        (path for path in snapshots.iterdir() if path.is_dir()),
        key=lambda path: (path.stat().st_mtime, path.name),
        reverse=True,
    )
    for candidate in candidates:
        model_file = candidate / "model.onnx"
        tokenizer_files = list(candidate.glob("tokenizer*"))
        if model_file.is_file() and model_file.stat().st_size > 0 and tokenizer_files:
            return candidate
    return None


def _fingerprint_model_dir(model_dir: Path) -> str:
    hasher = hashlib.sha256()
    files = sorted(
        (path for path in model_dir.rglob("*") if path.is_file()),
        key=lambda path: path.relative_to(model_dir).as_posix(),
    )
    if not any(path.name == "model.onnx" for path in files):
        raise EmbeddingError(
            "model_artifacts_incomplete",
            f"The model cache at {model_dir} does not contain model.onnx.",
        )
    for file_path in files:
        hasher.update(file_path.relative_to(model_dir).as_posix().encode("utf-8"))
        hasher.update(b"\0")
        with file_path.open("rb") as handle:
            while chunk := handle.read(1024 * 1024):
                hasher.update(chunk)
        hasher.update(b"\0")
    return hasher.hexdigest()


def _artifact_revision(cache_dir: Path, model_dir: Path) -> str:
    ref_file = Path(cache_dir) / _CACHE_REPO_DIR / "refs" / "main"
    if ref_file.is_file():
        value = ref_file.read_text(encoding="utf-8").strip()
        if value:
            return value
    return model_dir.name


def _descriptor_for_dir(cache_dir: Path, model_dir: Path) -> ModelDescriptor:
    return ModelDescriptor(
        model_id=EMBEDDING_MODEL_ID,
        artifact_source=EMBEDDING_ARTIFACT_SOURCE,
        artifact_revision=_artifact_revision(cache_dir, model_dir),
        artifact_fingerprint=_fingerprint_model_dir(model_dir),
        fastembed_version=_package_version("fastembed"),
        onnxruntime_version=_package_version("onnxruntime"),
        dimensions=EMBEDDING_DIMENSIONS,
        dtype=EMBEDDING_DTYPE,
        normalization=EMBEDDING_NORMALIZATION,
        input_recipe_version=EMBEDDING_INPUT_RECIPE_VERSION,
    )


def describe_local_model(cache_dir: Path) -> ModelDescriptor:
    model_dir = find_cached_model_dir(cache_dir)
    if model_dir is None:
        raise EmbeddingError(
            "model_not_prepared",
            "No prepared FastEmbed model was found. Run `uv run flask --app app prepare-model`.",
        )
    return _descriptor_for_dir(Path(cache_dir), model_dir)


def is_model_prepared(cache_dir: Path) -> bool:
    return find_cached_model_dir(cache_dir) is not None


def _load_embedder(cache_dir: Path, *, allow_download: bool) -> Any:
    TextEmbedding = _verified_registry_model()
    key = (str(Path(cache_dir).resolve()), allow_download)
    with _ENCODER_CACHE_LOCK:
        cached = _ENCODER_CACHE.get(key)
        if cached is not None:
            return cached
    if not allow_download and find_cached_model_dir(cache_dir) is None:
        raise EmbeddingError(
            "model_not_prepared",
            "The local embedding model is not prepared. Run `uv run flask --app app prepare-model`.",
        )
    Path(cache_dir).mkdir(parents=True, exist_ok=True)
    try:
        embedder = TextEmbedding(
            model_name=EMBEDDING_MODEL_ID,
            cache_dir=str(cache_dir),
            threads=EMBEDDING_THREADS,
            providers=["CPUExecutionProvider"],
            local_files_only=not allow_download,
        )
    except Exception as exc:  # FastEmbed surfaces several download/ONNX error types
        if not allow_download:
            raise EmbeddingError(
                "model_load_failed",
                "The prepared embedding model could not be loaded from local files.",
            ) from exc
        raise EmbeddingError(
            "model_preparation_failed",
            f"FastEmbed could not prepare {EMBEDDING_MODEL_ID}: {type(exc).__name__}.",
        ) from exc
    with _ENCODER_CACHE_LOCK:
        _ENCODER_CACHE[key] = embedder
    return embedder


def _validate_and_normalize(vector: Any) -> np.ndarray:
    array = np.asarray(vector, dtype=np.float32)
    if array.ndim != 1 or int(array.shape[0]) != EMBEDDING_DIMENSIONS:
        raise EmbeddingError(
            "invalid_vector_shape",
            f"Expected a {EMBEDDING_DIMENSIONS}-dimensional vector.",
        )
    if not np.all(np.isfinite(array)):
        raise EmbeddingError(
            "invalid_vector_values", "Embedding vector contains non-finite values."
        )
    norm = float(np.linalg.norm(array.astype(np.float64)))
    if not math.isfinite(norm) or norm <= MIN_VECTOR_NORM:
        raise EmbeddingError("zero_vector_norm", "Embedding vector has zero norm.")
    normalized = (array.astype(np.float64) / norm).astype("<f4")
    normalized_norm = float(np.linalg.norm(normalized.astype(np.float64)))
    if abs(normalized_norm - 1.0) > STORED_NORM_TOLERANCE:
        raise EmbeddingError(
            "invalid_vector_normalization", "Embedding vector could not be normalized."
        )
    return normalized


def _pack_vector(vector: np.ndarray) -> bytes:
    packed = np.asarray(vector, dtype="<f4").tobytes(order="C")
    if len(packed) != EMBEDDING_VECTOR_BYTES:
        raise EmbeddingError(
            "invalid_vector_bytes", "Embedding vector has an unexpected byte length."
        )
    return packed


def unpack_vector(blob: bytes | None) -> np.ndarray | None:
    if not isinstance(blob, (bytes, bytearray, memoryview)):
        return None
    raw = bytes(blob)
    if len(raw) != EMBEDDING_VECTOR_BYTES:
        return None
    array = np.frombuffer(raw, dtype="<f4").astype(np.float32, copy=True)
    if not np.all(np.isfinite(array)):
        return None
    norm = float(np.linalg.norm(array.astype(np.float64)))
    if not math.isfinite(norm) or abs(norm - 1.0) > STORED_NORM_TOLERANCE:
        return None
    return array


def _encode_texts(embedder: Any, texts: Sequence[str], *, batch_size: int) -> list[np.ndarray]:
    try:
        with _ENCODER_RUN_LOCK:
            raw_vectors = list(embedder.embed(list(texts), batch_size=batch_size))
    except Exception as exc:
        raise EmbeddingError(
            "encoder_inference_failed", "Local embedding inference failed."
        ) from exc
    if len(raw_vectors) != len(texts):
        raise EmbeddingError(
            "encoder_output_mismatch",
            "Local embedding inference returned an unexpected number of vectors.",
        )
    return [_validate_and_normalize(vector) for vector in raw_vectors]


def _load_local_encoder(cache_dir: Path) -> Any:
    return _load_embedder(cache_dir, allow_download=False)


def _encode_with_local_encoder(
    texts: Sequence[str], *, cache_dir: Path, batch_size: int = EMBEDDING_BATCH_SIZE
) -> list[np.ndarray]:
    embedder = _load_local_encoder(cache_dir)
    return _encode_texts(embedder, texts, batch_size=batch_size)


def prepare_model(
    cache_dir: Path,
    *,
    progress: Callable[[str], None] | None = None,
) -> tuple[ModelDescriptor, Path]:
    """Explicitly download, validate, and cache the pinned embedding model."""

    if sys.version_info[:2] != (3, 13):
        raise EmbeddingError(
            "unsupported_python",
            f"Python 3.13 is required to prepare the model (found {sys.version.split()[0]}).",
        )
    notify = progress or (lambda _message: None)
    cache_path = Path(cache_dir).expanduser().resolve()
    notify(f"Python {sys.version.split()[0]} and encoder package versions verified.")
    _verified_registry_model()
    notify(
        f"Registry verified: {EMBEDDING_MODEL_ID} ({EMBEDDING_DIMENSIONS} dimensions, "
        f"source {EMBEDDING_ARTIFACT_SOURCE})."
    )
    notify(f"Preparing artifacts in {cache_path} (downloads only when missing)...")
    with _ENCODER_CACHE_LOCK:
        _ENCODER_CACHE.pop((str(cache_path), False), None)
        _ENCODER_CACHE.pop((str(cache_path), True), None)
    embedder = _load_embedder(cache_path, allow_download=True)
    model_dir_value = getattr(getattr(embedder, "model", None), "_model_dir", None)
    model_dir = (
        Path(model_dir_value).expanduser().resolve()
        if model_dir_value is not None
        else find_cached_model_dir(cache_path)
    )
    if model_dir is None or not (model_dir / "model.onnx").is_file():
        raise EmbeddingError(
            "model_artifacts_incomplete",
            "FastEmbed finished without a usable model.onnx in the cache.",
        )
    notify(f"Artifacts resolved at {model_dir}.")

    notify("Running local readiness inference (shape, finite values, normalization)...")
    readiness_text = "VibeSort readiness check: compatible collaborators for a civic technology project."
    vectors = _encode_texts(embedder, [readiness_text], batch_size=1)
    if len(vectors) != 1 or vectors[0].shape != (EMBEDDING_DIMENSIONS,):
        raise EmbeddingError(
            "model_readiness_failed", "The local readiness vector had an unexpected shape."
        )

    notify("Verifying a fresh local-files-only reload...")
    with _ENCODER_CACHE_LOCK:
        _ENCODER_CACHE.pop((str(cache_path), False), None)
    local_embedder = _load_embedder(cache_path, allow_download=False)
    reloaded = _encode_texts(local_embedder, [readiness_text], batch_size=1)
    if reloaded[0].shape != (EMBEDDING_DIMENSIONS,):
        raise EmbeddingError(
            "model_readiness_failed", "The cached model failed its local reload check."
        )
    descriptor = _descriptor_for_dir(cache_path, model_dir)
    notify("Local model cache is ready and verified.")
    return descriptor, model_dir


def _matching_versions(
    session: Session, descriptor: ModelDescriptor
) -> list[EmbeddingVersion]:
    return repository.find_embedding_versions(
        session,
        model_id=descriptor.model_id,
        artifact_source=descriptor.artifact_source,
        artifact_fingerprint=descriptor.artifact_fingerprint,
        fastembed_version=descriptor.fastembed_version,
        onnxruntime_version=descriptor.onnxruntime_version,
        dimensions=descriptor.dimensions,
        dtype=descriptor.dtype,
        normalization=descriptor.normalization,
        input_recipe_version=descriptor.input_recipe_version,
    )


def ensure_embedding_version(
    database: Database, descriptor: ModelDescriptor
) -> EmbeddingVersion:
    with database.session() as session:
        matches = _matching_versions(session, descriptor)
        priority = {"active": 0, "building": 1, "retired": 2}
        if matches:
            matches.sort(key=lambda item: (priority.get(item.state, 3), item.id))
            return matches[0]
        values = {
            "id": f"embedv_{uuid4().hex[:24]}",
            "model_id": descriptor.model_id,
            "artifact_source": descriptor.artifact_source,
            "artifact_revision": descriptor.artifact_revision,
            "artifact_fingerprint": descriptor.artifact_fingerprint,
            "fastembed_version": descriptor.fastembed_version,
            "onnxruntime_version": descriptor.onnxruntime_version,
            "dimensions": descriptor.dimensions,
            "dtype": descriptor.dtype,
            "normalization": descriptor.normalization,
            "input_recipe_version": descriptor.input_recipe_version,
            "state": "building",
            "corpus_revision": 0,
            "created_at": utc_now_ms(),
        }
        return repository.create_embedding_version(session, values)


def prepare_model_and_version(
    database: Database,
    cache_dir: Path,
    *,
    progress: Callable[[str], None] | None = None,
) -> PreparedModel:
    descriptor, model_dir = prepare_model(cache_dir, progress=progress)
    version = ensure_embedding_version(database, descriptor)
    return PreparedModel(
        descriptor=descriptor,
        cache_dir=Path(cache_dir).expanduser().resolve(),
        model_dir=model_dir,
        version_id=version.id,
        version_state=version.state,
    )


def _decode_list(raw: Any) -> list[str]:
    if isinstance(raw, str):
        try:
            raw = json.loads(raw)
        except (TypeError, json.JSONDecodeError):
            return []
    if not isinstance(raw, list):
        return []
    return [item for item in raw if isinstance(item, str)]


def _profile_mapping(profile: Any) -> dict[str, Any]:
    return {
        "id": profile.id,
        "display_name": profile.display_name,
        "bio": profile.bio,
        "offered_skills": _decode_list(profile.offered_skills),
        "seeking_skills": _decode_list(profile.seeking_skills),
        "interests": _decode_list(profile.interests),
        "goals": profile.goals,
        "intents": _decode_list(profile.intents),
        "communities": _decode_list(profile.communities),
    }


def _spark_mapping(spark: Any) -> dict[str, Any]:
    return {
        "id": spark.id,
        "owner_id": spark.owner_id,
        "title": spark.title,
        "description": spark.description,
        "needed_skills": _decode_list(spark.needed_skills),
        "offered_skills": _decode_list(spark.offered_skills),
        "topics": _decode_list(spark.topics),
        "intent": spark.intent,
        "community": spark.community,
        "status": spark.status,
    }


def _load_entity_mapping(session: Session, entity: EntityRef) -> dict[str, Any] | None:
    if entity.kind == "profile":
        profile = repository.get_profile(session, entity.id)
        return _profile_mapping(profile) if profile is not None else None
    if entity.kind == "spark":
        spark = repository.get_spark(session, entity.id)
        if spark is None or spark.status == "deleted":
            return None
        return _spark_mapping(spark)
    raise ValueError(f"Unsupported entity kind: {entity.kind!r}")


def _embeddable_entities(session: Session) -> list[tuple[EntityRef, dict[str, Any]]]:
    rows: list[tuple[EntityRef, dict[str, Any]]] = []
    for profile in repository.list_profiles(session):
        rows.append((EntityRef("profile", profile.id), _profile_mapping(profile)))
    for spark in repository.list_all_sparks(session):
        rows.append((EntityRef("spark", spark.id), _spark_mapping(spark)))
    return rows


def mark_embedding_pending(
    session: Session,
    entity: EntityRef,
    entity_data: Mapping[str, Any],
) -> tuple[bool, str | None]:
    """Mark a changed/created entity pending in the caller's transaction."""

    version = repository.get_active_embedding_version(session)
    if version is None:
        return False, None
    try:
        built = build_input(entity_data)
    except EmptyEmbeddingInputError:
        existing = repository.get_embedding(session, entity.kind, entity.id, version.id)
        if existing is not None:
            repository.delete_embedding(session, existing)
        return False, None
    existing = repository.get_embedding(session, entity.kind, entity.id, version.id)
    if (
        existing is not None
        and existing.status == "ready"
        and existing.text_hash == built.text_hash
        and unpack_vector(existing.vector) is not None
    ):
        return False, None
    now = utc_now_ms()
    if existing is None:
        values: dict[str, Any] = {
            "version_id": version.id,
            "text_hash": built.text_hash,
            "vector": None,
            "status": "pending",
            "updated_at": now,
            "last_error_code": None,
        }
        if entity.kind == "profile":
            values["profile_id"] = entity.id
        else:
            values["spark_id"] = entity.id
        repository.create_embedding(session, values)
    else:
        repository.update_embedding(
            session,
            existing,
            {
                "text_hash": built.text_hash,
                "vector": None,
                "status": "pending",
                "updated_at": now,
                "last_error_code": None,
            },
        )
    return True, version.id


def refresh_entity(
    database: Database,
    cache_dir: Path,
    entity: EntityRef,
) -> EmbeddingRefreshResult:
    """Encode and persist one changed entity, leaving pending on local failure."""

    with database.session() as session:
        version = repository.get_active_embedding_version(session)
        if version is None:
            return EmbeddingRefreshResult(
                entity=entity, status="pending", error_code="no_active_version"
            )
        mapping = _load_entity_mapping(session, entity)
        if mapping is None:
            return EmbeddingRefreshResult(
                entity=entity, status="pending", error_code="entity_not_found"
            )
        try:
            built = build_input(mapping)
        except EmptyEmbeddingInputError:
            existing = repository.get_embedding(session, entity.kind, entity.id, version.id)
            if existing is not None:
                repository.delete_embedding(session, existing)
            return EmbeddingRefreshResult(
                entity=entity, status="pending", error_code="empty_input"
            )
        existing = repository.get_embedding(session, entity.kind, entity.id, version.id)
        if (
            existing is not None
            and existing.status == "ready"
            and existing.text_hash == built.text_hash
            and unpack_vector(existing.vector) is not None
        ):
            return EmbeddingRefreshResult(
                entity=entity, status="ready", text_hash=built.text_hash
            )
        now = utc_now_ms()
        if existing is None:
            values: dict[str, Any] = {
                "version_id": version.id,
                "text_hash": built.text_hash,
                "vector": None,
                "status": "pending",
                "updated_at": now,
                "last_error_code": None,
            }
            if entity.kind == "profile":
                values["profile_id"] = entity.id
            else:
                values["spark_id"] = entity.id
            repository.create_embedding(session, values)
        else:
            repository.update_embedding(
                session,
                existing,
                {
                    "text_hash": built.text_hash,
                    "vector": None,
                    "status": "pending",
                    "updated_at": now,
                    "last_error_code": None,
                },
            )
        version_id = version.id

    try:
        encoded = _encode_with_local_encoder([built.text], cache_dir=cache_dir)
    except EmbeddingError as exc:
        with database.session() as session:
            version = repository.get_embedding_version(session, version_id)
            existing = repository.get_embedding(session, entity.kind, entity.id, version_id)
            if (
                existing is not None
                and existing.status == "pending"
                and existing.text_hash == built.text_hash
                and version is not None
                and version.state != "retired"
            ):
                repository.update_embedding(
                    session,
                    existing,
                    {
                        "status": "failed",
                        "updated_at": utc_now_ms(),
                        "last_error_code": exc.code,
                    },
                )
            return EmbeddingRefreshResult(
                entity=entity,
                status="pending",
                text_hash=built.text_hash,
                error_code=exc.code,
            )

    packed = _pack_vector(encoded[0])
    with database.session() as session:
        version = repository.get_embedding_version(session, version_id)
        existing = repository.get_embedding(session, entity.kind, entity.id, version_id)
        current_mapping = _load_entity_mapping(session, entity)
        if version is None or existing is None or current_mapping is None:
            return EmbeddingRefreshResult(
                entity=entity, status="pending", text_hash=built.text_hash
            )
        try:
            current_hash = build_input(current_mapping).text_hash
        except EmptyEmbeddingInputError:
            current_hash = None
        active = repository.get_active_embedding_version(session)
        if (
            active is None
            or active.id != version_id
            or existing.status != "pending"
            or existing.text_hash != built.text_hash
            or current_hash != built.text_hash
        ):
            return EmbeddingRefreshResult(
                entity=entity, status="pending", text_hash=built.text_hash
            )
        repository.update_embedding(
            session,
            existing,
            {
                "status": "ready",
                "vector": packed,
                "text_hash": built.text_hash,
                "updated_at": utc_now_ms(),
                "last_error_code": None,
            },
        )
        repository.increment_embedding_corpus_revision(session, version)
    return EmbeddingRefreshResult(
        entity=entity, status="ready", text_hash=built.text_hash
    )


def refresh(
    entity: Mapping[str, Any],
    *,
    database: Database,
    cache_dir: Path,
) -> EmbeddingRefreshResult:
    """Compatibility entry point: refresh a serialized profile or Spark mapping."""

    entity_id = entity.get("id")
    if not isinstance(entity_id, str) or not entity_id:
        raise ValueError("Entity mapping must include a string id.")
    kind: EntityKind = "spark" if "title" in entity and "owner_id" in entity else "profile"
    return refresh_entity(database, cache_dir, EntityRef(kind, entity_id))


def get_ready(
    entity: EntityRef, version_id: str, *, database: Database
) -> ReadyEmbedding | None:
    """Return a current, validated ready embedding for an entity/version."""

    with database.session() as session:
        version = repository.get_embedding_version(session, version_id)
        if version is None:
            return None
        mapping = _load_entity_mapping(session, entity)
        if mapping is None:
            return None
        try:
            built = build_input(mapping)
        except EmptyEmbeddingInputError:
            return None
        row = repository.get_embedding(session, entity.kind, entity.id, version_id)
        if row is None or row.status != "ready" or row.text_hash != built.text_hash:
            return None
        vector = unpack_vector(row.vector)
        if vector is None:
            return None
        return ReadyEmbedding(
            entity=entity,
            version_id=version_id,
            text_hash=built.text_hash,
            vector=tuple(float(value) for value in vector.tolist()),
        )


def _resolve_version_for_backfill(
    session: Session, version_id: str | None, descriptor: ModelDescriptor | None
) -> EmbeddingVersion | None:
    if version_id is not None:
        return repository.get_embedding_version(session, version_id)
    if descriptor is not None:
        matches = _matching_versions(session, descriptor)
        if matches:
            priority = {"building": 0, "active": 1, "retired": 2}
            matches.sort(key=lambda item: (priority.get(item.state, 3), item.id))
            return matches[0]
    statement = (
        select(EmbeddingVersion)
        .where(EmbeddingVersion.state.in_(["building", "active"]))
        .order_by(EmbeddingVersion.created_at.desc(), EmbeddingVersion.id.asc())
    )
    return session.scalars(statement).first()


def backfill(
    version_id: str | None = None,
    *,
    database: Database,
    cache_dir: Path,
    batch_size: int = EMBEDDING_BATCH_SIZE,
) -> BackfillSummary:
    """Explicitly generate missing, pending, failed, or outdated embeddings."""

    descriptor: ModelDescriptor | None
    try:
        descriptor = describe_local_model(cache_dir)
    except EmbeddingError:
        descriptor = None
    if descriptor is not None:
        _verified_registry_model()

    with database.session() as session:
        version = _resolve_version_for_backfill(session, version_id, descriptor)
        if version is None:
            raise EmbeddingError(
                "embedding_version_not_found",
                "No embedding version exists. Run `uv run flask --app app prepare-model` first.",
            )
        resolved_id = version.id
        if descriptor is not None and (
            version.model_id != descriptor.model_id
            or version.artifact_fingerprint != descriptor.artifact_fingerprint
            or version.input_recipe_version != descriptor.input_recipe_version
            or version.fastembed_version != descriptor.fastembed_version
            or version.onnxruntime_version != descriptor.onnxruntime_version
        ):
            raise EmbeddingError(
                "embedding_version_mismatch",
                "The prepared local model does not match the requested embedding version. "
                "Run `prepare-model` before backfilling.",
            )

    _load_local_encoder(cache_dir)

    tasks: list[tuple[EntityRef, BuiltInput]] = []
    skipped = 0
    with database.session() as session:
        version = repository.get_embedding_version(session, resolved_id)
        if version is None:
            raise EmbeddingVersionNotFoundError(resolved_id)
        for entity, mapping in _embeddable_entities(session):
            try:
                built = build_input(mapping)
            except EmptyEmbeddingInputError:
                skipped += 1
                continue
            row = repository.get_embedding(session, entity.kind, entity.id, resolved_id)
            if (
                row is not None
                and row.status == "ready"
                and row.text_hash == built.text_hash
                and unpack_vector(row.vector) is not None
            ):
                skipped += 1
                continue
            now = utc_now_ms()
            if row is None:
                values: dict[str, Any] = {
                    "version_id": resolved_id,
                    "text_hash": built.text_hash,
                    "vector": None,
                    "status": "pending",
                    "updated_at": now,
                    "last_error_code": None,
                }
                if entity.kind == "profile":
                    values["profile_id"] = entity.id
                else:
                    values["spark_id"] = entity.id
                repository.create_embedding(session, values)
            else:
                repository.update_embedding(
                    session,
                    row,
                    {
                        "text_hash": built.text_hash,
                        "vector": None,
                        "status": "pending",
                        "updated_at": now,
                        "last_error_code": None,
                    },
                )
            tasks.append((entity, built))

    ready_count = 0
    failed_count = 0
    step = max(1, int(batch_size))
    for start in range(0, len(tasks), step):
        batch = tasks[start : start + step]
        try:
            encoded = _encode_with_local_encoder(
                [built.text for _, built in batch], cache_dir=cache_dir, batch_size=step
            )
        except EmbeddingError as exc:
            with database.session() as session:
                for entity, built in batch:
                    row = repository.get_embedding(session, entity.kind, entity.id, resolved_id)
                    if (
                        row is not None
                        and row.text_hash == built.text_hash
                        and row.status == "pending"
                    ):
                        repository.update_embedding(
                            session,
                            row,
                            {
                                "status": "failed",
                                "updated_at": utc_now_ms(),
                                "last_error_code": exc.code,
                            },
                        )
            failed_count += len(batch)
            continue

        with database.session() as session:
            version = repository.get_embedding_version(session, resolved_id)
            for (entity, built), vector in zip(batch, encoded, strict=True):
                row = repository.get_embedding(session, entity.kind, entity.id, resolved_id)
                mapping = _load_entity_mapping(session, entity)
                try:
                    current_hash = (
                        build_input(mapping).text_hash if mapping is not None else None
                    )
                except EmptyEmbeddingInputError:
                    current_hash = None
                if (
                    row is None
                    or row.status != "pending"
                    or row.text_hash != built.text_hash
                    or current_hash != built.text_hash
                ):
                    skipped += 1
                    continue
                repository.update_embedding(
                    session,
                    row,
                    {
                        "status": "ready",
                        "vector": _pack_vector(vector),
                        "text_hash": built.text_hash,
                        "updated_at": utc_now_ms(),
                        "last_error_code": None,
                    },
                )
                if version is not None:
                    repository.increment_embedding_corpus_revision(session, version)
                ready_count += 1

    activated = False
    state: str | None = None
    with database.session() as session:
        version = repository.get_embedding_version(session, resolved_id)
        if version is None:
            raise EmbeddingVersionNotFoundError(resolved_id)
        all_ready = True
        embeddable_count = 0
        for entity, mapping in _embeddable_entities(session):
            try:
                built = build_input(mapping)
            except EmptyEmbeddingInputError:
                continue
            embeddable_count += 1
            row = repository.get_embedding(session, entity.kind, entity.id, resolved_id)
            if (
                row is None
                or row.status != "ready"
                or row.text_hash != built.text_hash
                or unpack_vector(row.vector) is None
            ):
                all_ready = False
                break
        if embeddable_count > 0 and all_ready:
            if version.state != "active":
                repository.activate_embedding_version(session, version)
            activated = version.state == "active"
        state = version.state

    return BackfillSummary(
        version_id=resolved_id,
        processed=len(tasks),
        ready=ready_count,
        failed=failed_count,
        skipped=skipped,
        activated=activated,
        state=state,
    )


__all__ = [
    "BackfillSummary",
    "EMBEDDING_ARTIFACT_SOURCE",
    "EMBEDDING_DIMENSIONS",
    "EMBEDDING_DTYPE",
    "EMBEDDING_INPUT_RECIPE_VERSION",
    "EMBEDDING_MODEL_ID",
    "EMBEDDING_NORMALIZATION",
    "EMBEDDING_VECTOR_BYTES",
    "EmbeddingError",
    "EmbeddingRefreshResult",
    "EmbeddingStatus",
    "EmptyEmbeddingInputError",
    "ModelDescriptor",
    "PreparedModel",
    "ReadyEmbedding",
    "backfill",
    "build_input",
    "canonical_terms",
    "describe_local_model",
    "ensure_embedding_version",
    "find_cached_model_dir",
    "get_ready",
    "is_model_prepared",
    "mark_embedding_pending",
    "prepare_model",
    "prepare_model_and_version",
    "refresh",
    "refresh_entity",
    "unpack_vector",
]
