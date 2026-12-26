"""Exact NumPy cosine retrieval over persisted, versioned vectors.

This module never creates embeddings, invokes the encoder, or calls an LLM. It
loads cached normalized matrices for one target kind and embedding version,
using the version's corpus revision as part of the cache key.
"""

from __future__ import annotations

import threading
from collections import OrderedDict
from collections.abc import Collection, Sequence

import numpy as np

from . import repository
from .constants import EMBEDDING_DIMENSIONS, EMBEDDING_NORMALIZATION
from .contracts import EntityKind, EntityRef, VectorHit
from .db import Database
from .embeddings import unpack_vector

_CACHE_LIMIT = 12
_MATRIX_CACHE: "OrderedDict[tuple[str, str, int], tuple[tuple[str, ...], np.ndarray]]" = OrderedDict()
_CACHE_LOCK = threading.Lock()


class VectorSearchError(ValueError):
    """Invalid query or vector-search configuration."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


def normalize_query(query_vector: Sequence[float]) -> np.ndarray:
    try:
        array = np.asarray(query_vector, dtype=np.float32)
    except (TypeError, ValueError) as exc:
        raise VectorSearchError(
            "invalid_query_vector", "Query vector must be a sequence of numbers."
        ) from exc
    if array.ndim != 1 or array.shape[0] != EMBEDDING_DIMENSIONS:
        raise VectorSearchError(
            "invalid_query_vector",
            f"Query vector must have {EMBEDDING_DIMENSIONS} dimensions.",
        )
    if not np.all(np.isfinite(array)):
        raise VectorSearchError(
            "invalid_query_vector", "Query vector contains non-finite values."
        )
    norm = float(np.linalg.norm(array.astype(np.float64)))
    if not np.isfinite(norm) or norm <= 1e-12:
        raise VectorSearchError(
            "invalid_query_vector", "Query vector must have a nonzero norm."
        )
    return (array.astype(np.float64) / norm).astype(np.float32)


def _load_matrix(
    target_kind: EntityKind, version_id: str, database: Database
) -> tuple[tuple[str, ...], np.ndarray]:
    with database.session() as session:
        version = repository.get_embedding_version(session, version_id)
        if version is None or version.state == "retired":
            return (), np.empty((0, EMBEDDING_DIMENSIONS), dtype=np.float32)
        revision = int(version.corpus_revision)
        key = (target_kind, version_id, revision)
        with _CACHE_LOCK:
            cached = _MATRIX_CACHE.get(key)
            if cached is not None:
                _MATRIX_CACHE.move_to_end(key)
                return cached
        if version.dimensions != EMBEDDING_DIMENSIONS or version.normalization != EMBEDDING_NORMALIZATION:
            return (), np.empty((0, EMBEDDING_DIMENSIONS), dtype=np.float32)
        rows = repository.list_ready_embeddings(session, version_id, target_kind)

    ids: list[str] = []
    vectors: list[np.ndarray] = []
    for row in rows:
        entity_id = row.profile_id if target_kind == "profile" else row.spark_id
        if not isinstance(entity_id, str):
            continue
        vector = unpack_vector(row.vector)
        if vector is None:
            continue
        ids.append(entity_id)
        vectors.append(vector.astype(np.float32, copy=False))
    if vectors:
        matrix = np.ascontiguousarray(np.stack(vectors, axis=0), dtype=np.float32)
    else:
        matrix = np.empty((0, EMBEDDING_DIMENSIONS), dtype=np.float32)
    result = (tuple(ids), matrix)
    with _CACHE_LOCK:
        _MATRIX_CACHE[key] = result
        _MATRIX_CACHE.move_to_end(key)
        while len(_MATRIX_CACHE) > _CACHE_LIMIT:
            _MATRIX_CACHE.popitem(last=False)
    return result


def search(
    query_vector: Sequence[float],
    target_kind: EntityKind,
    version_id: str,
    pool_size: int = 50,
    eligible_ids: Collection[str] | None = None,
    *,
    database: Database,
) -> list[VectorHit]:
    """Return exact, ordered cosine hits for one target kind and version."""

    if target_kind not in {"profile", "spark"}:
        raise VectorSearchError("invalid_target_kind", "Target kind must be profile or spark.")
    if not isinstance(pool_size, int) or isinstance(pool_size, bool) or pool_size <= 0:
        raise VectorSearchError("invalid_pool_size", "pool_size must be a positive integer.")
    query = normalize_query(query_vector)
    if eligible_ids is not None and len(eligible_ids) == 0:
        return []
    ids, matrix = _load_matrix(target_kind, version_id, database)
    if not ids or matrix.shape[0] == 0:
        return []

    allowed: set[str] | None = set(eligible_ids) if eligible_ids is not None else None
    if allowed is None:
        indices = range(len(ids))
    else:
        indices = [index for index, entity_id in enumerate(ids) if entity_id in allowed]
        if not indices:
            return []

    scores = matrix @ query
    ranked = sorted(
        indices,
        key=lambda index: (-float(scores[index]), ids[index]),
    )
    hits: list[VectorHit] = []
    for index in ranked[:pool_size]:
        similarity = max(-1.0, min(1.0, float(scores[index])))
        hits.append(
            VectorHit(
                entity=EntityRef(target_kind, ids[index]),
                similarity=similarity,
                embedding_version_id=version_id,
            )
        )
    return hits


def invalidate_cache(
    target_kind: EntityKind | None = None, version_id: str | None = None
) -> None:
    """Invalidate cached profile/Spark matrices after corpus changes."""

    with _CACHE_LOCK:
        if target_kind is None and version_id is None:
            _MATRIX_CACHE.clear()
            return
        keys = [
            key
            for key in _MATRIX_CACHE
            if (target_kind is None or key[0] == target_kind)
            and (version_id is None or key[1] == version_id)
        ]
        for key in keys:
            _MATRIX_CACHE.pop(key, None)


__all__ = [
    "VectorSearchError",
    "invalidate_cache",
    "normalize_query",
    "search",
]
