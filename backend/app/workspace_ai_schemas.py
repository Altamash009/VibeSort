"""Strict JSON schemas and validators for workspace collaboration AI."""

from __future__ import annotations

import json
from typing import Any

from .ai_runtime import StructuredValidationError
from .llm_schemas import MAX_OUTPUT_CHARS

NOT_ENOUGH_ASSIGNMENT_INFO = "Not enough information to recommend an assignee."
GROUNDING_LABELS = frozenset(
    {"workspace", "members", "tasks", "notes", "resources", "activity"}
)


def _text(value: Any, *, field: str, maximum: int, required: bool = True) -> str:
    if not isinstance(value, str):
        raise StructuredValidationError("invalid_type", f"{field} must be a string.")
    cleaned = " ".join(value.split())
    if required and not cleaned:
        raise StructuredValidationError("empty_text", f"{field} must not be empty.")
    if len(cleaned) > maximum:
        raise StructuredValidationError("field_too_long", f"{field} is too long.")
    return cleaned


def _text_list(
    value: Any,
    *,
    field: str,
    maximum_items: int,
    maximum_length: int,
    minimum_items: int = 0,
) -> list[str]:
    if not isinstance(value, list):
        raise StructuredValidationError("invalid_type", f"{field} must be an array of strings.")
    if len(value) > maximum_items:
        raise StructuredValidationError("too_many_items", f"{field} has too many items.")
    if len(value) < minimum_items:
        raise StructuredValidationError("too_few_items", f"{field} needs at least one item.")
    return [
        _text(item, field=field, maximum=maximum_length, required=True)
        for item in value
    ]


def _load_object(text: Any, required: set[str]) -> dict[str, Any]:
    if not isinstance(text, str):
        raise StructuredValidationError("invalid_type", "Model output must be text.")
    if len(text) > MAX_OUTPUT_CHARS:
        raise StructuredValidationError("output_too_long", "Model output is too long.")
    try:
        data = json.loads(text)
    except (json.JSONDecodeError, TypeError) as exc:
        raise StructuredValidationError("invalid_json", "Model output is not valid JSON.") from exc
    if not isinstance(data, dict):
        raise StructuredValidationError("invalid_json", "Model output must be a JSON object.")
    keys = set(data)
    if keys != required:
        code = "missing_field" if required - keys else "schema_mismatch"
        if (required - keys) and (keys - required):
            code = "schema_mismatch"
        raise StructuredValidationError(code, "Model output does not match the required schema.")
    return data


def _object_keys(value: Any, *, field: str, required: set[str]) -> dict[str, Any]:
    if not isinstance(value, dict):
        raise StructuredValidationError("invalid_type", f"{field} must be an object.")
    keys = set(value)
    if keys != required:
        code = "missing_field" if required - keys else "schema_mismatch"
        if (required - keys) and (keys - required):
            code = "schema_mismatch"
        raise StructuredValidationError(code, f"{field} does not match the required schema.")
    return value


def _bool(value: Any, *, field: str) -> bool:
    if not isinstance(value, bool):
        raise StructuredValidationError("invalid_type", f"{field} must be a boolean.")
    return value


def _enum(value: Any, *, field: str, allowed: frozenset[str]) -> str:
    if not isinstance(value, str) or value not in allowed:
        raise StructuredValidationError("invalid_enum", f"{field} is not allowed.")
    return value


def overview_schema() -> dict[str, Any]:
    return {
        "type": "object",
        "properties": {
            "project_summary": {"type": "string"},
            "objective_summary": {"type": "string"},
            "suggested_milestones": {
                "type": "array",
                "items": {"type": "string"},
            },
            "collaboration_considerations": {
                "type": "array",
                "items": {"type": "string"},
            },
            "risks": {"type": "array", "items": {"type": "string"}},
            "missing_information": {
                "type": "array",
                "items": {"type": "string"},
            },
        },
        "required": [
            "project_summary",
            "objective_summary",
            "suggested_milestones",
            "collaboration_considerations",
            "risks",
            "missing_information",
        ],
        "additionalProperties": False,
    }


def parse_overview(text: Any) -> dict[str, Any]:
    data = _load_object(text, set(overview_schema()["required"]))
    return {
        "project_summary": _text(
            data["project_summary"], field="project_summary", maximum=800
        ),
        "objective_summary": _text(
            data["objective_summary"], field="objective_summary", maximum=400
        ),
        "suggested_milestones": _text_list(
            data["suggested_milestones"],
            field="suggested_milestones",
            maximum_items=6,
            maximum_length=220,
        ),
        "collaboration_considerations": _text_list(
            data["collaboration_considerations"],
            field="collaboration_considerations",
            maximum_items=6,
            maximum_length=240,
        ),
        "risks": _text_list(
            data["risks"],
            field="risks",
            maximum_items=6,
            maximum_length=240,
        ),
        "missing_information": _text_list(
            data["missing_information"],
            field="missing_information",
            maximum_items=6,
            maximum_length=240,
        ),
    }


