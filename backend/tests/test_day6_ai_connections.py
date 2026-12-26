"""Tests for Day 6: Connections Hub, Similar People AI discovery, and Workspace AI collaboration."""

from __future__ import annotations

import json
from pathlib import Path
import pytest

from app.config import Settings
from app.db import Database
from app.services import seed_demo_data

MAYA = "profile_maya_chen"
OMAR = "profile_omar_haddad"
HANA = "profile_hana_kim"
DIEGO = "profile_diego_santos"


def _login(client, profile_id: str) -> None:
    response = client.post("/api/session", json={"profile_id": profile_id})
    assert response.status_code == 200


def test_unauthenticated_day6_endpoints_rejected(seeded_app) -> None:
    client = seeded_app.test_client()
    endpoints = [
        ("get", "/api/connections"),
        ("get", "/api/connections/summary"),
        ("get", "/api/connections/similar"),
        ("post", "/api/workspaces/ws_test/ai/overview"),
        ("post", "/api/workspaces/ws_test/ai/task-plan"),
        ("post", "/api/workspaces/ws_test/ai/assignments"),
        ("post", "/api/workspaces/ws_test/ai/progress"),
        ("post", "/api/workspaces/ws_test/ai/assistant"),
    ]
    for method, path in endpoints:
        res = getattr(client, method)(path, json={} if method == "post" else None)
        assert res.status_code == 401, (method, path)
        assert res.get_json()["error"]["code"] == "authentication_required"


def test_connections_list_filters_summary_and_cursor(seeded_app) -> None:
    client_maya = seeded_app.test_client()
    _login(client_maya, MAYA)

    # Initially Maya has 0 connections
    res = client_maya.get("/api/connections")
    assert res.status_code == 200
    payload = res.get_json()
    assert payload["count"] == 0
    assert payload["total"] == 0

    summary = client_maya.get("/api/connections/summary").get_json()
    assert summary["total_connections"] == 0
    assert summary["active_conversations"] == 0
    assert summary["collaborators"] == 0
    assert summary["unread_messages"] == 0

    # Start conversation with Omar & send message
    conv_omar = client_maya.post("/api/conversations", json={"recipient_id": OMAR}).get_json()
    client_maya.post(f"/api/conversations/{conv_omar['id']}/messages", json={"body": "Hello Omar!"})

    # Start conversation with Hana (no message sent)
    conv_hana = client_maya.post("/api/conversations", json={"recipient_id": HANA}).get_json()

    # Maya creates workspace in Omar's conversation
    ws = client_maya.post(
        "/api/workspaces",
        json={
            "conversation_id": conv_omar["id"],
            "name": "Maya & Omar Workspace",
            "description": "Collaborative project",
            "objective": "Build together",
        },
    ).get_json()["workspace"]

    # Now test connections list
    res_all = client_maya.get("/api/connections").get_json()
    assert res_all["total"] == 2
    assert len(res_all["items"]) == 2

    # Active filter: only Omar (has message within 30 days)
    res_active = client_maya.get("/api/connections?filter=active").get_json()
    assert res_active["total"] == 1
    assert res_active["items"][0]["profile_id"] == OMAR
    assert res_active["items"][0]["is_active"] is True

    # Collaborators filter: only Omar (has workspace)
    res_collab = client_maya.get("/api/connections?filter=collaborators").get_json()
    assert res_collab["total"] == 1
    assert res_collab["items"][0]["profile_id"] == OMAR
    assert res_collab["items"][0]["is_collaborator"] is True
    assert res_collab["items"][0]["workspace"]["id"] == ws["id"]

    # Summary
    summary_after = client_maya.get("/api/connections/summary").get_json()
    assert summary_after["total_connections"] == 2
    assert summary_after["active_conversations"] == 1
    assert summary_after["collaborators"] == 1

    # Search filter
    res_search = client_maya.get("/api/connections?q=Omar").get_json()
    assert res_search["total"] == 1
    assert res_search["items"][0]["profile_id"] == OMAR

    # Limit and Cursor Pagination
    res_page1 = client_maya.get("/api/connections?limit=1").get_json()
    assert len(res_page1["items"]) == 1
    assert res_page1["has_more"] is True
    assert res_page1["next_cursor"] is not None

    res_page2 = client_maya.get(f"/api/connections?limit=1&cursor={res_page1['next_cursor']}").get_json()
    assert len(res_page2["items"]) == 1
    assert res_page2["items"][0]["id"] != res_page1["items"][0]["id"]


