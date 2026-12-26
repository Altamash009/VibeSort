"""Tests for Day 5 Collaboration Workspaces: lifecycle, membership, authorization, tasks, notes, resources, activity."""

from __future__ import annotations

import sqlite3
from pathlib import Path

import pytest

MAYA = "profile_maya_chen"
OMAR = "profile_omar_haddad"
HANA = "profile_hana_kim"
DIEGO = "profile_diego_santos"


def _login(client, profile_id: str) -> None:
    response = client.post("/api/session", json={"profile_id": profile_id})
    assert response.status_code == 200


def _conversation_id(client, other_id: str) -> str:
    response = client.post("/api/conversations", json={"recipient_id": other_id})
    assert response.status_code == 200
    return response.get_json()["id"]


def _create_workspace(
    client,
    conversation_id: str,
    *,
    name: str = "VibeSort Launch",
    description: str = "Ship the collaborative workspace milestone.",
    objective: str = "Launch a working prototype together.",
):
    return client.post(
        "/api/workspaces",
        json={
            "conversation_id": conversation_id,
            "name": name,
            "description": description,
            "objective": objective,
        },
    )


def _make_workspace(seeded_app, conversation_id: str | None = None):
    client_maya = seeded_app.test_client()
    _login(client_maya, MAYA)
    if conversation_id is None:
        conversation_id = _conversation_id(client_maya, OMAR)
    response = _create_workspace(client_maya, conversation_id)
    assert response.status_code == 201, response.get_json()
    workspace = response.get_json()["workspace"]
    return client_maya, workspace


def _new_clients(seeded_app):
    clients = {}
    for profile_id in (MAYA, OMAR, HANA):
        client = seeded_app.test_client()
        _login(client, profile_id)
        clients[profile_id] = client
    return clients


def test_unauthenticated_workspace_endpoints_rejected(seeded_app) -> None:
    client = seeded_app.test_client()
    auth_error = "authentication_required"

    checks = [
        ("get", "/api/workspaces", None),
        ("post", "/api/workspaces", {"conversation_id": "conv_x", "name": "Nope"}),
        ("get", "/api/workspaces/ws_missing", None),
        ("patch", "/api/workspaces/ws_missing", {"name": "Nope"}),
        ("get", "/api/workspaces/ws_missing/tasks", None),
        ("post", "/api/workspaces/ws_missing/tasks", {"title": "Task"}),
        ("patch", "/api/workspaces/ws_missing/tasks/t1", {"title": "Task"}),
        ("delete", "/api/workspaces/ws_missing/tasks/t1", None),
        ("get", "/api/workspaces/ws_missing/notes", None),
        ("post", "/api/workspaces/ws_missing/notes", {"content": "Note"}),
        ("patch", "/api/workspaces/ws_missing/notes/n1", {"content": "Note"}),
        ("delete", "/api/workspaces/ws_missing/notes/n1", None),
        ("get", "/api/workspaces/ws_missing/resources", None),
        ("post", "/api/workspaces/ws_missing/resources", {"title": "Docs", "url": "https://example.com"}),
        ("delete", "/api/workspaces/ws_missing/resources/r1", None),
        ("get", "/api/workspaces/ws_missing/activity", None),
        ("get", "/api/conversations/conv_x/workspace", None),
    ]
    for method, path, payload in checks:
        response = getattr(client, method)(path, json=payload) if payload is not None else getattr(client, method)(path)
        assert response.status_code == 401, (method, path, response.get_json())
        assert response.get_json()["error"]["code"] == auth_error


def test_participant_creates_workspace_with_owner_and_member(seeded_app) -> None:
    clients = _new_clients(seeded_app)
    maya, omar, hana = clients[MAYA], clients[OMAR], clients[HANA]
    conv_id = _conversation_id(maya, OMAR)

    response = _create_workspace(maya, conv_id)
    assert response.status_code == 201
    workspace = response.get_json()["workspace"]
    workspace_id = workspace["id"]

    assert workspace["name"] == "VibeSort Launch"
    assert workspace["description"] == "Ship the collaborative workspace milestone."
    assert workspace["objective"] == "Launch a working prototype together."
    assert workspace["status"] == "active"
    assert workspace["created_by"] == MAYA
    assert workspace["conversation_id"] == conv_id
    assert workspace["role"] == "owner"
    assert workspace["other_participant"]["id"] == OMAR
    assert workspace["task_counts"] == {
        "total": 0,
        "todo": 0,
        "in_progress": 0,
        "done": 0,
    }
    assert workspace["progress_percent"] == 0

    members = {member["user_id"]: member for member in workspace["members"]}
    assert set(members) == {MAYA, OMAR}
    assert members[MAYA]["role"] == "owner"
    assert members[OMAR]["role"] == "member"
    assert members[OMAR]["profile"]["display_name"] == "Omar Haddad"

    activities = workspace["recent_activity"]
    assert len(activities) == 1
    assert activities[0]["activity_type"] == "workspace_created"
    assert activities[0]["actor_id"] == MAYA
    assert activities[0]["actor"]["display_name"] == "Maya Chen"

    # Both participants can see the workspace and conversation linkage.
    omar_detail = omar.get(f"/api/workspaces/{workspace_id}")
    assert omar_detail.status_code == 200
    omar_ws = omar_detail.get_json()["workspace"]
    assert omar_ws["role"] == "member"
    assert omar_ws["other_participant"]["id"] == MAYA
    assert {m["user_id"]: m["role"] for m in omar_ws["members"]} == {
        MAYA: "owner",
        OMAR: "member",
    }

    conv_for_omar = omar.get(f"/api/conversations/{conv_id}").get_json()
    assert conv_for_omar["workspace"]["id"] == workspace_id
    assert conv_for_omar["workspace"]["status"] == "active"

    conv_ws = hana.get(f"/api/conversations/{conv_id}/workspace")
    assert conv_ws.status_code == 403
    assert conv_ws.get_json()["error"]["code"] == "conversation_forbidden"

    conv_ws_maya = maya.get(f"/api/conversations/{conv_id}/workspace")
    assert conv_ws_maya.status_code == 200
    assert conv_ws_maya.get_json()["workspace"]["id"] == workspace_id


