"""Tests for Day 4 Direct Messaging & Conversations: creation, security, sending, reading, pagination, and persistence."""

from __future__ import annotations

import pytest


def _login(client, profile_id: str) -> None:
    response = client.post("/api/session", json={"profile_id": profile_id})
    assert response.status_code == 200


def test_unauthenticated_cannot_access_conversations(seeded_app) -> None:
    client = seeded_app.test_client()
    for path in (
        "/api/conversations",
        "/api/conversations/unread",
        "/api/conversations/conv_test/messages",
    ):
        res = client.get(path)
        assert res.status_code == 401
        assert res.get_json()["error"]["code"] == "authentication_required"

    res = client.post("/api/conversations", json={"recipient_id": "profile_omar_haddad"})
    assert res.status_code == 401


def test_start_and_reuse_conversation(seeded_app) -> None:
    client = seeded_app.test_client()
    _login(client, "profile_maya_chen")

    # 1. Start conversation with Omar
    res = client.post("/api/conversations", json={"recipient_id": "profile_omar_haddad"})
    assert res.status_code == 200
    data = res.get_json()
    conv_id = data["id"]
    assert data["other_participant"]["id"] == "profile_omar_haddad"
    assert data["unread_count"] == 0

    # 2. Re-request conversation with Omar (same pair) -> returns existing conversation
    res2 = client.post("/api/conversations", json={"recipient_id": "profile_omar_haddad"})
    assert res2.status_code == 200
    assert res2.get_json()["id"] == conv_id

    # 3. Omar starting conversation with Maya -> returns same conversation ID
    client_omar = seeded_app.test_client()
    _login(client_omar, "profile_omar_haddad")
    res_omar = client_omar.post("/api/conversations", json={"recipient_id": "profile_maya_chen"})
    assert res_omar.status_code == 200
    assert res_omar.get_json()["id"] == conv_id


def test_cannot_message_self_or_invalid_recipient(seeded_app) -> None:
    client = seeded_app.test_client()
    _login(client, "profile_maya_chen")

    # Self messaging rejected
    res_self = client.post("/api/conversations", json={"recipient_id": "profile_maya_chen"})
    assert res_self.status_code == 400
    assert res_self.get_json()["error"]["code"] == "invalid_recipient"

    # Nonexistent recipient rejected
    res_unknown = client.post("/api/conversations", json={"recipient_id": "profile_nonexistent"})
    assert res_unknown.status_code == 404
    assert res_unknown.get_json()["error"]["code"] == "recipient_not_found"


def test_messaging_flow_send_read_authorization(seeded_app) -> None:
    client_maya = seeded_app.test_client()
    _login(client_maya, "profile_maya_chen")

    client_omar = seeded_app.test_client()
    _login(client_omar, "profile_omar_haddad")

    client_elena = seeded_app.test_client()
    _login(client_elena, "profile_hana_kim")

    # Maya starts conversation with Omar
    conv = client_maya.post("/api/conversations", json={"recipient_id": "profile_omar_haddad"}).get_json()
    conv_id = conv["id"]

    # Maya sends message
    msg_res = client_maya.post(
        f"/api/conversations/{conv_id}/messages", json={"body": "Hi Omar, saw your Spark!"}
    )
    assert msg_res.status_code == 201
    msg_data = msg_res.get_json()
    assert msg_data["sender_id"] == "profile_maya_chen"
    assert msg_data["body"] == "Hi Omar, saw your Spark!"
    assert msg_data["read_at"] is None

    # Sender ID cannot be spoofed via request body
    msg_spoof = client_maya.post(
        f"/api/conversations/{conv_id}/messages",
        json={"body": "I am fake", "sender_id": "profile_omar_haddad"},
    )
    assert msg_spoof.status_code == 201
    assert msg_spoof.get_json()["sender_id"] == "profile_maya_chen"

    # Hana (non-participant) cannot view or send messages in Maya-Omar conversation
    res_elena_view = client_elena.get(f"/api/conversations/{conv_id}/messages")
    assert res_elena_view.status_code == 403
    assert res_elena_view.get_json()["error"]["code"] == "conversation_forbidden"

    res_elena_send = client_elena.post(
        f"/api/conversations/{conv_id}/messages", json={"body": "Sneaky message"}
    )
    assert res_elena_send.status_code == 403

    # Check Omar's inbox: 2 unread messages from Maya (one normal, one spoofed test)
    convs_omar = client_omar.get("/api/conversations").get_json()
    assert convs_omar["unread_count"] == 2
    target_conv = next(c for c in convs_omar["conversations"] if c["id"] == conv_id)
    assert target_conv["unread_count"] == 2
    assert target_conv["latest_message"]["body"] == "I am fake"

    # Maya's unread count is 0 (her own sent message does not count as unread for her)
    convs_maya = client_maya.get("/api/conversations").get_json()
    assert convs_maya["unread_count"] == 0

    # Omar reads conversation
    read_res = client_omar.post(f"/api/conversations/{conv_id}/read")
    assert read_res.status_code == 200
    assert read_res.get_json()["read_count"] == 2

    # Now Omar's unread count is 0
    unread_omar = client_omar.get("/api/conversations/unread").get_json()
    assert unread_omar["unread_count"] == 0


