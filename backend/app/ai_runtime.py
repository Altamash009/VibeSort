"""Shared bounded structured-JSON calls, validation retries, and safe caching."""

from __future__ import annotations

import json
import logging
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from .config import Settings
from .llm_provider import LLMProvider, LLMProviderError
from .matching_cache import MatchingCache

LOGGER = logging.getLogger(__name__)
MAX_OUTPUT_RETRIES = 1


class StructuredValidationError(ValueError):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


@dataclass(frozen=True)
class StructuredCallResult:
    data: dict[str, Any] | None
    status: str
    message: str | None
    cache_hit: bool = False
    provider_calls: int = 0
    retries: int = 0
    usage: dict[str, int | None] | None = None
    validation_error_code: str | None = None
    provider_error_code: str | None = None


class _UsageTotals:
    def __init__(self) -> None:
        self.input_tokens: int | None = None
        self.output_tokens: int | None = None
        self.total_tokens: int | None = None

    def add(self, usage: Any) -> None:
        for field in ("input_tokens", "output_tokens", "total_tokens"):
            value = getattr(usage, field, None)
            if isinstance(value, int) and not isinstance(value, bool):
                current = getattr(self, field)
                setattr(self, field, value if current is None else current + value)

    def as_dict(self) -> dict[str, int | None]:
        return {
            "input_tokens": self.input_tokens,
            "output_tokens": self.output_tokens,
            "total_tokens": self.total_tokens,
        }


def _retry_prompt(original_prompt: str, reason_code: str) -> str:
    safe_reason = "".join(
        ch for ch in str(reason_code).lower() if ch.isalnum() or ch == "_"
    )[:60]
    return (
        original_prompt
        + "\nYour previous response could not be accepted ("
        + safe_reason
        + "). Return exactly one valid JSON object matching the supplied schema. "
        "Do not repeat the error and do not add markdown fences or extra text."
    )


def _cache_key_material(
    *,
    operation: str,
    provider: str,
    model: str,
    prompt_version: str,
    schema_version: str,
    source_fingerprint: str,
    subject_fingerprint: str = "",
) -> dict[str, str]:
    return {
        "operation": operation,
        "provider": provider,
        "model": model,
        "prompt_version": prompt_version,
        "schema_version": schema_version,
        "source_fingerprint": source_fingerprint,
        "subject_fingerprint": subject_fingerprint,
    }