def test_non_participant_cannot_create_or_view_workspace(seeded_app) -> None:
    clients = _new_clients(seeded_app)
    maya, hana = clients[MAYA], clients[HANA]
    conv_id = _conversation_id(maya, OMAR)

    forbidden_create = _create_workspace(hana, conv_id, name="Hijacked")
    assert forbidden_create.status_code == 403
    assert forbidden_create.get_json()["error"]["code"] == "conversation_forbidden"

    workspace = _create_workspace(maya, conv_id).get_json()["workspace"]
    workspace_id = workspace["id"]

    # Guessed workspace id is rejected for a signed-in non-member.
    for path in (
        f"/api/workspaces/{workspace_id}",
        f"/api/workspaces/{workspace_id}/tasks",
        f"/api/workspaces/{workspace_id}/notes",
        f"/api/workspaces/{workspace_id}/resources",
        f"/api/workspaces/{workspace_id}/activity",
    ):
        response = hana.get(path)
        assert response.status_code == 403
        assert response.get_json()["error"]["code"] == "workspace_forbidden"
    assert hana.patch(f"/api/workspaces/{workspace_id}", json={"name": "Nope"}).status_code == 403
    assert hana.post(f"/api/workspaces/{workspace_id}/tasks", json={"title": "Nope"}).status_code == 403
    assert hana.post(f"/api/workspaces/{workspace_id}/notes", json={"content": "Nope"}).status_code == 403
    assert (
        hana.post(
            f"/api/workspaces/{workspace_id}/resources",
            json={"title": "Nope", "url": "https://example.com"},
        ).status_code
        == 403
    )

    missing = maya.get("/api/workspaces/ws_does_not_exist")
    assert missing.status_code == 404
    assert missing.get_json()["error"]["code"] == "workspace_not_found"

    hana_list = hana.get("/api/workspaces").get_json()
    assert hana_list == {"workspaces": [], "count": 0}


def test_duplicate_workspace_creation_is_prevented(seeded_app) -> None:
    clients = _new_clients(seeded_app)
    maya, omar = clients[MAYA], clients[OMAR]
    conv_id = _conversation_id(maya, OMAR)

    first = _create_workspace(maya, conv_id)
    assert first.status_code == 201
    workspace_id = first.get_json()["workspace"]["id"]

    duplicate = _create_workspace(maya, conv_id, name="Second Workspace")
    assert duplicate.status_code == 409
    error = duplicate.get_json()["error"]
    assert error["code"] == "workspace_exists"
    assert error["details"]["workspace_id"] == workspace_id

    # The other participant also cannot create a second workspace for the conversation.
    duplicate_other = _create_workspace(omar, conv_id, name="Omar's Duplicate")
    assert duplicate_other.status_code == 409
    assert duplicate_other.get_json()["error"]["code"] == "workspace_exists"

    listed = maya.get("/api/workspaces").get_json()
    assert listed["count"] == 1


def test_workspace_creation_validation(seeded_app) -> None:
    clients = _new_clients(seeded_app)
    maya = clients[MAYA]
    conv_id = _conversation_id(maya, OMAR)

    missing_name = maya.post(
        "/api/workspaces", json={"conversation_id": conv_id, "description": "No name"}
    )
    assert missing_name.status_code == 400
    assert missing_name.get_json()["error"]["details"]["field"] == "name"

    blank_name = _create_workspace(maya, conv_id, name="   ")
    assert blank_name.status_code == 400
    assert blank_name.get_json()["error"]["details"]["field"] == "name"

    long_name = _create_workspace(maya, conv_id, name="x" * 121)
    assert long_name.status_code == 400
    assert long_name.get_json()["error"]["details"]["field"] == "name"

    long_description = _create_workspace(maya, conv_id, description="x" * 2001)
    assert long_description.status_code == 400
    assert long_description.get_json()["error"]["details"]["field"] == "description"

    long_objective = _create_workspace(maya, conv_id, objective="x" * 2001)
    assert long_objective.status_code == 400
    assert long_objective.get_json()["error"]["details"]["field"] == "objective"

    forged = maya.post(
        "/api/workspaces",
        json={
            "conversation_id": conv_id,
            "name": "Forged",
            "created_by": HANA,
            "status": "completed",
        },
    )
    assert forged.status_code == 400
    assert forged.get_json()["error"]["code"] == "validation_error"

    missing_conversation = maya.post("/api/workspaces", json={"name": "No conversation"})
    assert missing_conversation.status_code == 400
    assert missing_conversation.get_json()["error"]["details"]["field"] == "conversation_id"

    unknown_conversation = _create_workspace(maya, "conv_missing")
    assert unknown_conversation.status_code == 404
    assert unknown_conversation.get_json()["error"]["code"] == "conversation_not_found"

    # Nothing was created by the failed attempts.
    assert maya.get("/api/workspaces").get_json()["count"] == 0


