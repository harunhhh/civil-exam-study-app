from sqlalchemy.orm import Session
from test_first_exam_mock_connection import fixture
from test_mock_exam_flow import HEADERS

from app.models import FirstExamQuestion
from app.schemas.first_exam import FirstExamQuestionBase


def test_stale_edit_cannot_overwrite_another_save(database_api):
    client, engine, _, _ = fixture(database_api)
    url = "/api/admin/first-exam-questions/1"
    initial = client.get(url).json()
    original = {key: initial[key] for key in FirstExamQuestionBase.model_fields}
    first = {
        **original,
        "expected_updated_at": initial["updated_at"],
        "explanation": "先に保存した解説",
    }
    saved = client.put(url, json=first, headers=HEADERS)
    assert saved.status_code == 200, saved.text
    stale = {**original, "expected_updated_at": initial["updated_at"], "text": "古い画面の編集"}
    rejected = client.put(url, json=stale, headers=HEADERS)
    assert rejected.status_code == 409, rejected.text
    with Session(engine) as db:
        row = db.get(FirstExamQuestion, 1)
        assert row.explanation == "先に保存した解説" and row.text == original["text"]
    current = saved.json()
    payload = {key: current[key] for key in FirstExamQuestionBase.model_fields}
    updated = client.put(
        url,
        json={
            **payload,
            "expected_updated_at": current["updated_at"],
            "text": "開き直した画面の編集",
        },
        headers=HEADERS,
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["explanation"] == first["explanation"]
    assert client.put(url, json=original, headers=HEADERS).status_code == 409
    assert (
        client.put("/api/admin/first-exam-questions/999", json=first, headers=HEADERS).status_code
        == 404
    )
