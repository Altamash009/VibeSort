"""Provider protocol and typed, sanitized LLM failures."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Protocol


@dataclass(frozen=True)
class LLMUsage:
    input_tokens: int | None = None
    output_tokens: int | None = None
    total_tokens: int | None = None


@dataclass(frozen=True)
class LLMResult:
    text: str
    usage: LLMUsage


class LLMProviderError(Exception):
    """A sanitized provider failure that never embeds credentials or payloads."""

    SYSTEMIC_CODES = frozenset(
        {
            "not_configured",
            "authentication_failed",
            "quota_exceeded",
            "rate_limited",
            "timeout",
            "provider_unavailable",
            "invalid_request",
        }
    )

    def __init__(
        self,
        code: str,
        message: str,
        *,
        retryable: bool = False,
        status_code: int | None = None,
    ) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.retryable = retryable
        self.status_code = status_code


class LLMProvider(Protocol):
    def generate_json(
        self,
        *,
        system_instruction: str,
        user_prompt: str,
        response_schema: dict[str, Any],
        timeout_seconds: float,
    ) -> LLMResult: ...