def test_list_workspaces_ordering_and_counts(seeded_app) -> None:
    clients = _new_clients(seeded_app)
    maya, omar = clients[MAYA], clients[OMAR]
    conv_omar = _conversation_id(maya, OMAR)
    conv_hana = _conversation_id(maya, HANA)

    ws_omar = _create_workspace(maya, conv_omar, name="Omar Workspace").get_json()["workspace"]
    ws_hana = _create_workspace(maya, conv_hana, name="Hana Workspace").get_json()["workspace"]

    # Latest updated workspace appears first (Hana was created last).
    listed = maya.get("/api/workspaces").get_json()
    assert listed["count"] == 2
    assert [item["id"] for item in listed["workspaces"]] == [ws_hana["id"], ws_omar["id"]]

    # Meaningful activity on Omar's workspace moves it to the top and updates task counts.
    maya.post(
        f"/api/workspaces/{ws_omar['id']}/tasks",
        json={"title": "Draft roadmap", "status": "in_progress", "priority": "high"},
    )
    maya.post(
        f"/api/workspaces/{ws_omar['id']}/tasks",
        json={"title": "Ship wireframes", "status": "done", "priority": "medium"},
    )
    listed_after = maya.get("/api/workspaces").get_json()
    top = listed_after["workspaces"][0]
    assert top["id"] == ws_omar["id"]
    assert top["role"] == "owner"
    assert top["other_participant"]["id"] == OMAR
    assert top["task_counts"] == {
        "total": 2,
        "todo": 0,
        "in_progress": 1,
        "done": 1,
    }
    assert top["progress_percent"] == 50
    assert top["latest_activity"]["activity_type"] == "task_created"
    assert top["updated_at"] >= ws_omar["updated_at"]

    omar_list = omar.get("/api/workspaces").get_json()
    assert omar_list["count"] == 1
    assert omar_list["workspaces"][0]["role"] == "member"
    assert omar_list["workspaces"][0]["other_participant"]["id"] == MAYA

    hana_list = clients[HANA].get("/api/workspaces").get_json()
    assert hana_list["count"] == 1
    assert hana_list["workspaces"][0]["id"] == ws_hana["id"]


def test_workspace_update_permissions_and_completion_lifecycle(seeded_app) -> None:
    clients = _new_clients(seeded_app)
    maya, omar = clients[MAYA], clients[OMAR]
    _client, workspace = _make_workspace(seeded_app)
    workspace_id = workspace["id"]

    # Any member can edit name, description, objective while active.
    member_update = omar.patch(
        f"/api/workspaces/{workspace_id}",
        json={
            "name": "Renamed by Omar",
            "description": "Updated description",
            "objective": "Updated objective",
        },
    )
    assert member_update.status_code == 200
    updated = member_update.get_json()["workspace"]
    assert updated["name"] == "Renamed by Omar"
    assert updated["description"] == "Updated description"
    assert updated["objective"] == "Updated objective"
    assert updated["latest_activity"]["activity_type"] == "workspace_updated"

    # A member cannot complete the workspace.
    member_complete = omar.patch(f"/api/workspaces/{workspace_id}", json={"status": "completed"})
    assert member_complete.status_code == 403
    assert member_complete.get_json()["error"]["code"] == "owner_required"

    # Invalid status transitions are rejected for the owner.
    bad_status = maya.patch(f"/api/workspaces/{workspace_id}", json={"status": "archived"})
    assert bad_status.status_code == 400
    assert bad_status.get_json()["error"]["details"]["field"] == "status"

    completed = maya.patch(f"/api/workspaces/{workspace_id}", json={"status": "completed"})
    assert completed.status_code == 200
    completed_ws = completed.get_json()["workspace"]
    assert completed_ws["status"] == "completed"
    assert completed_ws["latest_activity"]["activity_type"] == "workspace_completed"
    assert completed_ws["latest_activity"]["actor_id"] == MAYA

    # Completing again is an invalid transition.
    again = maya.patch(f"/api/workspaces/{workspace_id}", json={"status": "completed"})
    assert again.status_code == 409
    assert again.get_json()["error"]["code"] == "invalid_workspace_transition"

    # Completed workspaces are read-only for content and related resources.
    blocked_calls = [
        maya.patch(f"/api/workspaces/{workspace_id}", json={"name": "Too late"}),
        omar.patch(f"/api/workspaces/{workspace_id}", json={"description": "Too late"}),
        maya.post(f"/api/workspaces/{workspace_id}/tasks", json={"title": "Too late"}),
        maya.post(f"/api/workspaces/{workspace_id}/notes", json={"content": "Too late"}),
        maya.post(
            f"/api/workspaces/{workspace_id}/resources",
            json={"title": "Too late", "url": "https://example.com"},
        ),
    ]
    for response in blocked_calls:
        assert response.status_code == 409
        assert response.get_json()["error"]["code"] == "workspace_completed"

    # Members cannot reopen; only the owner can.
    member_reopen = omar.patch(f"/api/workspaces/{workspace_id}", json={"status": "active"})
    assert member_reopen.status_code == 403
    assert member_reopen.get_json()["error"]["code"] == "owner_required"

    # Owner cannot combine reopening with edits in the same request.
    combined = maya.patch(
        f"/api/workspaces/{workspace_id}", json={"status": "active", "name": "Reopened name"}
    )
    assert combined.status_code == 409
    assert combined.get_json()["error"]["code"] == "workspace_completed"

    reopened = maya.patch(f"/api/workspaces/{workspace_id}", json={"status": "active"})
    assert reopened.status_code == 200
    reopened_ws = reopened.get_json()["workspace"]
    assert reopened_ws["status"] == "active"
    assert reopened_ws["latest_activity"]["activity_type"] == "workspace_reopened"

    # After reopening, modifications work again.
    assert maya.post(f"/api/workspaces/{workspace_id}/tasks", json={"title": "After reopen"}).status_code == 201

    # Protected fields cannot be forged through PATCH.
    protected = maya.patch(
        f"/api/workspaces/{workspace_id}", json={"created_by": OMAR, "conversation_id": "conv_other"}
    )
    assert protected.status_code == 400
    assert protected.get_json()["error"]["code"] == "validation_error"

    empty = maya.patch(f"/api/workspaces/{workspace_id}", json={})
    assert empty.status_code == 400


