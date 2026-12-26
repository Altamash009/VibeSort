"""HTTP routes for health, demo sessions, profile editing, and Spark lifecycle."""

from __future__ import annotations

from typing import Any

from flask import Blueprint, current_app, jsonify, request, session
from sqlalchemy.exc import SQLAlchemyError

from . import connections, matching, services, similar_people, workspace_ai
from .db import Database
from .errors import ApiError, DatabaseNotInitializedError, DatabaseVersionError

api_bp = Blueprint("api", __name__, url_prefix="/api")


def _database() -> Database:
    return current_app.extensions["vibesort_db"]


def _authenticated_profile_id() -> str:
    profile_id = session.get("profile_id")
    if not isinstance(profile_id, str) or not profile_id:
        raise ApiError(
            401,
            "authentication_required",
            "Select a demo profile before continuing.",
        )
    return profile_id


def _json_object() -> dict[str, Any]:
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        raise ApiError(
            400,
            "invalid_json",
            "Request body must be a JSON object.",
        )
    return payload


def _query_limit() -> int:
    raw = request.args.get("limit")
    if raw is None or raw == "":
        return matching.DEFAULT_LIMIT
    try:
        return int(raw)
    except (TypeError, ValueError) as exc:
        raise matching.MatchingError(
            "invalid_limit",
            f"limit must be an integer between 1 and {matching.MAX_LIMIT}.",
            400,
        ) from exc


def _session_payload(authenticated: bool, profile: dict[str, Any] | None) -> dict[str, Any]:
    return {"authenticated": authenticated, "profile": profile}


@api_bp.get("/health")
def health() -> Any:
    try:
        snapshot = services.build_health_snapshot(
            _database(), current_app.extensions.get("vibesort_settings")
        )
    except (DatabaseNotInitializedError, DatabaseVersionError) as exc:
        return (
            jsonify(
                {
                    "status": "error",
                    "error": {"code": "database_unavailable", "message": str(exc)},
                }
            ),
            503,
        )
    except SQLAlchemyError:
        current_app.logger.exception("Health check could not query the database")
        return (
            jsonify(
                {
                    "status": "error",
                    "error": {
                        "code": "database_error",
                        "message": "The database could not be inspected.",
                    },
                }
            ),
            503,
        )
    return jsonify(snapshot)


@api_bp.get("/profiles")
def profiles() -> Any:
    with _database().session() as db_session:
        items = services.list_demo_profiles(db_session)
    return jsonify({"profiles": items, "count": len(items)})


@api_bp.get("/session")
def get_session() -> Any:
    profile_id = session.get("profile_id")
    if not isinstance(profile_id, str) or not profile_id:
        return jsonify(_session_payload(False, None))

    with _database().session() as db_session:
        profile = services.get_demo_profile(db_session, profile_id)
    if profile is None:
        session.clear()
        return jsonify(_session_payload(False, None))
    return jsonify(_session_payload(True, profile))


@api_bp.post("/session")
def select_session() -> Any:
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        raise ApiError(
            400,
            "invalid_json",
            "Request body must be a JSON object with a profile_id field.",
        )
    profile_id = payload.get("profile_id")
    if not isinstance(profile_id, str) or not profile_id.strip():
        raise ApiError(
            400,
            "invalid_profile_id",
            "profile_id is required and must be a non-empty string.",
        )

    with _database().session() as db_session:
        profile = services.select_demo_profile(db_session, profile_id)

    session.clear()
    session.permanent = True
    session["profile_id"] = profile["id"]
    return jsonify(_session_payload(True, profile))


@api_bp.delete("/session")
def clear_session() -> Any:
    session.clear()
    return jsonify(_session_payload(False, None))


@api_bp.get("/me/profile")
def get_my_profile() -> Any:
    profile_id = _authenticated_profile_id()
    with _database().session() as db_session:
        profile = services.get_authenticated_profile(db_session, profile_id)
    return jsonify({"profile": profile})


@api_bp.patch("/me/profile")
def update_my_profile() -> Any:
    profile_id = _authenticated_profile_id()
    payload = _json_object()
    with _database().session() as db_session:
        profile = services.update_authenticated_profile(
            db_session, profile_id, payload
        )
    return jsonify({"profile": profile})