def test_similar_people_discovery_and_filters(seeded_app) -> None:
    client_maya = seeded_app.test_client()
    _login(client_maya, MAYA)

    # Maya has 0 existing conversations initially, discovers candidates
    res = client_maya.get("/api/connections/similar?limit=5")
    assert res.status_code == 200
    payload = res.get_json()
    assert payload["matching_mode"] == "user_to_people"
    assert payload["ranking_mode"] in {"hybrid", "structured"}
    assert len(payload["items"]) <= 5
    assert payload["count"] == len(payload["items"])

    for item in payload["items"]:
        assert item["target_ref"]["kind"] == "profile"
        assert item["profile"]["id"] == item["id"]
        assert "display_name" in item["profile"]
        assert "offered_skills" in item["profile"]
        assert "initials" in item["profile"]
        assert 0 <= item["compatibility_score"] <= 100
        assert "components" in item
        assert "S" in item["components"]
        assert "K" in item["components"]
        assert "I" in item["components"]

    # Community filter
    res_comm = client_maya.get("/api/connections/similar?community=coders").get_json()
    for item in res_comm["items"]:
        assert "coders" in item["profile"]["communities"]

    # Min score filter
    res_score = client_maya.get("/api/connections/similar?min_score=50.0").get_json()
    for item in res_score["items"]:
        assert item["compatibility_score"] >= 50.0

    # Start conversation with top match, verify exclude existing conversation
    top_id = payload["items"][0]["id"]
    client_maya.post("/api/conversations", json={"recipient_id": top_id})

    res_excl = client_maya.get("/api/connections/similar?limit=10").get_json()
    excl_ids = {item["id"] for item in res_excl["items"]}
    assert top_id not in excl_ids

    # Include existing flag brings top_id back
    res_incl = client_maya.get("/api/connections/similar?limit=10&include_existing=true").get_json()
    incl_ids = {item["id"] for item in res_incl["items"]}
    assert top_id in incl_ids


def test_workspace_ai_operations_deterministic_fallback(seeded_app) -> None:
    client_maya = seeded_app.test_client()
    _login(client_maya, MAYA)

    conv = client_maya.post("/api/conversations", json={"recipient_id": OMAR}).get_json()
    ws = client_maya.post(
        "/api/workspaces",
        json={
            "conversation_id": conv["id"],
            "name": "AI Ops Test Workspace",
            "description": "Building AI features for collaboration.",
            "objective": "Complete workspace intelligence.",
        },
    ).get_json()["workspace"]
    ws_id = ws["id"]

    # 1. Overview
    res_ov = client_maya.post(f"/api/workspaces/{ws_id}/ai/overview", json={})
    assert res_ov.status_code == 200
    ov = res_ov.get_json()
    assert ov["operation"] == "overview"
    assert ov["workspace_id"] == ws_id
    assert "project_summary" in ov
    assert "objective_summary" in ov
    assert isinstance(ov["suggested_milestones"], list)
    assert isinstance(ov["risks"], list)

    # 2. Task Plan
    res_tp = client_maya.post(f"/api/workspaces/{ws_id}/ai/task-plan", json={})
    assert res_tp.status_code == 200
    tp = res_tp.get_json()
    assert tp["operation"] == "task_plan"
    assert len(tp["tasks"]) >= 4
    for task in tp["tasks"]:
        assert "title" in task
        assert "description" in task
        assert task["priority"] in {"low", "medium", "high"}

    # 3. Progress
    res_prog = client_maya.post(f"/api/workspaces/{ws_id}/ai/progress", json={})
    assert res_prog.status_code == 200
    prog = res_prog.get_json()
    assert prog["operation"] == "progress"
    assert "facts" in prog
    assert prog["facts"]["total_tasks"] == 0
    assert isinstance(prog["observations"], list)
    assert isinstance(prog["next_steps"], list)

    # Add a task to test assignments
    task_created = client_maya.post(
        f"/api/workspaces/{ws_id}/tasks",
        json={
            "title": "Build React Frontend",
            "description": "Implement UI components in TypeScript and Tailwind.",
            "priority": "high",
        },
    ).get_json()["task"]

    # 4. Assignment
    res_as = client_maya.post(
        f"/api/workspaces/{ws_id}/ai/assignments",
        json={"task_id": task_created["id"]},
    )
    assert res_as.status_code == 200
    asn = res_as.get_json()
    assert asn["operation"] == "assignment"
    assert asn["task"]["id"] == task_created["id"]
    assert "recommendations" in asn

    # 5. Assistant
    res_ast = client_maya.post(
        f"/api/workspaces/{ws_id}/ai/assistant",
        json={"question": "What is the workspace objective?", "history": []},
    )
    assert res_ast.status_code == 200
    ast = res_ast.get_json()
    assert ast["operation"] == "assistant"
    assert ast["question"] == "What is the workspace objective?"
    assert "Complete workspace intelligence." in ast["answer"]