def test_task_crud_validation_and_cross_workspace_isolation(seeded_app) -> None:
    clients = _new_clients(seeded_app)
    maya, omar, hana = clients[MAYA], clients[OMAR], clients[HANA]
    _client, workspace = _make_workspace(seeded_app)
    workspace_id = workspace["id"]

    # Member creates a task assigned to the other participant.
    created = maya.post(
        f"/api/workspaces/{workspace_id}/tasks",
        json={
            "title": "Design landing page",
            "description": "Hero, pricing, and FAQ sections.",
            "status": "In Progress",
            "priority": "High",
            "assigned_to": OMAR,
            "created_by": HANA,
        },
    )
    # created_by spoofing is rejected rather than silently ignored.
    assert created.status_code == 400
    assert created.get_json()["error"]["code"] == "validation_error"

    created = omar.post(
        f"/api/workspaces/{workspace_id}/tasks",
        json={
            "title": "Design landing page",
            "description": "Hero, pricing, and FAQ sections.",
            "status": "In Progress",
            "priority": "High",
            "assigned_to": MAYA,
        },
    )
    assert created.status_code == 201
    task = created.get_json()["task"]
    task_id = task["id"]
    assert task["title"] == "Design landing page"
    assert task["status"] == "in_progress"
    assert task["priority"] == "high"
    assert task["assigned_to"] == MAYA
    assert task["assigned_to_profile"]["display_name"] == "Maya Chen"
    assert task["created_by"] == OMAR
    assert task["created_by_profile"]["display_name"] == "Omar Haddad"
    assert task["completed_at"] is None

    listed = maya.get(f"/api/workspaces/{workspace_id}/tasks").get_json()
    assert listed["count"] == 1
    assert listed["tasks"][0]["id"] == task_id

    # Invalid assignments and enums are rejected.
    invalid_assignment = maya.post(
        f"/api/workspaces/{workspace_id}/tasks",
        json={"title": "Nope", "assigned_to": HANA},
    )
    assert invalid_assignment.status_code == 400
    assert invalid_assignment.get_json()["error"]["details"]["field"] == "assigned_to"

    blank_assignee = maya.post(
        f"/api/workspaces/{workspace_id}/tasks",
        json={"title": "Nope", "assigned_to": "  "},
    )
    assert blank_assignee.status_code == 400

    invalid_status = maya.post(
        f"/api/workspaces/{workspace_id}/tasks",
        json={"title": "Nope", "status": "blocked"},
    )
    assert invalid_status.status_code == 400
    assert invalid_status.get_json()["error"]["details"]["field"] == "status"

    invalid_priority = maya.post(
        f"/api/workspaces/{workspace_id}/tasks",
        json={"title": "Nope", "priority": "urgent"},
    )
    assert invalid_priority.status_code == 400
    assert invalid_priority.get_json()["error"]["details"]["field"] == "priority"

    empty_title = maya.post(f"/api/workspaces/{workspace_id}/tasks", json={"title": "   "})
    assert empty_title.status_code == 400
    assert empty_title.get_json()["error"]["details"]["field"] == "title"

    protected = maya.post(
        f"/api/workspaces/{workspace_id}/tasks",
        json={"title": "Nope", "workspace_id": "ws_other", "completed_at": 123},
    )
    assert protected.status_code == 400

    # Member updates task status, assignment, priority, and title.
    moved = omar.patch(
        f"/api/workspaces/{workspace_id}/tasks/{task_id}",
        json={"status": "Done", "assigned_to": None},
    )
    assert moved.status_code == 200
    moved_task = moved.get_json()["task"]
    assert moved_task["status"] == "done"
    assert moved_task["assigned_to"] is None
    assert moved_task["assigned_to_profile"] is None
    assert moved_task["completed_at"] is not None
    assert moved_task["completed_at"] >= moved_task["created_at"]

    activity_after_complete = maya.get(f"/api/workspaces/{workspace_id}/activity").get_json()["activity"]
    assert activity_after_complete[0]["activity_type"] == "task_completed"
    assert "completed task" in activity_after_complete[0]["description"]

    # Reopening a done task clears completed_at.
    reopened_task = maya.patch(
        f"/api/workspaces/{workspace_id}/tasks/{task_id}",
        json={"status": "todo", "priority": "low", "title": "Design homepage"},
    ).get_json()["task"]
    assert reopened_task["status"] == "todo"
    assert reopened_task["priority"] == "low"
    assert reopened_task["title"] == "Design homepage"
    assert reopened_task["completed_at"] is None
    assert reopened_task["updated_at"] >= moved_task["updated_at"]

    activity_after_update = maya.get(f"/api/workspaces/{workspace_id}/activity").get_json()["activity"]
    assert activity_after_update[0]["activity_type"] == "task_updated"
    assert "moved task" in activity_after_update[0]["description"]

    # Invalid PATCH values.
    bad_update = maya.patch(
        f"/api/workspaces/{workspace_id}/tasks/{task_id}",
        json={"status": "invalid"},
    )
    assert bad_update.status_code == 400
    bad_priority = maya.patch(
        f"/api/workspaces/{workspace_id}/tasks/{task_id}", json={"priority": "critical"}
    )
    assert bad_priority.status_code == 400
    bad_assign = maya.patch(
        f"/api/workspaces/{workspace_id}/tasks/{task_id}", json={"assigned_to": HANA}
    )
    assert bad_assign.status_code == 400
    empty_patch = maya.patch(f"/api/workspaces/{workspace_id}/tasks/{task_id}", json={})
    assert empty_patch.status_code == 400
    missing_task = maya.patch(
        f"/api/workspaces/{workspace_id}/tasks/wtask_missing", json={"title": "Ghost"}
    )
    assert missing_task.status_code == 404
    assert missing_task.get_json()["error"]["code"] == "task_not_found"

    # Non-members cannot list, create, update, or delete tasks even with a guessed workspace ID.
    assert hana.get(f"/api/workspaces/{workspace_id}/tasks").status_code == 403
    assert hana.post(f"/api/workspaces/{workspace_id}/tasks", json={"title": "Sneak"}).status_code == 403
    assert (
        hana.patch(
            f"/api/workspaces/{workspace_id}/tasks/{task_id}", json={"title": "Sneak"}
        ).status_code
        == 403
    )
    assert hana.delete(f"/api/workspaces/{workspace_id}/tasks/{task_id}").status_code == 403

    # Cross-workspace task access is rejected: Hana owns a separate workspace with Maya.
    conv_hana = _conversation_id(maya, HANA)
    hana_workspace = _create_workspace(maya, conv_hana, name="Maya Hana Workspace").get_json()["workspace"]
    cross_update = maya.patch(
        f"/api/workspaces/{hana_workspace['id']}/tasks/{task_id}", json={"title": "Hijacked"}
    )
    assert cross_update.status_code == 404
    assert cross_update.get_json()["error"]["code"] == "task_not_found"
    cross_delete = maya.delete(f"/api/workspaces/{hana_workspace['id']}/tasks/{task_id}")
    assert cross_delete.status_code == 404

    # Delete in the correct workspace works and records deletion activity.
    deleted = maya.delete(f"/api/workspaces/{workspace_id}/tasks/{task_id}")
    assert deleted.status_code == 200
    assert deleted.get_json() == {"deleted": True, "task_id": task_id}
    assert maya.get(f"/api/workspaces/{workspace_id}/tasks").get_json()["count"] == 0
    delete_activity = maya.get(f"/api/workspaces/{workspace_id}/activity").get_json()["activity"]
    assert delete_activity[0]["activity_type"] == "task_deleted"
    assert "deleted task" in delete_activity[0]["description"]


