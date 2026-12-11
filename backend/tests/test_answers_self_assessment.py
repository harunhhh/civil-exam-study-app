"""自己採点（POST /api/answers の reveal_only・self_judged）を、サンプルデータの DB で確かめる。"""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import delete, func, select, update

from app.core.config import settings
from app.db.session import get_engine
from app.main import app
from app.models import AnswerLog, Blank, Choice, Question
from scripts import seed_demo

ORIGIN = {"Origin": "http://testserver"}


@pytest.fixture
def learner(monkeypatch: pytest.MonkeyPatch, tmp_path: Path):
    if get_engine.cache_info().currsize:
        get_engine().dispose()
    get_engine.cache_clear()
    monkeypatch.setattr(
        settings, "database_url", SecretStr(f"sqlite:///{(tmp_path / 's.db').as_posix()}")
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


def question_of(number: int, question_type: str | None = None):
    """2級 2023 の問題。question_type を渡すと、その形式に書き換え、選択肢も消す"""
    with get_engine().begin() as conn:
        qid = conn.scalar(
            select(Question.question_id).where(
                Question.grade == 2, Question.year == 2023, Question.number == number
            )
        )
        if question_type:
            conn.execute(
                update(Question)
                .where(Question.question_id == qid)
                .values(question_type=question_type)
            )
            # 選択肢のある空欄は選択肢で採点するので、記述式として試すには選択肢を消す
            conn.execute(
                delete(Choice).where(
                    Choice.blank_id.in_(select(Blank.blank_id).where(Blank.question_id == qid))
                )
            )
        blank_id, correct = conn.execute(
            select(Blank.blank_id, Blank.correct_answer)
            .where(Blank.question_id == qid)
            .order_by(Blank.blank_id)
        ).first()
    return qid, blank_id, correct


def logs_of(blank_id: int) -> list[tuple[str, bool]]:
    with get_engine().connect() as conn:
        return [
            tuple(row)
            for row in conn.execute(
                select(AnswerLog.answer, AnswerLog.is_correct).where(
                    AnswerLog.blank_id == blank_id, AnswerLog.user_id == 4
                )
            )
        ]


def answer(client: TestClient, qid: int, blank: dict, **extra):
    return client.post(
        "/api/answers",
        json={"question_id": qid, "submitted_only": True, "answers": [blank], **extra},
        headers=ORIGIN,
    )


@pytest.mark.parametrize("question_type", ["correction", "short_answer"])
def test_reveal_then_save_self_judgment(learner: TestClient, question_type: str) -> None:
    qid, blank_id, correct = question_of(2, question_type)

    # 1回目：答えを見るだけ。正答は返すが、履歴には残さない
    revealed = answer(
        learner, qid, {"blank_id": blank_id, "answer": "架空の答え"}, reveal_only=True
    )
    assert revealed.status_code == 200
    assert revealed.json()["results"][0]["correct_answer"] == correct
    assert logs_of(blank_id) == []

    # 2回目：自分で「合っていた」を選ぶと、答えが正答と違っても正解として残る
    saved = answer(
        learner, qid, {"blank_id": blank_id, "answer": "架空の答え", "self_judged": True}
    )
    assert saved.status_code == 200
    assert saved.json()["results"][0]["is_correct"] is True
    assert logs_of(blank_id) == [("架空の答え", True)]

    # 「間違っていた」を選ぶと、正答と同じ答えでも不正解として残る
    answer(learner, qid, {"blank_id": blank_id, "answer": correct, "self_judged": False})
    assert logs_of(blank_id)[-1] == (correct, False)


def test_fill_in_cannot_be_self_judged(learner: TestClient) -> None:
    qid, blank_id, _ = question_of(2)
    for extra, blank in [
        ({"reveal_only": True}, {"blank_id": blank_id, "answer": ""}),
        ({}, {"blank_id": blank_id, "answer": "", "self_judged": True}),
    ]:
        response = answer(learner, qid, blank, **extra)
        assert response.status_code == 400
    assert logs_of(blank_id) == []


def test_reveal_with_judgment_is_rejected(learner: TestClient) -> None:
    qid, blank_id, _ = question_of(2, "correction")
    response = answer(
        learner, qid, {"blank_id": blank_id, "answer": "", "self_judged": True}, reveal_only=True
    )
    assert response.status_code == 422
    with get_engine().connect() as conn:
        assert (
            conn.scalar(select(func.count()).select_from(AnswerLog).where(AnswerLog.user_id == 4))
            == 0
        )


def test_every_answered_blank_needs_judgment(learner: TestClient) -> None:
    qid, _, _ = question_of(2, "correction")
    with get_engine().connect() as conn:
        first, second = conn.scalars(
            select(Blank.blank_id).where(Blank.question_id == qid).order_by(Blank.blank_id).limit(2)
        ).all()
    response = learner.post(
        "/api/answers",
        json={
            "question_id": qid,
            "submitted_only": True,
            "answers": [
                {"blank_id": first, "answer": "", "self_judged": True},
                {"blank_id": second, "answer": ""},
            ],
        },
        headers=ORIGIN,
    )
    assert response.status_code == 400
    assert logs_of(first) == [] and logs_of(second) == []