def task_plan_schema() -> dict[str, Any]:
    return {
        "type": "object",
        "properties": {
            "tasks": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "title": {"type": "string"},
                        "description": {"type": "string"},
                        "priority": {
                            "type": "string",
                            "enum": ["low", "medium", "high"],
                        },
                        "suggested_assignee_id": {
                            "type": ["string", "null"],
                        },
                        "reason": {"type": "string"},
                    },
                    "required": [
                        "title",
                        "description",
                        "priority",
                        "suggested_assignee_id",
                        "reason",
                    ],
                    "additionalProperties": False,
                },
            }
        },
        "required": ["tasks"],
        "additionalProperties": False,
    }


def parse_task_plan(text: Any, *, member_ids: frozenset[str]) -> dict[str, Any]:
    data = _load_object(text, {"tasks"})
    raw_tasks = data["tasks"]
    if not isinstance(raw_tasks, list):
        raise StructuredValidationError("invalid_type", "tasks must be an array.")
    if len(raw_tasks) < 4 or len(raw_tasks) > 10:
        raise StructuredValidationError(
            "invalid_task_count", "tasks must contain between 4 and 10 proposals."
        )
    parsed: list[dict[str, Any]] = []
    seen_titles: set[str] = set()
    for index, raw in enumerate(raw_tasks):
        task = _object_keys(
            raw,
            field=f"tasks[{index}]",
            required={
                "title",
                "description",
                "priority",
                "suggested_assignee_id",
                "reason",
            },
        )
        title = _text(task["title"], field="title", maximum=160)
        normalized_title = title.casefold()
        if normalized_title in seen_titles:
            raise StructuredValidationError(
                "duplicate_task_title", "Task proposals must have unique titles."
            )
        seen_titles.add(normalized_title)
        description = _text(
            task["description"], field="description", maximum=700, required=False
        )
        priority = _enum(
            task["priority"],
            field="priority",
            allowed=frozenset({"low", "medium", "high"}),
        )
        assignee = task["suggested_assignee_id"]
        if assignee is not None:
            if not isinstance(assignee, str) or assignee not in member_ids:
                raise StructuredValidationError(
                    "invalid_assignee",
                    "suggested_assignee_id must be null or a workspace member id.",
                )
        reason = _text(task["reason"], field="reason", maximum=300)
        parsed.append(
            {
                "title": title,
                "description": description,
                "priority": priority,
                "suggested_assignee_id": assignee,
                "reason": reason,
            }
        )
    return {"tasks": parsed}


def assignment_schema() -> dict[str, Any]:
    return {
        "type": "object",
        "properties": {
            "insufficient_information": {"type": "boolean"},
            "message": {"type": "string"},
            "recommended_assignee_id": {"type": ["string", "null"]},
            "recommendations": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "assignee_id": {"type": "string"},
                        "suitability": {
                            "type": "string",
                            "enum": ["high", "medium", "low"],
                        },
                        "reasons": {
                            "type": "array",
                            "items": {"type": "string"},
                        },
                        "considerations": {
                            "type": "array",
                            "items": {"type": "string"},
                        },
                    },
                    "required": [
                        "assignee_id",
                        "suitability",
                        "reasons",
                        "considerations",
                    ],
                    "additionalProperties": False,
                },
            },
        },
        "required": [
            "insufficient_information",
            "message",
            "recommended_assignee_id",
            "recommendations",
        ],
        "additionalProperties": False,
    }