def test_task_created_as_done_and_assignment_changes_activity(seeded_app) -> None:
    clients = _new_clients(seeded_app)
    maya, omar = clients[MAYA], clients[OMAR]
    _client, workspace = _make_workspace(seeded_app)
    workspace_id = workspace["id"]

    created = maya.post(
        f"/api/workspaces/{workspace_id}/tasks",
        json={"title": "Ship it", "status": "Done", "assigned_to": OMAR},
    )
    assert created.status_code == 201
    task = created.get_json()["task"]
    assert task["status"] == "done"
    assert task["completed_at"] is not None
    assert task["assigned_to"] == OMAR

    assigned = maya.patch(
        f"/api/workspaces/{workspace_id}/tasks/{task['id']}", json={"assigned_to": OMAR}
    )
    assert assigned.status_code == 200
    # No-op patch does not add activity.
    count_before = len(maya.get(f"/api/workspaces/{workspace_id}/activity").get_json()["activity"])
    repeated = maya.patch(
        f"/api/workspaces/{workspace_id}/tasks/{task['id']}", json={"assigned_to": OMAR}
    )
    assert repeated.status_code == 200
    count_after = len(maya.get(f"/api/workspaces/{workspace_id}/activity").get_json()["activity"])
    assert count_after == count_before

    # Unassigning records assignment activity.
    unassigned = maya.patch(
        f"/api/workspaces/{workspace_id}/tasks/{task['id']}", json={"assigned_to": OMAR}
    )
    assert unassigned.status_code == 200
    omar_unassign = omar.patch(
        f"/api/workspaces/{workspace_id}/tasks/{task['id']}", json={"assigned_to": None}
    )
    assert omar_unassign.status_code == 200
    activity = maya.get(f"/api/workspaces/{workspace_id}/activity").get_json()["activity"]
    assert activity[0]["activity_type"] == "task_updated"
    assert "unassigned task" in activity[0]["description"]


