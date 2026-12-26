"""Persistent, lock-protected cache for validated grounded LLM assessments."""

from __future__ import annotations

import hashlib
import json
import os
import threading
import time
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterator

CACHE_SCHEMA_VERSION = 1
_MAX_ENTRIES = 2000

if os.name == "nt":
    import msvcrt
else:
    import fcntl

_THREAD_LOCK = threading.Lock()


def make_cache_key(
    *,
    direction: str,
    provider: str,
    model: str,
    prompt_version: str,
    schema_version: str,
    query_text_hash: str,
    candidate_text_hash: str,
    matching_version: str = "v1",
) -> str:
    material = {
        "candidate_text_hash": candidate_text_hash,
        "direction": direction,
        "matching_version": matching_version,
        "model": model,
        "prompt_version": prompt_version,
        "provider": provider,
        "query_text_hash": query_text_hash,
        "schema_version": schema_version,
    }
    encoded = json.dumps(material, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


@contextmanager
def _file_lock(lock_path: Path) -> Iterator[None]:
    lock_path.parent.mkdir(parents=True, exist_ok=True)
    with open(lock_path, "a+b") as handle:
        if os.name == "nt":
            handle.seek(0)
            if handle.tell() == 0:
                handle.write(b"0")
                handle.flush()
            handle.seek(0)
            msvcrt.locking(handle.fileno(), msvcrt.LK_LOCK, 1)
            try:
                yield
            finally:
                handle.seek(0)
                msvcrt.locking(handle.fileno(), msvcrt.LK_UNLCK, 1)
        else:
            fcntl.flock(handle.fileno(), fcntl.LOCK_EX)
            try:
                yield
            finally:
                fcntl.flock(handle.fileno(), fcntl.LOCK_UN)


class MatchingCache:
    def __init__(self, path: Path | str | None, *, enabled: bool = True) -> None:
        self.path = Path(path) if path is not None else None
        self.enabled = bool(enabled) and self.path is not None
        self._lock_path = (
            self.path.with_name(self.path.name + ".lock") if self.path is not None else None
        )

    def _read_unlocked(self) -> dict[str, Any]:
        if self.path is None or not self.path.exists():
            return {}
        try:
            with self.path.open("r", encoding="utf-8") as handle:
                raw = json.load(handle)
        except (OSError, ValueError):
            return {}
        if not isinstance(raw, dict) or raw.get("schema") != CACHE_SCHEMA_VERSION:
            return {}
        entries = raw.get("entries")
        if not isinstance(entries, dict):
            return {}
        return {str(key): value for key, value in entries.items() if isinstance(value, dict)}

    def get(self, key: str) -> dict[str, Any] | None:
        if not self.enabled or self.path is None or self._lock_path is None:
            return None
        try:
            with _THREAD_LOCK, _file_lock(self._lock_path):
                entries = self._read_unlocked()
            entry = entries.get(key)
            if not entry or not isinstance(entry.get("value"), dict):
                return None
            return dict(entry["value"])
        except OSError:
            return None

    def set(self, key: str, value: dict[str, Any]) -> bool:
        if not self.enabled or self.path is None or self._lock_path is None:
            return False
        try:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            with _THREAD_LOCK, _file_lock(self._lock_path):
                entries = self._read_unlocked()
                entries[key] = {"created_at": round(time.time(), 3), "value": value}
                if len(entries) > _MAX_ENTRIES:
                    ordered = sorted(
                        entries.items(),
                        key=lambda pair: float(pair[1].get("created_at", 0.0)),
                    )
                    entries = dict(ordered[-_MAX_ENTRIES:])
                document = {"schema": CACHE_SCHEMA_VERSION, "entries": entries}
                temporary = self.path.with_name(
                    f".{self.path.name}.{os.getpid()}.{threading.get_ident()}.tmp"
                )
                try:
                    with temporary.open("w", encoding="utf-8") as handle:
                        json.dump(document, handle, ensure_ascii=False, separators=(",", ":"))
                        handle.flush()
                        os.fsync(handle.fileno())
                    os.replace(temporary, self.path)
                finally:
                    if temporary.exists():
                        try:
                            temporary.unlink()
                        except OSError:
                            pass
            return True
        except OSError:
            return False


__all__ = ["CACHE_SCHEMA_VERSION", "MatchingCache", "make_cache_key"]
