"""問題の管理 API（詳細・一覧・編集）の分類と小問を、サンプルデータの DB で確かめる。

今の画面は分類・小問を送ってこないので、送られてこなければ今の値を残すことが大事。
"""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import select

from app.core.config import settings
from app.db.session import get_engine
from app.main import app
from app.models import Field, Question, Subfield
from scripts import seed_demo

ORIGIN = {"Origin": "http://testserver"}


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch, tmp_path: Path):
    if get_engine.cache_info().currsize:
        get_engine().dispose()
    get_engine.cache_clear()
    monkeypatch.setattr(
        settings, "database_url", SecretStr(f"sqlite:///{(tmp_path / 'a.db').as_posix()}")
    )
    assert seed_demo.main([]) == 0
    client = TestClient(app)
    response = client.post(
        "/api/auth/login",
        json={"email": "admin@example.com", "password": seed_demo.DEMO_PASSWORD},
        headers=ORIGIN,
    )
    assert response.status_code == 200
    yield client
    get_engine().dispose()
    get_engine.cache_clear()


def find(model, name: str) -> int:
    with get_engine().connect() as conn:
        key = model.subfield_id if model is Subfield else model.field_id
        return conn.scalar(select(key).where(model.name == name))


def question_id(grade: int, year: int, number: int) -> int:
    with get_engine().connect() as conn:
        return conn.scalar(
            select(Question.question_id).where(
                Question.grade == grade, Question.year == year, Question.number == number
            )
        )


def old_ui_payload(detail: dict) -> dict:
    """今の画面（frontend/src/api/questions.ts の saveQuestion）と同じ形の送信内容。"""
    return {
        "grade": detail["grade"],
        "year": detail["year"],
        "number": detail["number"],
        "field_id": detail["field_id"],
        "text": detail["text"],
        "blanks": [
            {
                "blank_id": b["blank_id"],
                "label": b["label"],
                "correct_answer": b["correct_answer"],
                "alt_answers": b["alt_answers"],
                "choices": b["choices"],
            }
            for b in detail["blanks"]
        ],
    }


@pytest.fixture
def morido(client: TestClient):
    """2級 2023 問題2（土工・盛土。小問2つ、空欄 イ／ロ・ハ）"""
    qid = question_id(2, 2023, 2)
    return qid, client.get(f"/api/admin/questions/{qid}").json()


def test_detail_has_classification_and_sub_questions(morido) -> None:
    _, detail = morido
    assert detail["field"] == "土工"
    assert detail["subfield"] == "盛土"
    assert detail["question_type"] == "fill_in"
    assert detail["classification_status"] == "checked"
    assert [s["number"] for s in detail["sub_questions"]] == [1, 2]
    assert {b["label"]: b["sub_question_number"] for b in detail["blanks"]} == {
        "イ": 1,
        "ロ": 2,
        "ハ": 2,
    }


def test_saving_from_old_ui_keeps_classification_and_sub_questions(
    client: TestClient, morido
) -> None:
    qid, detail = morido
    payload = old_ui_payload(detail)
    payload["blanks"][2]["correct_answer"] = "勾配（直した）"  # 選択肢のない空欄（ハ）
    response = client.put(f"/api/admin/questions/{qid}", json=payload, headers=ORIGIN)
    assert response.status_code == 200, response.text
    saved = response.json()
    assert saved["blanks"][2]["correct_answer"] == "勾配（直した）"
    for key in ("subfield", "classification_status", "sub_questions"):
        assert saved[key] == detail[key]
    assert [b["sub_question_number"] for b in saved["blanks"]] == [1, 2, 2]


def test_changing_only_field_clears_subfield_and_rechecks(client: TestClient, morido) -> None:
    qid, detail = morido
    payload = old_ui_payload(detail) | {"field_id": find(Field, "品質管理")}
    saved = client.put(f"/api/admin/questions/{qid}", json=payload, headers=ORIGIN).json()
    assert saved["field"] == "品質管理"
    assert saved["subfield"] is None
    assert saved["classification_status"] == "unchecked"