def test_notes_crud_authorization_and_cross_workspace_isolation(seeded_app) -> None:
    clients = _new_clients(seeded_app)
    maya, omar, hana = clients[MAYA], clients[OMAR], clients[HANA]
    _client, workspace = _make_workspace(seeded_app)
    workspace_id = workspace["id"]

    # Validation.
    empty_note = maya.post(f"/api/workspaces/{workspace_id}/notes", json={"content": "   "})
    assert empty_note.status_code == 400
    assert empty_note.get_json()["error"]["details"]["field"] == "content"
    long_note = maya.post(
        f"/api/workspaces/{workspace_id}/notes", json={"content": "x" * 5001}
    )
    assert long_note.status_code == 400
    forged_note = maya.post(
        f"/api/workspaces/{workspace_id}/notes",
        json={"content": "Hello", "created_by": HANA, "workspace_id": "ws_other"},
    )
    assert forged_note.status_code == 400

    created = omar.post(
        f"/api/workspaces/{workspace_id}/notes",
        json={"content": "Kickoff notes:\n- Decide stack\n- Split tasks"},
    )
    assert created.status_code == 201
    note = created.get_json()["note"]
    note_id = note["id"]
    assert note["content"].startswith("Kickoff notes:")
    assert note["created_by"] == OMAR
    assert note["created_by_profile"]["display_name"] == "Omar Haddad"
    assert note["created_at"] == note["updated_at"]

    listed = maya.get(f"/api/workspaces/{workspace_id}/notes").get_json()
    assert listed["count"] == 1
    assert listed["notes"][0]["id"] == note_id

    # Another member edits the note; authorship stays with the original creator.
    edited = maya.patch(
        f"/api/workspaces/{workspace_id}/notes/{note_id}",
        json={"content": "Updated kickoff notes."},
    )
    assert edited.status_code == 200
    edited_note = edited.get_json()["note"]
    assert edited_note["content"] == "Updated kickoff notes."
    assert edited_note["created_by"] == OMAR
    assert edited_note["created_at"] == note["created_at"]
    assert edited_note["updated_at"] >= note["updated_at"]

    # Invalid edits.
    assert (
        maya.patch(
            f"/api/workspaces/{workspace_id}/notes/{note_id}", json={"content": "  "}
        ).status_code
        == 400
    )
    assert (
        maya.patch(f"/api/workspaces/{workspace_id}/notes/{note_id}", json={}).status_code
        == 400
    )
    assert (
        maya.patch(
            f"/api/workspaces/{workspace_id}/notes/{note_id}",
            json={"content": "Spoof", "created_by": HANA},
        ).status_code
        == 400
    )
    missing = maya.patch(
        f"/api/workspaces/{workspace_id}/notes/wnote_missing", json={"content": "Ghost"}
    )
    assert missing.status_code == 404
    assert missing.get_json()["error"]["code"] == "note_not_found"

    # Non-members are rejected.
    assert hana.get(f"/api/workspaces/{workspace_id}/notes").status_code == 403
    assert hana.post(f"/api/workspaces/{workspace_id}/notes", json={"content": "Sneak"}).status_code == 403
    assert (
        hana.patch(
            f"/api/workspaces/{workspace_id}/notes/{note_id}", json={"content": "Sneak"}
        ).status_code
        == 403
    )
    assert hana.delete(f"/api/workspaces/{workspace_id}/notes/{note_id}").status_code == 403

    # Cross-workspace note access is rejected.
    conv_hana = _conversation_id(maya, HANA)
    hana_ws = _create_workspace(maya, conv_hana, name="Maya Hana").get_json()["workspace"]
    cross_edit = maya.patch(
        f"/api/workspaces/{hana_ws['id']}/notes/{note_id}", json={"content": "Hijacked"}
    )
    assert cross_edit.status_code == 404
    assert cross_edit.get_json()["error"]["code"] == "note_not_found"
    assert maya.delete(f"/api/workspaces/{hana_ws['id']}/notes/{note_id}").status_code == 404

    # Activity records note creation, edit, and deletion.
    activities = maya.get(f"/api/workspaces/{workspace_id}/activity").get_json()["activity"]
    types = [item["activity_type"] for item in activities]
    assert "note_added" in types
    assert "note_updated" in types
    assert types[0] == "note_updated"

    deleted = omar.delete(f"/api/workspaces/{workspace_id}/notes/{note_id}")
    assert deleted.status_code == 200
    assert deleted.get_json() == {"deleted": True, "note_id": note_id}
    assert maya.get(f"/api/workspaces/{workspace_id}/notes").get_json()["count"] == 0
    final_types = [
        item["activity_type"]
        for item in maya.get(f"/api/workspaces/{workspace_id}/activity").get_json()["activity"]
    ]
    assert final_types[0] == "note_deleted"


