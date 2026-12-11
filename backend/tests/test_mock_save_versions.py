"""Saving twice must invalidate the old version even when the clock stops or moves back."""

from datetime import datetime, timedelta

import pytest
from test_mock_exam_builder import BASE, HEADERS, setup

from app.services import mock_exam_reviewers, mock_exams


@pytest.mark.parametrize("offset", [0, -60])
@pytest.mark.parametrize("target", ["exam", "pairs"])
def test_save_advances_version_and_rejects_stale_update(database_api, monkeypatch, target, offset):
    client, _ = setup(database_api)
    payload = {**BASE, "question_ids": [1], "reviewer_user_id": 4}
    created = client.post("/api/admin/mock-exams", json=payload, headers=HEADERS)
    assert created.status_code == 201, created.text
    path = f"/api/admin/mock-exams/{created.json()['mock_exam_id']}"
    if target == "pairs":
        path += "/reviewer-assignments"
        values = {"assignments": [{"examinee_user_id": 2, "reviewer_user_id": 4}]}
    else:
        values = {**payload, "title": "saved title"}
    assert created.status_code in (200, 201), created.text
    previous = created.json()["updated_at"]
    fixed = datetime.fromisoformat(previous) + timedelta(seconds=offset)

    class Clock:
        @staticmethod
        def now(tz):
            return fixed.astimezone(tz)

    monkeypatch.setattr(mock_exams, "datetime", Clock)
    monkeypatch.setattr(mock_exam_reviewers, "datetime", Clock)
    values["expected_updated_at"] = previous
    changed = client.put(path, json=values, headers=HEADERS)
    assert changed.status_code == 200, changed.text
    assert datetime.fromisoformat(changed.json()["updated_at"]) > datetime.fromisoformat(previous)
    stale = client.put(path, json=values, headers=HEADERS)
    assert stale.status_code == 409, stale.text