@api_bp.get("/sparks")
def list_sparks() -> Any:
    with _database().session() as db_session:
        items = services.list_published_sparks(
            db_session,
            community=request.args.get("community"),
            intent=request.args.get("intent"),
        )
    return jsonify({"sparks": items, "count": len(items)})


@api_bp.post("/sparks")
def create_spark() -> Any:
    owner_id = _authenticated_profile_id()
    payload = _json_object()
    with _database().session() as db_session:
        spark = services.create_spark(db_session, owner_id, payload)
    return jsonify({"spark": spark}), 201


@api_bp.get("/me/sparks")
def list_my_sparks() -> Any:
    owner_id = _authenticated_profile_id()
    with _database().session() as db_session:
        items = services.list_own_sparks(
            db_session, owner_id, status=request.args.get("status")
        )
    return jsonify({"sparks": items, "count": len(items)})


@api_bp.get("/sparks/<spark_id>")
def get_spark(spark_id: str) -> Any:
    viewer_id = session.get("profile_id")
    viewer = viewer_id if isinstance(viewer_id, str) and viewer_id else None
    with _database().session() as db_session:
        spark = services.get_spark_detail(db_session, spark_id, viewer_id=viewer)
    return jsonify({"spark": spark})


@api_bp.patch("/sparks/<spark_id>")
def update_spark(spark_id: str) -> Any:
    actor_id = _authenticated_profile_id()
    payload = _json_object()
    with _database().session() as db_session:
        spark = services.update_spark(db_session, actor_id, spark_id, payload)
    return jsonify({"spark": spark})


@api_bp.get("/me/recommendations/sparks")
@api_bp.get("/discover/sparks")
def recommend_sparks_route() -> Any:
    actor_id = _authenticated_profile_id()
    limit = _query_limit()
    filters = {}
    community = request.args.get("community")
    if community:
        filters["community"] = community
    intent = request.args.get("intent")
    if intent:
        filters["intent"] = intent

    with _database().session() as db_session:
        page = matching.recommend_sparks(actor_id, filters=filters, limit=limit)
        payload = services.serialize_recommendation_page(db_session, page)
    return jsonify(payload)


@api_bp.get("/sparks/<spark_id>/matches/people")
@api_bp.get("/sparks/<spark_id>/matches")
def recommend_people_route(spark_id: str) -> Any:
    actor_id = _authenticated_profile_id()
    limit = _query_limit()

    with _database().session() as db_session:
        page = matching.recommend_people(actor_id, spark_id, limit=limit)
        payload = services.serialize_recommendation_page(db_session, page)
    return jsonify(payload)


@api_bp.get("/conversations")
def list_conversations() -> Any:
    actor_id = _authenticated_profile_id()
    with _database().session() as db_session:
        items = services.list_user_conversations(db_session, actor_id)
        total_unread = services.get_user_unread_summary(db_session, actor_id)["unread_count"]
    return jsonify({"conversations": items, "count": len(items), "unread_count": total_unread})


@api_bp.get("/conversations/unread")
def get_unread_count() -> Any:
    actor_id = _authenticated_profile_id()
    with _database().session() as db_session:
        summary = services.get_user_unread_summary(db_session, actor_id)
    return jsonify(summary)


@api_bp.post("/conversations")
def create_conversation() -> Any:
    actor_id = _authenticated_profile_id()
    payload = _json_object()
    recipient_id = payload.get("recipient_id")
    with _database().session() as db_session:
        conv = services.start_or_get_conversation(db_session, actor_id, recipient_id)
    return jsonify(conv), 200


@api_bp.get("/conversations/<conversation_id>")
def get_conversation_route(conversation_id: str) -> Any:
    actor_id = _authenticated_profile_id()
    with _database().session() as db_session:
        conv = services.get_conversation_detail(db_session, actor_id, conversation_id)
    return jsonify(conv)