def make_operation_cache_key(
    *,
    operation: str,
    provider: str,
    model: str,
    prompt_version: str,
    schema_version: str,
    source_fingerprint: str,
    subject_fingerprint: str = "",
) -> str:
    import hashlib

    material = _cache_key_material(
        operation=operation,
        provider=provider,
        model=model,
        prompt_version=prompt_version,
        schema_version=schema_version,
        source_fingerprint=source_fingerprint,
        subject_fingerprint=subject_fingerprint,
    )
    encoded = json.dumps(material, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def fingerprint(value: Any) -> str:
    import hashlib

    encoded = json.dumps(
        value, ensure_ascii=False, sort_keys=True, separators=(",", ":"), default=str
    ).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def run_structured_call(
    *,
    settings: Settings,
    operation: str,
    cache_key: str,
    system_instruction: str,
    user_prompt: str,
    response_schema: dict[str, Any],
    parser: Callable[[str], dict[str, Any]],
    provider_factory: Callable[[Settings], LLMProvider],
    enabled: bool | None = None,
    refresh: bool = False,
) -> StructuredCallResult:
    """Call the configured provider once with a single bounded retry.

    Model output is always passed through ``parser`` before it is returned or
    cached. Cache hits are re-validated so stale/malformed entries fall back to
    a fresh call instead of being trusted.
    """

    if enabled is None:
        enabled = bool(settings.llm_matching_enabled)
    if not enabled:
        return StructuredCallResult(
            data=None,
            status="disabled",
            message="AI assistance is disabled in this environment; showing deterministic results.",
        )
    if not settings.gemini_api_key:
        return StructuredCallResult(
            data=None,
            status="not_configured",
            message="Gemma is not configured on the server; showing deterministic results.",
        )

    cache = MatchingCache(settings.llm_cache_path, enabled=settings.llm_cache_enabled)
    if not refresh:
        cached = cache.get(cache_key)
        if cached is not None:
            try:
                validated = parser(json.dumps(cached, ensure_ascii=False, separators=(",", ":")))
            except (StructuredValidationError, ValueError, TypeError):
                validated = None
            if validated is not None:
                return StructuredCallResult(
                    data=validated,
                    status="cached",
                    message=None,
                    cache_hit=True,
                )

    try:
        provider = provider_factory(settings)
    except LLMProviderError as exc:
        LOGGER.warning(
            "Structured AI provider unavailable: operation=%s provider=%s model=%s code=%s",
            operation,
            settings.llm_provider,
            settings.llm_model,
            exc.code,
        )
        return StructuredCallResult(
            data=None,
            status="not_configured" if exc.code == "not_configured" else "fallback",
            message=exc.message,
            provider_error_code=exc.code,
        )

    usage = _UsageTotals()
    provider_calls = 0
    retries = 0
    attempt = 0
    prompt = user_prompt
    validation_error_code: str | None = None
    provider_error_code: str | None = None
    last_message: str | None = None

    while True:
        provider_calls += 1
        try:
            result = provider.generate_json(
                system_instruction=system_instruction,
                user_prompt=prompt,
                response_schema=response_schema,
                timeout_seconds=settings.llm_timeout_seconds,
            )
        except LLMProviderError as exc:
            provider_error_code = exc.code
            last_message = exc.message
            LOGGER.warning(
                "Structured AI provider failed: operation=%s provider=%s model=%s code=%s",
                operation,
                settings.llm_provider,
                settings.llm_model,
                exc.code,
            )
            if exc.retryable and attempt < MAX_OUTPUT_RETRIES:
                retries += 1
                attempt += 1
                prompt = _retry_prompt(user_prompt, exc.code)
                continue
            return StructuredCallResult(
                data=None,
                status="fallback",
                message=exc.message,
                provider_calls=provider_calls,
                retries=retries,
                usage=usage.as_dict(),
                validation_error_code=validation_error_code,
                provider_error_code=provider_error_code,
            )
        except Exception:
            LOGGER.warning(
                "Structured AI provider raised an unexpected error: operation=%s provider=%s model=%s",
                operation,
                settings.llm_provider,
                settings.llm_model,
            )
            return StructuredCallResult(
                data=None,
                status="fallback",
                message="AI assistance was temporarily unavailable; showing deterministic results.",
                provider_calls=provider_calls,
                retries=retries,
                usage=usage.as_dict(),
                validation_error_code=validation_error_code,
                provider_error_code=provider_error_code or "provider_unavailable",
            )

        usage.add(result.usage)
        try:
            validated = parser(result.text)
        except (StructuredValidationError, ValueError, TypeError) as exc:
            code = getattr(exc, "code", "invalid_output")
            validation_error_code = str(code)
            last_message = getattr(
                exc,
                "message",
                "AI returned a malformed response; showing deterministic results.",
            )
            LOGGER.warning(
                "Structured AI output rejected: operation=%s provider=%s model=%s code=%s",
                operation,
                settings.llm_provider,
                settings.llm_model,
                code,
            )
            if attempt < MAX_OUTPUT_RETRIES:
                retries += 1
                attempt += 1
                prompt = _retry_prompt(user_prompt, str(code))
                continue
            return StructuredCallResult(
                data=None,
                status="fallback",
                message=last_message,
                provider_calls=provider_calls,
                retries=retries,
                usage=usage.as_dict(),
                validation_error_code=validation_error_code,
                provider_error_code=provider_error_code,
            )

        cache.set(cache_key, validated)
        return StructuredCallResult(
            data=validated,
            status="ok",
            message=None,
            provider_calls=provider_calls,
            retries=retries,
            usage=usage.as_dict(),
        )


def llm_report(result: StructuredCallResult, settings: Settings) -> dict[str, Any]:
    return {
        "provider": settings.llm_provider,
        "model": settings.llm_model,
        "enabled": bool(settings.llm_matching_enabled),
        "configured": bool(settings.gemini_api_key),
        "status": result.status,
        "cache_hit": result.cache_hit,
        "provider_calls": result.provider_calls,
        "retries": result.retries,
        "usage": result.usage or {"input_tokens": None, "output_tokens": None, "total_tokens": None},
        "validation_error_code": result.validation_error_code,
        "provider_error_code": result.provider_error_code,
        "message": result.message,
    }


__all__ = [
    "MAX_OUTPUT_RETRIES",
    "StructuredCallResult",
    "StructuredValidationError",
    "fingerprint",
    "llm_report",
    "make_operation_cache_key",
    "run_structured_call",
]
