"""Old grading screens must conflict even if the clock stops or moves backward."""

from datetime import UTC, datetime, timedelta

import pytest
from test_mock_question_feedback import HEADERS, feedback_payload, submitted_exam
from test_peer_feedback_batch import payload, setup

from app.routers import peer_reviews as routes
from app.services import mock_question_feedback, peer_reviews


def freeze_clock(monkeypatch, offset):
    fixed = datetime.now(UTC)

    class Clock:
        @staticmethod
        def now(tz):
            return fixed.astimezone(tz) + timedelta(seconds=offset)

    monkeypatch.setattr(routes, "datetime", Clock)
    monkeypatch.setattr(peer_reviews, "datetime", Clock)
    monkeypatch.setattr(mock_question_feedback, "datetime", Clock)
    return fixed


@pytest.mark.parametrize("offset", [0, -60])
def test_peer_batch_advances_shared_version_and_rejects_stale_save(
    database_api, monkeypatch, offset
):
    client, _ = setup(database_api)
    fixed = freeze_clock(monkeypatch, 0)
    body = payload()
    first = client.post("/api/peer-reviews/batch", json=body, headers=HEADERS)
    assert first.status_code == 200, first.text
    old = first.json()["items"][0]["reviewed_at"]
    for entry in body["reviews"]:
        entry["expected_reviewed_at"] = old
        entry["comment"] = "updated comment"

    # Freeze at exactly the first version, or before it.
    class Clock:
        @staticmethod
        def now(tz):
            return fixed.astimezone(tz) + timedelta(seconds=offset)

    monkeypatch.setattr(routes, "datetime", Clock)
    monkeypatch.setattr(peer_reviews, "datetime", Clock)
    changed = client.post("/api/peer-reviews/batch", json=body, headers=HEADERS)
    assert changed.status_code == 200, changed.text
    versions = {row["reviewed_at"] for row in changed.json()["items"]}
    assert len(versions) == 1, "one batch must remain one delivery"
    body["reviews"][0]["comment"] = "stale overwrite"
    assert client.post("/api/peer-reviews/batch", json=body, headers=HEADERS).status_code == 409
    assert datetime.fromisoformat(versions.pop()) > datetime.fromisoformat(old)


@pytest.mark.parametrize("offset", [0, -60])
def test_question_feedback_advances_shared_version_and_rejects_stale_save(
    database_api, monkeypatch, offset
):
    client, _, exam, path = submitted_exam(database_api)
    fixed = freeze_clock(monkeypatch, 0)
    body = feedback_payload(client.get(path).json(), exam["mock_exam_id"])
    first = client.post(path + "/feedback", json=body, headers=HEADERS)
    assert first.status_code == 200, first.text
    previous = client.get(path).json()
    old = previous["sections"][0]["units"][0]["feedback"]["reviewed_at"]
    body = feedback_payload(previous, exam["mock_exam_id"])
    for entry in body["items"]:
        entry["comment"] = "updated comment"

    class Clock:
        @staticmethod
        def now(tz):
            return fixed.astimezone(tz) + timedelta(seconds=offset)

    monkeypatch.setattr(peer_reviews, "datetime", Clock)
    monkeypatch.setattr(mock_question_feedback, "datetime", Clock)
    changed = client.post(path + "/feedback", json=body, headers=HEADERS)
    assert changed.status_code == 200, changed.text
    units = client.get(path).json()["sections"][0]["units"]
    versions = {unit["feedback"]["reviewed_at"] for unit in units}
    assert len(versions) == 1
    body["items"][0]["comment"] = "stale overwrite"
    stale = client.post(path + "/feedback", json=body, headers=HEADERS)
    assert stale.status_code == 409, stale.text
    assert datetime.fromisoformat(versions.pop()) > datetime.fromisoformat(old)


def test_peer_batch_keeps_one_delivery_when_previous_versions_differ(database_api, monkeypatch):
    client, _ = setup(database_api)
    freeze_clock(monkeypatch, 0)
    body = payload()
    first = client.post("/api/peer-reviews/batch", json=body, headers=HEADERS)
    assert first.status_code == 200, first.text
    for entry, result in zip(body["reviews"], first.json()["items"], strict=True):
        entry["expected_reviewed_at"] = result["reviewed_at"]
    single = {**body["reviews"][0], "comment": "single update"}
    changed = client.post("/api/peer-reviews", json=single, headers=HEADERS)
    assert changed.status_code == 200, changed.text
    body["reviews"][0]["expected_reviewed_at"] = changed.json()["reviewed_at"]
    for entry in body["reviews"]:
        entry["comment"] = "batch update"
    batch = client.post("/api/peer-reviews/batch", json=body, headers=HEADERS)
    assert batch.status_code == 200, batch.text
    versions = {item["reviewed_at"] for item in batch.json()["items"]}
    assert len(versions) == 1
    assert datetime.fromisoformat(versions.pop()) > datetime.fromisoformat(
        changed.json()["reviewed_at"]
    )


def test_partial_question_update_advances_unchanged_delivery_members(database_api, monkeypatch):
    client, _, exam, path = submitted_exam(database_api)
    freeze_clock(monkeypatch, 0)
    body = feedback_payload(client.get(path).json(), exam["mock_exam_id"])
    assert client.post(path + "/feedback", json=body, headers=HEADERS).status_code == 200
    previous = client.get(path).json()
    old = previous["sections"][0]["units"][0]["feedback"]["reviewed_at"]
    body = feedback_payload(previous, exam["mock_exam_id"])
    body["items"][0]["comment"] = "only one changed"
    changed = client.post(path + "/feedback", json=body, headers=HEADERS)
    assert changed.status_code == 200, changed.text
    assert changed.json() == {"sent_count": 3, "updated_count": 1}
    versions = {
        unit["feedback"]["reviewed_at"] for unit in client.get(path).json()["sections"][0]["units"]
    }
    assert len(versions) == 1
    assert datetime.fromisoformat(versions.pop()) > datetime.fromisoformat(old)


def test_single_peer_update_advances_linked_question_feedback(database_api, monkeypatch):
    client, _, exam, path = submitted_exam(database_api)
    freeze_clock(monkeypatch, 0)
    body = feedback_payload(client.get(path).json(), exam["mock_exam_id"])
    assert client.post(path + "/feedback", json=body, headers=HEADERS).status_code == 200
    previous = client.get(path).json()["sections"][0]["units"][1]
    grade = previous["grading_items"][0]
    changed = client.post(
        "/api/peer-reviews",
        json={
            "answer_log_id": grade["answer_log_id"],
            "mock_exam_id": exam["mock_exam_id"],
            "is_correct": False,
            "comment": "single review update",
            "check_version": True,
            "expected_reviewed_at": grade["reviewed_at"],
        },
        headers=HEADERS,
    )
    assert changed.status_code == 200, changed.text
    current = client.get(path).json()["sections"][0]["units"][1]
    assert datetime.fromisoformat(current["feedback"]["reviewed_at"]) > datetime.fromisoformat(
        previous["feedback"]["reviewed_at"]
    )