@api_bp.get("/conversations/<conversation_id>/messages")
def list_messages_route(conversation_id: str) -> Any:
    actor_id = _authenticated_profile_id()
    limit_raw = request.args.get("limit")
    limit = 50
    if limit_raw is not None and limit_raw != "":
        try:
            limit = int(limit_raw)
        except (TypeError, ValueError) as exc:
            raise ApiError(400, "invalid_limit", "limit must be an integer between 1 and 100.") from exc

    before_created_at_raw = request.args.get("before_created_at")
    before_created_at = None
    if before_created_at_raw is not None and before_created_at_raw != "":
        try:
            before_created_at = int(before_created_at_raw)
        except (TypeError, ValueError) as exc:
            raise ApiError(400, "invalid_cursor", "before_created_at must be an integer timestamp.") from exc

    before_id = request.args.get("before_id")

    with _database().session() as db_session:
        result = services.list_conversation_messages(
            db_session,
            actor_id,
            conversation_id,
            limit=limit,
            before_created_at=before_created_at,
            before_id=before_id,
        )
    return jsonify(result)


@api_bp.post("/conversations/<conversation_id>/messages")
def send_message_route(conversation_id: str) -> Any:
    actor_id = _authenticated_profile_id()
    payload = _json_object()
    body = payload.get("body")
    with _database().session() as db_session:
        message = services.send_message(db_session, actor_id, conversation_id, body)
    return jsonify(message), 201


@api_bp.post("/conversations/<conversation_id>/read")
def mark_read_route(conversation_id: str) -> Any:
    actor_id = _authenticated_profile_id()
    with _database().session() as db_session:
        result = services.mark_conversation_read(db_session, actor_id, conversation_id)
    return jsonify(result)


@api_bp.get("/conversations/<conversation_id>/workspace")
def get_conversation_workspace_route(conversation_id: str) -> Any:
    actor_id = _authenticated_profile_id()
    with _database().session() as db_session:
        result = services.get_conversation_workspace(
            db_session, actor_id, conversation_id
        )
    return jsonify(result)


# ---------------------------------------------------------------------------
# Day 5: Collaboration Workspaces
# ---------------------------------------------------------------------------


@api_bp.post("/workspaces")
def create_workspace_route() -> Any:
    actor_id = _authenticated_profile_id()
    payload = _json_object()
    with _database().session() as db_session:
        workspace = services.create_workspace(db_session, actor_id, payload)
    return jsonify({"workspace": workspace}), 201


@api_bp.get("/workspaces")
def list_workspaces_route() -> Any:
    actor_id = _authenticated_profile_id()
    with _database().session() as db_session:
        items = services.list_user_workspaces(db_session, actor_id)
    return jsonify({"workspaces": items, "count": len(items)})


@api_bp.get("/workspaces/<workspace_id>")
def get_workspace_route(workspace_id: str) -> Any:
    actor_id = _authenticated_profile_id()
    with _database().session() as db_session:
        workspace = services.get_workspace_detail(db_session, actor_id, workspace_id)
    return jsonify({"workspace": workspace})


@api_bp.patch("/workspaces/<workspace_id>")
def update_workspace_route(workspace_id: str) -> Any:
    actor_id = _authenticated_profile_id()
    payload = _json_object()
    with _database().session() as db_session:
        workspace = services.update_workspace(
            db_session, actor_id, workspace_id, payload
        )
    return jsonify({"workspace": workspace})


@api_bp.get("/workspaces/<workspace_id>/tasks")
def list_workspace_tasks_route(workspace_id: str) -> Any:
    actor_id = _authenticated_profile_id()
    with _database().session() as db_session:
        tasks = services.list_workspace_tasks(db_session, actor_id, workspace_id)
    return jsonify({"tasks": tasks, "count": len(tasks)})


@api_bp.post("/workspaces/<workspace_id>/tasks")
def create_workspace_task_route(workspace_id: str) -> Any:
    actor_id = _authenticated_profile_id()
    payload = _json_object()
    with _database().session() as db_session:
        task = services.create_workspace_task(
            db_session, actor_id, workspace_id, payload
        )
    return jsonify({"task": task}), 201


@api_bp.patch("/workspaces/<workspace_id>/tasks/<task_id>")
def update_workspace_task_route(workspace_id: str, task_id: str) -> Any:
    actor_id = _authenticated_profile_id()
    payload = _json_object()
    with _database().session() as db_session:
        task = services.update_workspace_task(
            db_session, actor_id, workspace_id, task_id, payload
        )
    return jsonify({"task": task})