def test_workspace_ai_non_member_forbidden(seeded_app) -> None:
    client_maya = seeded_app.test_client()
    _login(client_maya, MAYA)
    conv = client_maya.post("/api/conversations", json={"recipient_id": OMAR}).get_json()
    ws = client_maya.post(
        "/api/workspaces",
        json={"conversation_id": conv["id"], "name": "Private WS", "description": "D", "objective": "O"},
    ).get_json()["workspace"]

    client_hana = seeded_app.test_client()
    _login(client_hana, HANA)

    res = client_hana.post(f"/api/workspaces/{ws['id']}/ai/overview", json={})
    assert res.status_code == 403
    assert res.get_json()["error"]["code"] == "workspace_forbidden"


def test_workspace_ai_completed_workspace_blocks_task_plan(seeded_app) -> None:
    client_maya = seeded_app.test_client()
    _login(client_maya, MAYA)
    conv = client_maya.post("/api/conversations", json={"recipient_id": OMAR}).get_json()
    ws = client_maya.post(
        "/api/workspaces",
        json={"conversation_id": conv["id"], "name": "Finished WS", "description": "D", "objective": "O"},
    ).get_json()["workspace"]

    # Mark completed
    client_maya.patch(f"/api/workspaces/{ws['id']}", json={"status": "completed"})

    res = client_maya.post(f"/api/workspaces/{ws['id']}/ai/task-plan", json={})
    assert res.status_code == 409
    assert res.get_json()["error"]["code"] == "workspace_completed"


def test_workspace_ai_mocked_gemma_call_and_cache(monkeypatch, seeded_app, tmp_path) -> None:
    client_maya = seeded_app.test_client()
    _login(client_maya, MAYA)
    conv = client_maya.post("/api/conversations", json={"recipient_id": OMAR}).get_json()
    ws = client_maya.post(
        "/api/workspaces",
        json={"conversation_id": conv["id"], "name": "Mock AI WS", "description": "D", "objective": "O"},
    ).get_json()["workspace"]

    from dataclasses import replace
    from app.llm_provider import LLMResult, LLMUsage

    class MockProvider:
        def __init__(self):
            self.calls = 0

        def generate_json(self, **kwargs):
            self.calls += 1
            return LLMResult(
                text=json.dumps(
                    {
                        "project_summary": "AI generated summary.",
                        "objective_summary": "AI objective.",
                        "suggested_milestones": ["M1"],
                        "collaboration_considerations": ["C1"],
                        "risks": ["R1"],
                        "missing_information": ["None"],
                    }
                ),
                usage=LLMUsage(input_tokens=100, output_tokens=50, total_tokens=150),
            )

    mock_provider = MockProvider()

    current_settings = seeded_app.extensions["vibesort_settings"]
    settings = replace(
        current_settings,
        llm_provider="gemini",
        llm_model="gemma-4-26b-a4b-it",
        gemini_api_key="test-key",
        llm_matching_enabled=True,
        llm_cache_enabled=True,
        llm_cache_path=tmp_path / "test_llm_cache.json",
        llm_timeout_seconds=5.0,
    )
    seeded_app.extensions["vibesort_settings"] = settings

    monkeypatch.setattr("app.workspace_ai._create_provider", lambda _s: mock_provider)

    res1 = client_maya.post(f"/api/workspaces/{ws['id']}/ai/overview", json={})
    assert res1.status_code == 200
    data1 = res1.get_json()
    assert data1["source"] == "gemma"
    assert data1["llm_status"] == "ok"
    assert data1["project_summary"] == "AI generated summary."
    assert mock_provider.calls == 1

    # Second call should be served from cache
    res2 = client_maya.post(f"/api/workspaces/{ws['id']}/ai/overview", json={})
    assert res2.status_code == 200
    data2 = res2.get_json()
    assert data2["source"] == "gemma"
    assert data2["llm_status"] == "cached"
    assert data2["project_summary"] == "AI generated summary."
    assert mock_provider.calls == 1  # No extra provider call!
