"""出題 API の分類（小分類・形式）と小問の項目を、サンプルデータの DB で確かめる。"""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import select

from app.core.config import settings
from app.db.session import get_engine
from app.main import app
from app.models import Subfield
from scripts import seed_demo

ORIGIN = "http://testserver"


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch, tmp_path: Path):
    if get_engine.cache_info().currsize:
        get_engine().dispose()
    get_engine.cache_clear()
    monkeypatch.setattr(
        settings, "database_url", SecretStr(f"sqlite:///{(tmp_path / 'q.db').as_posix()}")
    )
    assert seed_demo.main([]) == 0
    client = TestClient(app)
    response = client.post(
        "/api/auth/login",
        json={"email": "learner1@example.com", "password": seed_demo.DEMO_PASSWORD},
        headers={"Origin": ORIGIN},
    )
    assert response.status_code == 200
    yield client
    get_engine().dispose()
    get_engine.cache_clear()


def quiz(client: TestClient, **conditions):
    response = client.post(
        "/api/quiz-sessions",
        json={"grade": 2, "count": 50, **conditions},
        headers={"Origin": ORIGIN},
    )
    assert response.status_code == 200
    return response.json()["questions"]


def subfield_id(name: str) -> int:
    with get_engine().connect() as conn:
        return conn.scalar(select(Subfield.subfield_id).where(Subfield.name == name))


def test_old_request_still_works_and_has_new_items(client: TestClient) -> None:
    # 今の画面と同じく、新しい条件を送らなくても出題できる
    questions = quiz(client)
    assert len(questions) == 6  # 2級の削除されていない問題
    q = next(q for q in questions if q["subfield"] == "盛土")
    assert q["question_type"] == "fill_in"
    assert [s["number"] for s in q["sub_questions"]] == [1, 2]
    # 空欄はどの小問に属するかを持つ（⑴ にイ、⑵ にロ・ハ）
    assert {b["label"]: b["sub_question_number"] for b in q["blanks"]} == {
        "イ": 1,
        "ロ": 2,
        "ハ": 2,
    }
    # 正答・別解は出題時に返さない
    assert "correct_answer" not in str(q)


def test_filter_by_subfield(client: TestClient) -> None:
    questions = quiz(client, subfield_ids=[subfield_id("盛土"), subfield_id("養生")])
    assert sorted(q["subfield"] for q in questions) == ["盛土", "養生"]


def test_same_field_and_year_only(client: TestClient) -> None:
    # 年度ごとの同じ分野の問題だけを出す
    questions = quiz(client, years=[2023], fields=["土工"])
    assert [(q["year"], q["field"]) for q in questions] == [(2023, "土工")]


def test_filter_by_question_type(client: TestClient) -> None:
    assert quiz(client, question_types=["short_answer"]) == []
    assert len(quiz(client, question_types=["fill_in"])) == 6


def test_unknown_question_type_is_rejected(client: TestClient) -> None:
    response = client.post(
        "/api/quiz-sessions",
        json={"grade": 2, "question_types": ["unsupported"]},
        headers={"Origin": ORIGIN},
    )
    assert response.status_code == 422


def test_filters_list_subfields_with_questions(client: TestClient) -> None:
    subfields = client.get("/api/filters", params={"grade": 2}).json()["subfields"]
    names = [s["name"] for s in subfields]
    # 2級で問題がある小分類だけ。大分類の表示順（施工計画→土工→コンクリート工…）に並ぶ
    assert names == [
        "施工計画の立案", "盛土", "養生", "ヒストグラム",
        "墜落等による危険の防止", "騒音・振動防止対策",
    ]  # fmt: skip
    assert subfields[1] == {
        "subfield_id": subfield_id("盛土"),
        "field": "土工",
        "theme": "盛土・切土",
        "name": "盛土",
    }