@api_bp.delete("/workspaces/<workspace_id>/tasks/<task_id>")
def delete_workspace_task_route(workspace_id: str, task_id: str) -> Any:
    actor_id = _authenticated_profile_id()
    with _database().session() as db_session:
        result = services.delete_workspace_task(
            db_session, actor_id, workspace_id, task_id
        )
    return jsonify(result)


@api_bp.get("/workspaces/<workspace_id>/notes")
def list_workspace_notes_route(workspace_id: str) -> Any:
    actor_id = _authenticated_profile_id()
    with _database().session() as db_session:
        notes = services.list_workspace_notes(db_session, actor_id, workspace_id)
    return jsonify({"notes": notes, "count": len(notes)})


@api_bp.post("/workspaces/<workspace_id>/notes")
def create_workspace_note_route(workspace_id: str) -> Any:
    actor_id = _authenticated_profile_id()
    payload = _json_object()
    with _database().session() as db_session:
        note = services.create_workspace_note(
            db_session, actor_id, workspace_id, payload
        )
    return jsonify({"note": note}), 201


@api_bp.patch("/workspaces/<workspace_id>/notes/<note_id>")
def update_workspace_note_route(workspace_id: str, note_id: str) -> Any:
    actor_id = _authenticated_profile_id()
    payload = _json_object()
    with _database().session() as db_session:
        note = services.update_workspace_note(
            db_session, actor_id, workspace_id, note_id, payload
        )
    return jsonify({"note": note})


@api_bp.delete("/workspaces/<workspace_id>/notes/<note_id>")
def delete_workspace_note_route(workspace_id: str, note_id: str) -> Any:
    actor_id = _authenticated_profile_id()
    with _database().session() as db_session:
        result = services.delete_workspace_note(
            db_session, actor_id, workspace_id, note_id
        )
    return jsonify(result)


@api_bp.get("/workspaces/<workspace_id>/resources")
def list_workspace_resources_route(workspace_id: str) -> Any:
    actor_id = _authenticated_profile_id()
    with _database().session() as db_session:
        resources = services.list_workspace_resources(db_session, actor_id, workspace_id)
    return jsonify({"resources": resources, "count": len(resources)})


@api_bp.post("/workspaces/<workspace_id>/resources")
def create_workspace_resource_route(workspace_id: str) -> Any:
    actor_id = _authenticated_profile_id()
    payload = _json_object()
    with _database().session() as db_session:
        resource = services.create_workspace_resource(
            db_session, actor_id, workspace_id, payload
        )
    return jsonify({"resource": resource}), 201


@api_bp.delete("/workspaces/<workspace_id>/resources/<resource_id>")
def delete_workspace_resource_route(workspace_id: str, resource_id: str) -> Any:
    actor_id = _authenticated_profile_id()
    with _database().session() as db_session:
        result = services.delete_workspace_resource(
            db_session, actor_id, workspace_id, resource_id
        )
    return jsonify(result)


@api_bp.get("/workspaces/<workspace_id>/activity")
def list_workspace_activity_route(workspace_id: str) -> Any:
    actor_id = _authenticated_profile_id()
    limit = 50
    limit_raw = request.args.get("limit")
    if limit_raw is not None and limit_raw != "":
        try:
            limit = int(limit_raw)
        except (TypeError, ValueError) as exc:
            raise ApiError(
                400,
                "invalid_limit",
                "limit must be an integer between 1 and 100.",
            ) from exc
    before_created_at_raw = request.args.get("before_created_at")
    before_created_at = None
    if before_created_at_raw is not None and before_created_at_raw != "":
        try:
            before_created_at = int(before_created_at_raw)
        except (TypeError, ValueError) as exc:
            raise ApiError(
                400,
                "invalid_cursor",
                "before_created_at must be an integer timestamp.",
            ) from exc
    before_id = request.args.get("before_id")
    with _database().session() as db_session:
        result = services.list_workspace_activity(
            db_session,
            actor_id,
            workspace_id,
            limit=limit,
            before_created_at=before_created_at,
            before_id=before_id,
        )
    return jsonify(result)


# ---------------------------------------------------------------------------
# Day 6: Connections Hub, Similar People, and Workspace AI
# ---------------------------------------------------------------------------


