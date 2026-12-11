"""小問ごとの採点（POST /api/answers の sub_question_number）を、サンプルデータの DB で確かめる。"""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import func, select

from app.core.config import settings
from app.db.session import get_engine
from app.main import app
from app.models import AnswerLog, Blank, Question
from scripts import seed_demo

ORIGIN = {"Origin": "http://testserver"}


@pytest.fixture
def learner(monkeypatch: pytest.MonkeyPatch, tmp_path: Path):
    if get_engine.cache_info().currsize:
        get_engine().dispose()
    get_engine.cache_clear()
    monkeypatch.setattr(
        settings, "database_url", SecretStr(f"sqlite:///{(tmp_path / 'g.db').as_posix()}")
    )
    assert seed_demo.main([]) == 0
    client = TestClient(app)
    response = client.post(
        "/api/auth/login",
        json={"email": "learner3@example.com", "password": seed_demo.DEMO_PASSWORD},
        headers=ORIGIN,
    )
    assert response.status_code == 200
    yield client
    get_engine().dispose()
    get_engine.cache_clear()


@pytest.fixture
def morido():
    """2級 2023 問題2：小問1に空欄イ（含水比）、小問2に空欄ロ（ローラー）・ハ（勾配）"""
    with get_engine().connect() as conn:
        qid = conn.scalar(
            select(Question.question_id).where(
                Question.grade == 2, Question.year == 2023, Question.number == 2
            )
        )
        blanks = dict(
            conn.execute(select(Blank.label, Blank.blank_id).where(Blank.question_id == qid)).all()
        )
    return qid, blanks


def logs_of(blank_ids) -> int:
    with get_engine().connect() as conn:
        return conn.scalar(
            select(func.count())
            .select_from(AnswerLog)
            .where(AnswerLog.blank_id.in_(blank_ids))
            .where(AnswerLog.user_id == 4)  # learner3（解答履歴がまだない学習者）
        )


def answer(client: TestClient, payload: dict):
    return client.post("/api/answers", json=payload, headers=ORIGIN)


def test_grade_only_first_sub_question(learner: TestClient, morido) -> None:
    qid, blanks = morido
    response = answer(
        learner,
        {
            "question_id": qid,
            "sub_question_number": 1,
            "answers": [{"blank_id": blanks["イ"], "answer": "含水比"}],
        },
    )
    assert response.status_code == 200
    body = response.json()
    assert [r["blank_id"] for r in body["results"]] == [blanks["イ"]]
    assert body["is_correct"] is True
    # 小問2の空欄（ロ・ハ）は無解答として記録しない
    assert logs_of([blanks["イ"]]) == 1
    assert logs_of([blanks["ロ"], blanks["ハ"]]) == 0


def test_second_sub_question_with_one_blank_empty(learner: TestClient, morido) -> None:
    qid, blanks = morido
    body = answer(
        learner,
        {
            "question_id": qid,
            "sub_question_number": 2,
            "answers": [{"blank_id": blanks["ロ"], "answer": "ローラー"}],
        },
    ).json()
    result = {r["blank_id"]: r["is_correct"] for r in body["results"]}
    # 同じ小問の中で送らなかった空欄（ハ）は、今までどおり無解答（不正解）
    assert result == {blanks["ロ"]: True, blanks["ハ"]: False}
    assert logs_of([blanks["イ"]]) == 0


def test_blank_of_another_sub_question_is_rejected(learner: TestClient, morido) -> None:
    qid, blanks = morido
    response = answer(
        learner,
        {
            "question_id": qid,
            "sub_question_number": 1,
            "answers": [{"blank_id": blanks["ロ"], "answer": "ローラー"}],
        },
    )
    assert response.status_code == 400


def test_unknown_sub_question_is_404(learner: TestClient, morido) -> None:
    qid, _ = morido
    response = answer(learner, {"question_id": qid, "sub_question_number": 9, "answers": []})
    assert response.status_code == 404


def test_without_sub_question_number_grades_whole_question(learner: TestClient, morido) -> None:
    # 今の画面と同じ送り方。大問の空欄を全部採点する
    qid, blanks = morido
    body = answer(
        learner, {"question_id": qid, "answers": [{"blank_id": blanks["イ"], "answer": "含水比"}]}
    ).json()
    assert len(body["results"]) == 3
    assert logs_of(blanks.values()) == 3
