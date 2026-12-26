"""Gemma 4 adapter for the official google-genai SDK."""

from __future__ import annotations

import json
from typing import Any

import httpx

from .config import Settings
from .llm_provider import LLMProviderError, LLMResult, LLMUsage


class GeminiProvider:
    def __init__(self, *, api_key: str, model: str) -> None:
        if not api_key:
            raise LLMProviderError(
                "not_configured",
                "Gemma reasoning is not configured on the server.",
            )
        self._api_key = api_key
        self._model = model

    def generate_json(
        self,
        *,
        system_instruction: str,
        user_prompt: str,
        response_schema: dict[str, Any],
        timeout_seconds: float,
    ) -> LLMResult:
        from google import genai
        from google.genai import errors, types

        timeout_ms = max(1, int(round(timeout_seconds * 1000)))
        config_kwargs: dict[str, Any] = {
            "system_instruction": system_instruction,
            "temperature": 0.0,
            "max_output_tokens": 2048,
        }
        prompt = user_prompt
        if "gemma-4" in self._model.lower():
            prompt = (
                user_prompt
                + "\nReturn only one valid JSON object matching this JSON Schema exactly. "
                "Do not add extra keys, markdown fences, or commentary.\n"
                + json.dumps(response_schema, ensure_ascii=False, separators=(",", ":"))
            )
        else:
            config_kwargs["response_mime_type"] = "application/json"
            config_kwargs["response_json_schema"] = response_schema

        try:
            client = genai.Client(
                api_key=self._api_key,
                http_options=types.HttpOptions(
                    timeout=timeout_ms,
                    retry_options=types.HttpRetryOptions(attempts=1),
                ),
            )
            response = client.models.generate_content(
                model=self._model,
                contents=prompt,
                config=types.GenerateContentConfig(**config_kwargs),
            )
        except (httpx.TimeoutException, TimeoutError) as exc:
            raise LLMProviderError(
                "timeout",
                "Gemma did not respond within the server timeout.",
                retryable=True,
            ) from exc
        except errors.APIError as exc:
            raise self._translate_api_error(exc) from exc
        except httpx.HTTPError as exc:
            raise LLMProviderError(
                "provider_unavailable",
                "Gemma could not be reached.",
                retryable=True,
            ) from exc
        except LLMProviderError:
            raise
        except Exception as exc:
            raise LLMProviderError(
                "provider_unavailable",
                "Gemma reasoning is temporarily unavailable.",
                retryable=True,
            ) from exc

        text = getattr(response, "text", None)
        if not isinstance(text, str):
            raise LLMProviderError(
                "empty_output",
                "Gemma returned no structured text.",
                retryable=True,
            )
        metadata = getattr(response, "usage_metadata", None)
        usage = LLMUsage(
            input_tokens=getattr(metadata, "prompt_token_count", None),
            output_tokens=getattr(metadata, "candidates_token_count", None),
            total_tokens=getattr(metadata, "total_token_count", None),
        )
        return LLMResult(text=text, usage=usage)

    @staticmethod
    def _translate_api_error(exc: Exception) -> LLMProviderError:
        code = getattr(exc, "code", None)
        status = str(getattr(exc, "status", "") or "").lower()
        message = str(getattr(exc, "message", "") or "").lower()
        detail = f"{status} {message}"
        try:
            code_int = int(code) if code is not None else None
        except (TypeError, ValueError):
            code_int = None

        if code_int in (401, 403) or (code_int == 400 and "api key" in detail and any(
            word in detail for word in ("invalid", "expired", "missing", "not valid")
        )):
            return LLMProviderError(
                "authentication_failed",
                "Gemma rejected the server credentials. Check GEMINI_API_KEY.",
                status_code=code_int,
            )
        if code_int == 429:
            if "quota" in detail or "billing" in detail:
                return LLMProviderError(
                    "quota_exceeded",
                    "The Gemma API quota or billing limit was reached. Deterministic scores remain available.",
                    retryable=False,
                    status_code=code_int,
                )
            return LLMProviderError(
                "rate_limited",
                "Gemma rate-limited this request. Deterministic scores remain available.",
                retryable=True,
                status_code=code_int,
            )
        if code_int in (408, 504):
            return LLMProviderError(
                "timeout",
                "Gemma did not respond within the server timeout.",
                retryable=True,
                status_code=code_int,
            )
        if code_int is not None and 500 <= code_int <= 599:
            return LLMProviderError(
                "provider_unavailable",
                "Gemma is temporarily unavailable.",
                retryable=True,
                status_code=code_int,
            )
        if code_int == 400:
            return LLMProviderError(
                "invalid_request",
                "Gemma rejected the request configuration. Deterministic scores remain available.",
                status_code=code_int,
            )
        return LLMProviderError(
            "provider_unavailable",
            "Gemma reasoning is temporarily unavailable.",
            retryable=True,
            status_code=code_int,
        )


def build_provider(settings: Settings) -> GeminiProvider:
    if settings.llm_provider != "gemini":
        raise LLMProviderError(
            "not_configured",
            "The configured reasoning provider is not available.",
        )
    if not settings.gemini_api_key:
        raise LLMProviderError(
            "not_configured",
            "Gemma reasoning is not configured on the server.",
        )
    return GeminiProvider(api_key=settings.gemini_api_key, model=settings.llm_model)


__all__ = ["GeminiProvider", "build_provider"]