def test_subfield_of_another_field_is_rejected(client: TestClient, morido) -> None:
    qid, detail = morido
    payload = old_ui_payload(detail) | {"subfield_id": find(Subfield, "養生")}
    response = client.put(f"/api/admin/questions/{qid}", json=payload, headers=ORIGIN)
    assert response.status_code == 400


def test_set_classification_and_filter_listing(client: TestClient, morido) -> None:
    qid, detail = morido
    payload = old_ui_payload(detail) | {
        "subfield_id": find(Subfield, "切土"),
        "classification_status": "needs_review",
        "classification_note": "盛土か切土か迷った",
    }
    saved = client.put(f"/api/admin/questions/{qid}", json=payload, headers=ORIGIN).json()
    assert (saved["subfield"], saved["classification_status"]) == ("切土", "needs_review")
    assert saved["classification_note"] == "盛土か切土か迷った"
    listed = client.get(
        "/api/admin/questions", params={"classification_status": "needs_review"}
    ).json()
    assert qid in {q["question_id"] for q in listed["items"]}
    by_subfield = client.get(
        "/api/admin/questions", params={"subfield_id": find(Subfield, "切土")}
    ).json()
    assert [q["question_id"] for q in by_subfield["items"]] == [qid]


def test_rewrite_sub_questions_and_move_blank(client: TestClient, morido) -> None:
    qid, detail = morido
    payload = old_ui_payload(detail) | {
        "sub_questions": [
            {"number": 1, "text": "（ダミー）⑴ {{イ}} と {{ロ}}"},
            {"number": 2, "text": "（ダミー）⑵ {{ハ}}"},
        ]
    }
    numbers = {"イ": 1, "ロ": 1, "ハ": 2}
    for blank in payload["blanks"]:
        blank["sub_question_number"] = numbers[blank["label"]]
    saved = client.put(f"/api/admin/questions/{qid}", json=payload, headers=ORIGIN).json()
    assert {b["label"]: b["sub_question_number"] for b in saved["blanks"]} == numbers
    assert saved["sub_questions"][0]["text"] == "（ダミー）⑴ {{イ}} と {{ロ}}"


def test_sub_question_with_blanks_cannot_be_removed(client: TestClient, morido) -> None:
    qid, detail = morido
    payload = old_ui_payload(detail) | {
        "sub_questions": [{"number": 1, "text": "（ダミー）{{イ}}{{ロ}}{{ハ}}"}]
    }
    # 空欄の移し先を指定しないまま小問2を消そうとすると、空欄まで消えるので断る
    response = client.put(f"/api/admin/questions/{qid}", json=payload, headers=ORIGIN)
    assert response.status_code == 400


def test_sub_question_can_be_removed_after_blank_destinations_are_explicit(
    client: TestClient, morido
) -> None:
    qid, detail = morido
    payload = old_ui_payload(detail) | {
        "sub_questions": [{"number": 1, "text": "（ダミー）{{イ}}{{ロ}}{{ハ}}"}]
    }
    for blank in payload["blanks"]:
        if blank["label"] in {"ロ", "ハ"}:
            blank["sub_question_number"] = None
    response = client.put(f"/api/admin/questions/{qid}", json=payload, headers=ORIGIN)
    assert response.status_code == 200, response.text
    saved = response.json()
    assert [sub["number"] for sub in saved["sub_questions"]] == [1]
    assert {blank["label"]: blank["sub_question_number"] for blank in saved["blanks"]} == {
        "イ": 1,
        "ロ": None,
        "ハ": None,
    }


def test_label_mismatch_is_still_rejected(client: TestClient) -> None:
    qid = question_id(2, 2022, 2)  # 小問1つ（イ）
    detail = client.get(f"/api/admin/questions/{qid}").json()
    payload = old_ui_payload(detail) | {"text": "（ダミー）{{ロ}}"}
    response = client.put(f"/api/admin/questions/{qid}", json=payload, headers=ORIGIN)
    assert response.status_code == 422