def _integer_query(name: str, *, message: str, code: str = "invalid_filter") -> int | None:
    raw = request.args.get(name)
    if raw is None or raw == "":
        return None
    try:
        return int(raw)
    except (TypeError, ValueError) as exc:
        raise ApiError(400, code, message) from exc


@api_bp.get("/connections")
def list_connections_route() -> Any:
    actor_id = _authenticated_profile_id()
    limit = _integer_query(
        "limit",
        message=(
            f"limit must be an integer between 1 and {connections.CONNECTIONS_MAX_LIMIT}."
        ),
        code="invalid_limit",
    )
    with _database().session() as db_session:
        result = connections.list_connections(
            db_session,
            actor_id,
            filter_name=request.args.get("filter", "all"),
            search=request.args.get("q"),
            limit=limit if limit is not None else connections.CONNECTIONS_DEFAULT_LIMIT,
            cursor=request.args.get("cursor"),
        )
    return jsonify(result)


@api_bp.get("/connections/summary")
def get_connections_summary_route() -> Any:
    actor_id = _authenticated_profile_id()
    with _database().session() as db_session:
        result = connections.get_connections_summary(db_session, actor_id)
    return jsonify(result)


@api_bp.get("/connections/similar")
def list_similar_people_route() -> Any:
    actor_id = _authenticated_profile_id()
    limit = _integer_query(
        "limit",
        message="limit must be an integer between 1 and 20.",
        code="invalid_limit",
    )
    search = request.args.get("q") if "q" in request.args else request.args.get("search")
    result = similar_people.similar_people(
        actor_id,
        limit=limit if limit is not None else 10,
        community=request.args.get("community"),
        search=search,
        min_score=request.args.get("min_score"),
        min_similarity=request.args.get("min_similarity"),
        include_existing=request.args.get("include_existing", False),
        refresh=request.args.get("refresh", False),
    )
    return jsonify(result)


@api_bp.post("/workspaces/<workspace_id>/ai/overview")
def workspace_ai_overview_route(workspace_id: str) -> Any:
    actor_id = _authenticated_profile_id()
    payload = _json_object()
    settings = current_app.extensions["vibesort_settings"]
    with _database().session() as db_session:
        result = workspace_ai.workspace_overview(
            db_session, actor_id, workspace_id, payload, settings=settings
        )
    return jsonify(result)


@api_bp.post("/workspaces/<workspace_id>/ai/task-plan")
def workspace_ai_task_plan_route(workspace_id: str) -> Any:
    actor_id = _authenticated_profile_id()
    payload = _json_object()
    settings = current_app.extensions["vibesort_settings"]
    with _database().session() as db_session:
        result = workspace_ai.workspace_task_plan(
            db_session, actor_id, workspace_id, payload, settings=settings
        )
    return jsonify(result)


@api_bp.post("/workspaces/<workspace_id>/ai/assignments")
def workspace_ai_assignments_route(workspace_id: str) -> Any:
    actor_id = _authenticated_profile_id()
    payload = _json_object()
    settings = current_app.extensions["vibesort_settings"]
    with _database().session() as db_session:
        result = workspace_ai.workspace_assignment(
            db_session, actor_id, workspace_id, payload, settings=settings
        )
    return jsonify(result)


@api_bp.post("/workspaces/<workspace_id>/ai/progress")
def workspace_ai_progress_route(workspace_id: str) -> Any:
    actor_id = _authenticated_profile_id()
    payload = _json_object()
    settings = current_app.extensions["vibesort_settings"]
    with _database().session() as db_session:
        result = workspace_ai.workspace_progress(
            db_session, actor_id, workspace_id, payload, settings=settings
        )
    return jsonify(result)


@api_bp.post("/workspaces/<workspace_id>/ai/assistant")
def workspace_ai_assistant_route(workspace_id: str) -> Any:
    actor_id = _authenticated_profile_id()
    payload = _json_object()
    settings = current_app.extensions["vibesort_settings"]
    with _database().session() as db_session:
        result = workspace_ai.workspace_assistant(
            db_session, actor_id, workspace_id, payload, settings=settings
        )
    return jsonify(result)