def test_resources_validation_authorization_and_removal(seeded_app) -> None:
    clients = _new_clients(seeded_app)
    maya, omar, hana = clients[MAYA], clients[OMAR], clients[HANA]
    _client, workspace = _make_workspace(seeded_app)
    workspace_id = workspace["id"]

    # Invalid URLs are rejected.
    for bad_url in (
        "",
        "not-a-url",
        "javascript:alert(1)",
        "ftp://example.com/file",
        "https://",
        "https://exa mple.com",
        "https://example.com/path with space",
        "https://user:pass@example.com",
        "http://",
    ):
        response = maya.post(
            f"/api/workspaces/{workspace_id}/resources",
            json={"title": "Bad link", "url": bad_url, "description": "Nope"},
        )
        assert response.status_code == 400, (bad_url, response.get_json())
        assert response.get_json()["error"]["details"]["field"] == "url"

    # Invalid title/description and forged fields.
    assert (
        maya.post(
            f"/api/workspaces/{workspace_id}/resources",
            json={"title": "  ", "url": "https://example.com"},
        ).status_code
        == 400
    )
    assert (
        maya.post(
            f"/api/workspaces/{workspace_id}/resources",
            json={"title": "x" * 161, "url": "https://example.com"},
        ).status_code
        == 400
    )
    assert (
        maya.post(
            f"/api/workspaces/{workspace_id}/resources",
            json={"title": "Docs", "url": "https://example.com", "description": "x" * 1001},
        ).status_code
        == 400
    )
    assert (
        maya.post(
            f"/api/workspaces/{workspace_id}/resources",
            json={
                "title": "Docs",
                "url": "https://example.com",
                "added_by": HANA,
            },
        ).status_code
        == 400
    )

    created = omar.post(
        f"/api/workspaces/{workspace_id}/resources",
        json={
            "title": "GitHub repository",
            "url": "https://github.com/vibesort/vibesort",
            "description": "Main source code.",
        },
    )
    assert created.status_code == 201
    resource = created.get_json()["resource"]
    resource_id = resource["id"]
    assert resource["title"] == "GitHub repository"
    assert resource["url"] == "https://github.com/vibesort/vibesort"
    assert resource["description"] == "Main source code."
    assert resource["added_by"] == OMAR
    assert resource["added_by_profile"]["display_name"] == "Omar Haddad"

    listed = maya.get(f"/api/workspaces/{workspace_id}/resources").get_json()
    assert listed["count"] == 1
    assert listed["resources"][0]["id"] == resource_id

    # No upload endpoint is exposed.
    upload = maya.post("/api/workspaces/ws_any/uploads", json={})
    assert upload.status_code in (404, 405)

    # Non-members are rejected.
    assert hana.get(f"/api/workspaces/{workspace_id}/resources").status_code == 403
    assert (
        hana.post(
            f"/api/workspaces/{workspace_id}/resources",
            json={"title": "Sneak", "url": "https://example.com"},
        ).status_code
        == 403
    )
    assert hana.delete(f"/api/workspaces/{workspace_id}/resources/{resource_id}").status_code == 403

    # Cross-workspace removal is rejected.
    conv_hana = _conversation_id(maya, HANA)
    hana_ws = _create_workspace(maya, conv_hana, name="Maya Hana").get_json()["workspace"]
    cross = maya.delete(f"/api/workspaces/{hana_ws['id']}/resources/{resource_id}")
    assert cross.status_code == 404
    assert cross.get_json()["error"]["code"] == "resource_not_found"
    missing = maya.delete(f"/api/workspaces/{workspace_id}/resources/wres_missing")
    assert missing.status_code == 404

    # Activity records resource added, then removal.
    activity = maya.get(f"/api/workspaces/{workspace_id}/activity").get_json()["activity"]
    assert activity[0]["activity_type"] == "resource_added"
    assert "shared resource" in activity[0]["description"]

    removed = maya.delete(f"/api/workspaces/{workspace_id}/resources/{resource_id}")
    assert removed.status_code == 200
    assert removed.get_json() == {"deleted": True, "resource_id": resource_id}
    assert maya.get(f"/api/workspaces/{workspace_id}/resources").get_json()["count"] == 0
    activity_after = maya.get(f"/api/workspaces/{workspace_id}/activity").get_json()["activity"]
    assert activity_after[0]["activity_type"] == "resource_removed"
    assert "removed resource" in activity_after[0]["description"]