def test_empty_and_oversized_messages(seeded_app) -> None:
    client = seeded_app.test_client()
    _login(client, "profile_maya_chen")

    conv = client.post("/api/conversations", json={"recipient_id": "profile_omar_haddad"}).get_json()
    conv_id = conv["id"]

    # Empty message
    res_empty = client.post(f"/api/conversations/{conv_id}/messages", json={"body": "   "})
    assert res_empty.status_code == 400
    assert res_empty.get_json()["error"]["code"] == "empty_message"

    # Oversized message (>5000 chars)
    res_big = client.post(f"/api/conversations/{conv_id}/messages", json={"body": "a" * 5001})
    assert res_big.status_code == 400
    assert res_big.get_json()["error"]["code"] == "message_too_long"


def test_conversations_ordering_and_pagination(seeded_app) -> None:
    client = seeded_app.test_client()
    _login(client, "profile_maya_chen")

    # Start conversation with Omar and Hana
    conv_omar = client.post("/api/conversations", json={"recipient_id": "profile_omar_haddad"}).get_json()
    conv_elena = client.post("/api/conversations", json={"recipient_id": "profile_hana_kim"}).get_json()

    # Send message to Omar
    client.post(f"/api/conversations/{conv_omar['id']}/messages", json={"body": "Msg 1 to Omar"})

    # Send message to Hana (more recent)
    client.post(f"/api/conversations/{conv_elena['id']}/messages", json={"body": "Msg 1 to Hana"})

    # Conversations should be ordered by recent activity (Hana first, Omar second)
    convs = client.get("/api/conversations").get_json()["conversations"]
    assert len(convs) >= 2
    assert convs[0]["id"] == conv_elena["id"]
    assert convs[1]["id"] == conv_omar["id"]

    # Send multiple messages to Omar for pagination testing
    for i in range(2, 6):
        client.post(f"/api/conversations/{conv_omar['id']}/messages", json={"body": f"Msg {i} to Omar"})

    # Fetch messages with limit=3
    msgs_page1 = client.get(f"/api/conversations/{conv_omar['id']}/messages?limit=3").get_json()
    assert len(msgs_page1["messages"]) == 3
    assert msgs_page1["has_more"] is True
    assert msgs_page1["next_cursor"] is not None

    # Fetch older messages using cursor
    cursor = msgs_page1["next_cursor"]
    msgs_page2 = client.get(
        f"/api/conversations/{conv_omar['id']}/messages?limit=3&before_created_at={cursor['before_created_at']}&before_id={cursor['before_id']}"
    ).get_json()
    assert len(msgs_page2["messages"]) == 2
    assert msgs_page2["has_more"] is False


def test_invalid_cursor(seeded_app) -> None:
    client = seeded_app.test_client()
    _login(client, "profile_maya_chen")
    conv = client.post("/api/conversations", json={"recipient_id": "profile_omar_haddad"}).get_json()

    res = client.get(f"/api/conversations/{conv['id']}/messages?before_created_at=abc")
    assert res.status_code == 400
    assert res.get_json()["error"]["code"] == "invalid_cursor"
