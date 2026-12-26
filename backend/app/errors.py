"""Application and persistence errors with stable API codes."""

from __future__ import annotations

from typing import Any


class ApiError(Exception):
    """An expected API failure that can be returned as structured JSON."""

    def __init__(
        self,
        status_code: int,
        code: str,
        message: str,
        details: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message
        self.details = details or {}

    def to_payload(self) -> dict[str, Any]:
        payload: dict[str, Any] = {"code": self.code, "message": self.message}
        if self.details:
            payload["details"] = self.details
        return payload


class DatabaseNotInitializedError(RuntimeError):
    """Raised when an operation needs a database that has not been initialized."""


class DatabaseVersionError(RuntimeError):
    """Raised when the on-disk schema version is not supported by this build."""


class DatabaseInitializationError(RuntimeError):
    """Raised when the SQLite schema cannot be initialized."""