def test_activity_history_is_newest_first_paginated_and_authorized(seeded_app) -> None:
    clients = _new_clients(seeded_app)
    maya, omar, hana = clients[MAYA], clients[OMAR], clients[HANA]
    _client, workspace = _make_workspace(seeded_app)
    workspace_id = workspace["id"]

    # Generate several activities with distinguishable timestamps.
    for index in range(1, 6):
        response = maya.post(
            f"/api/workspaces/{workspace_id}/tasks",
            json={"title": f"Task {index}"},
        )
        assert response.status_code == 201

    full = maya.get(f"/api/workspaces/{workspace_id}/activity")
    assert full.status_code == 200
    payload = full.get_json()
    assert payload["count"] == 6
    assert payload["has_more"] is False
    assert payload["next_cursor"] is None
    descriptions = [item["description"] for item in payload["activity"]]
    assert "created task “Task 5”." in descriptions[0]
    assert any(item["activity_type"] == "workspace_created" for item in payload["activity"])
    assert all(item["actor"]["id"] == MAYA for item in payload["activity"])

    # Newest first chronological ordering.
    timestamps = [item["created_at"] for item in payload["activity"]]
    assert timestamps == sorted(timestamps, reverse=True)

    # Pagination.
    page1 = omar.get(f"/api/workspaces/{workspace_id}/activity?limit=2")
    assert page1.status_code == 200
    page1_data = page1.get_json()
    assert page1_data["count"] == 2
    assert page1_data["has_more"] is True
    cursor = page1_data["next_cursor"]
    assert cursor is not None

    page2 = omar.get(
        f"/api/workspaces/{workspace_id}/activity"
        f"?limit=2&before_created_at={cursor['before_created_at']}&before_id={cursor['before_id']}"
    )
    assert page2.status_code == 200
    page2_data = page2.get_json()
    assert page2_data["count"] == 2
    ids1 = {item["id"] for item in page1_data["activity"]}
    ids2 = {item["id"] for item in page2_data["activity"]}
    assert ids1.isdisjoint(ids2)

    # Invalid query parameters.
    assert maya.get(f"/api/workspaces/{workspace_id}/activity?limit=0").status_code == 400
    assert maya.get(f"/api/workspaces/{workspace_id}/activity?limit=101").status_code == 400
    assert maya.get(f"/api/workspaces/{workspace_id}/activity?limit=abc").status_code == 400
    assert (
        maya.get(
            f"/api/workspaces/{workspace_id}/activity?before_created_at=abc&before_id=x"
        ).status_code
        == 400
    )
    assert (
        maya.get(
            f"/api/workspaces/{workspace_id}/activity?before_created_at=123"
        ).status_code
        == 400
    )
    assert (
        maya.get(f"/api/workspaces/{workspace_id}/activity?before_id=abc").status_code
        == 400
    )

    # Unauthorized activity access.
    unauthorized = hana.get(f"/api/workspaces/{workspace_id}/activity")
    assert unauthorized.status_code == 403
    assert unauthorized.get_json()["error"]["code"] == "workspace_forbidden"


def test_workspace_persistence_and_database_uniqueness(seeded_app, database_path: Path) -> None:
    clients = _new_clients(seeded_app)
    maya = clients[MAYA]
    conv_id = _conversation_id(maya, OMAR)
    workspace = _create_workspace(maya, conv_id, name="Persistent Workspace").get_json()["workspace"]
    workspace_id = workspace["id"]
    assert maya.post(
        f"/api/workspaces/{workspace_id}/notes", json={"content": "Persisted note"}
    ).status_code == 201

    # A fresh client restored to the same SQLite database sees the workspace.
    fresh_client = seeded_app.test_client()
    _login(fresh_client, OMAR)
    fetched = fresh_client.get(f"/api/workspaces/{workspace_id}")
    assert fetched.status_code == 200
    assert fetched.get_json()["workspace"]["name"] == "Persistent Workspace"
    notes = fresh_client.get(f"/api/workspaces/{workspace_id}/notes").get_json()
    assert notes["count"] == 1

    # Database itself enforces one workspace per conversation.
    connection = sqlite3.connect(database_path)
    connection.execute("PRAGMA foreign_keys = ON")
    try:
        with pytest.raises(sqlite3.IntegrityError):
            connection.execute(
                "INSERT INTO workspaces "
                "(id, name, description, objective, status, created_by, conversation_id, created_at, updated_at) "
                "VALUES ('ws_duplicate', 'Duplicate', '', '', 'active', ?, ?, 1, 1)",
                (MAYA, conv_id),
            )
    finally:
        connection.close()


def test_existing_day1_to_day4_flows_remain_working(seeded_app) -> None:
    clients = _new_clients(seeded_app)
    maya = clients[MAYA]

    # Day 1/2: session, profiles, sparks.
    assert maya.get("/api/session").status_code == 200
    assert maya.get("/api/profiles").status_code == 200
    assert maya.get("/api/me/sparks").status_code == 200

    # Day 3: recommendations still respond.
    recs = maya.get("/api/me/recommendations/sparks?limit=3")
    assert recs.status_code == 200
    assert "items" in recs.get_json()

    # Day 4: conversations and messages still work alongside workspaces.
    conv_id = _conversation_id(maya, OMAR)
    sent = maya.post(f"/api/conversations/{conv_id}/messages", json={"body": "Hello Omar"})
    assert sent.status_code == 201
    messages = maya.get(f"/api/conversations/{conv_id}/messages").get_json()
    assert messages["count"] == 1
    assert messages["messages"][0]["body"] == "Hello Omar"
    conv_detail = maya.get(f"/api/conversations/{conv_id}").get_json()
    assert conv_detail["workspace"] is None

    created = _create_workspace(maya, conv_id)
    assert created.status_code == 201
    conv_after = maya.get(f"/api/conversations/{conv_id}").get_json()
    assert conv_after["workspace"]["id"] == created.get_json()["workspace"]["id"]
    # Sending messages still works after a workspace exists.
    assert maya.post(
        f"/api/conversations/{conv_id}/messages", json={"body": "Workspace ready!"}
    ).status_code == 201