def parse_assignment(text: Any, *, member_ids: frozenset[str]) -> dict[str, Any]:
    data = _load_object(text, set(assignment_schema()["required"]))
    insufficient = _bool(
        data["insufficient_information"], field="insufficient_information"
    )
    message = _text(data["message"], field="message", maximum=300)
    recommended = data["recommended_assignee_id"]
    raw_recommendations = data["recommendations"]
    if not isinstance(raw_recommendations, list) or len(raw_recommendations) > 3:
        raise StructuredValidationError(
            "invalid_type", "recommendations must be an array of at most three items."
        )
    recommendations: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    for index, raw in enumerate(raw_recommendations):
        item = _object_keys(
            raw,
            field=f"recommendations[{index}]",
            required={"assignee_id", "suitability", "reasons", "considerations"},
        )
        assignee_id = item["assignee_id"]
        if not isinstance(assignee_id, str) or assignee_id not in member_ids:
            raise StructuredValidationError(
                "invalid_assignee", "assignee_id must be a workspace member id."
            )
        if assignee_id in seen_ids:
            raise StructuredValidationError(
                "duplicate_assignee", "recommendations must not repeat a member."
            )
        seen_ids.add(assignee_id)
        suitability = _enum(
            item["suitability"],
            field="suitability",
            allowed=frozenset({"high", "medium", "low"}),
        )
        reasons = _text_list(
            item["reasons"],
            field="reasons",
            maximum_items=4,
            maximum_length=240,
            minimum_items=1,
        )
        considerations = _text_list(
            item["considerations"],
            field="considerations",
            maximum_items=3,
            maximum_length=240,
        )
        recommendations.append(
            {
                "assignee_id": assignee_id,
                "suitability": suitability,
                "reasons": reasons,
                "considerations": considerations,
            }
        )

    if insufficient:
        if recommended is not None or recommendations:
            raise StructuredValidationError(
                "invalid_insufficient_result",
                "An insufficient-information result cannot recommend an assignee.",
            )
        message = NOT_ENOUGH_ASSIGNMENT_INFO
    else:
        if recommended is None or not isinstance(recommended, str):
            raise StructuredValidationError(
                "missing_recommendation",
                "A recommendation is required when information is sufficient.",
            )
        if recommended not in member_ids:
            raise StructuredValidationError(
                "invalid_assignee", "recommended_assignee_id must be a workspace member id."
            )
        if not recommendations:
            raise StructuredValidationError(
                "missing_recommendation", "recommendations must not be empty."
            )
        if recommendations[0]["assignee_id"] != recommended:
            raise StructuredValidationError(
                "inconsistent_recommendation",
                "The top recommendation must match recommended_assignee_id.",
            )
    return {
        "insufficient_information": insufficient,
        "message": message,
        "recommended_assignee_id": recommended,
        "recommendations": recommendations,
    }


def progress_schema() -> dict[str, Any]:
    return {
        "type": "object",
        "properties": {
            "summary": {"type": "string"},
            "observations": {"type": "array", "items": {"type": "string"}},
            "bottlenecks": {"type": "array", "items": {"type": "string"}},
            "next_steps": {"type": "array", "items": {"type": "string"}},
        },
        "required": ["summary", "observations", "bottlenecks", "next_steps"],
        "additionalProperties": False,
    }


def parse_progress(text: Any) -> dict[str, Any]:
    data = _load_object(text, set(progress_schema()["required"]))
    return {
        "summary": _text(data["summary"], field="summary", maximum=800),
        "observations": _text_list(
            data["observations"],
            field="observations",
            maximum_items=6,
            maximum_length=240,
        ),
        "bottlenecks": _text_list(
            data["bottlenecks"],
            field="bottlenecks",
            maximum_items=6,
            maximum_length=240,
        ),
        "next_steps": _text_list(
            data["next_steps"],
            field="next_steps",
            maximum_items=6,
            maximum_length=240,
        ),
    }


def assistant_schema() -> dict[str, Any]:
    return {
        "type": "object",
        "properties": {
            "answer": {"type": "string"},
            "grounded_in": {"type": "array", "items": {"type": "string"}},
            "insufficient_information": {"type": "boolean"},
            "suggested_follow_up": {
                "type": "array",
                "items": {"type": "string"},
            },
        },
        "required": [
            "answer",
            "grounded_in",
            "insufficient_information",
            "suggested_follow_up",
        ],
        "additionalProperties": False,
    }


def parse_assistant(text: Any) -> dict[str, Any]:
    data = _load_object(text, set(assistant_schema()["required"]))
    raw_grounded = data["grounded_in"]
    if not isinstance(raw_grounded, list) or len(raw_grounded) > 6:
        raise StructuredValidationError(
            "invalid_type", "grounded_in must be an array of at most six labels."
        )
    grounded: list[str] = []
    for raw in raw_grounded:
        if not isinstance(raw, str) or raw not in GROUNDING_LABELS:
            raise StructuredValidationError(
                "invalid_grounding", "grounded_in contains an unsupported label."
            )
        if raw not in grounded:
            grounded.append(raw)
    return {
        "answer": _text(data["answer"], field="answer", maximum=1200),
        "grounded_in": grounded,
        "insufficient_information": _bool(
            data["insufficient_information"], field="insufficient_information"
        ),
        "suggested_follow_up": _text_list(
            data["suggested_follow_up"],
            field="suggested_follow_up",
            maximum_items=3,
            maximum_length=200,
        ),
    }


__all__ = [
    "GROUNDING_LABELS",
    "NOT_ENOUGH_ASSIGNMENT_INFO",
    "assignment_schema",
    "assistant_schema",
    "overview_schema",
    "parse_assignment",
    "parse_assistant",
    "parse_overview",
    "parse_progress",
    "parse_task_plan",
    "progress_schema",
    "task_plan_schema",
]
