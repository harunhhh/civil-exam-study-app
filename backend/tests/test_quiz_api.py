"""STEP 4: 本物の過去問を使わずに出題・情報非公開・API契約を確認する。"""

import json
from random import Random

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr

from app.main import create_app
from app.schemas.auth import CurrentUser
from app.schemas.quiz import QuizRequest
from app.services.auth import get_current_user
from app.services.quiz import (
    BlankRecord,
    FilterOptions,
    QuestionRecord,
    build_quiz,
    get_question_repository,
)

# 開発者作成の架空データ。会社の過去問や正答は含めない。
DUMMY_QUESTIONS = (
    QuestionRecord(
        id=101,
        grade=2,
        year=2023,
        field="架空分野A",
        text="（架空）{{イ}}を確認する。",
        blanks=(
            BlankRecord(
                id=1001,
                label="イ",
                correct_answer="秘密の正答A",
                alt_answers=("秘密の別解A",),
                choices=("選択A", "選択B", "選択C", "選択D"),
            ),
        ),
    ),
    QuestionRecord(
        id=102,
        grade=2,
        year=2022,
        field="架空分野B",
        text="（架空）{{イ}}と{{ロ}}を確認。",
        blanks=(
            BlankRecord(id=1002, label="イ", correct_answer="秘密の正答B", choices=None),
            BlankRecord(id=1003, label="ロ", correct_answer="秘密の正答C", choices=None),
        ),
    ),
    QuestionRecord(
        id=103,
        grade=2,
        year=2023,
        field="架空分野A",
        text="（架空）別の{{イ}}。",
        blanks=(
            BlankRecord(id=1004, label="イ", correct_answer="秘密の正答D", choices=("甲", "乙")),
        ),
    ),
    QuestionRecord(
        id=201,
        grade=1,
        year=2024,
        field="架空分野C",
        text="（架空）{{イ}}。",
        blanks=(BlankRecord(id=2001, label="イ", correct_answer="秘密の正答E", choices=None),),
    ),
)


class DummyQuestionRepository:
    def __init__(self, questions=DUMMY_QUESTIONS):
        self.questions = tuple(questions)
        self.calls: list[tuple[int, list[int], list[str]]] = []

    def get_filter_options(self, grade: int | None = None) -> FilterOptions:
        data = [q for q in self.questions if grade is None or q.grade == grade]
        return FilterOptions(
            grades=tuple(q.grade for q in data),
            years=tuple(q.year for q in data),
            fields=tuple(q.field for q in data),
        )

    def find_candidates(self, grade: int, years: list[int], fields: list[str]):
        self.calls.append((grade, years, fields))
        return [
            q
            for q in self.questions
            if q.grade == grade
            and (not years or q.year in years)
            and (not fields or q.field in fields)
        ]

    def find_wrong_candidates(self, user_id: int, grade: int, years: list[int], fields: list[str]):
        return []


@pytest.fixture
def quiz_client():
    repo = DummyQuestionRepository()
    app = create_app()
    app.dependency_overrides[get_current_user] = lambda: CurrentUser(
        id=1, email="fictional@example.co.jp", role="learner"
    )
    app.dependency_overrides[get_question_repository] = lambda: repo
    with TestClient(app) as client:
        yield client, repo
    app.dependency_overrides.clear()


def post_quiz(client: TestClient, **changes):
    payload = {"grade": 2, "years": [2022, 2023], "fields": [], "mode": "random", "count": 3}
    payload.update(changes)
    return client.post("/api/quiz-sessions", json=payload, headers={"Origin": "http://testserver"})


def test_quiz_api_registered_in_openapi() -> None:
    with TestClient(create_app()) as client:
        paths = client.get("/openapi.json").json()["paths"]
    assert "/api/filters" in paths
    assert "/api/quiz-sessions" in paths
    assert "/api/auth/login" in paths  # STEP3-Bの既存APIを維持


def test_no_cookie_blocks_quiz_and_filters_even_without_database() -> None:
    with TestClient(create_app()) as client:
        assert client.get("/api/filters").status_code == 401
        assert (
            client.post(
                "/api/quiz-sessions",
                json={"grade": 2},
                headers={"Origin": "http://testserver"},
            ).status_code
            == 401
        )


def test_with_login_stub_but_no_question_database_returns_503(tmp_path, monkeypatch) -> None:
    from app.core.config import settings
    from app.db.session import get_engine

    monkeypatch.setattr(settings, "database_url", SecretStr(f"sqlite:///{tmp_path / 'empty.db'}"))
    get_engine.cache_clear()
    app = create_app()
    app.dependency_overrides[get_current_user] = lambda: CurrentUser(
        id=1, email="fictional@example.co.jp", role="learner"
    )
    with TestClient(app) as client:
        assert client.get("/api/filters").status_code == 503
        assert (
            client.post(
                "/api/quiz-sessions",
                json={"grade": 2},
                headers={"Origin": "http://testserver"},
            ).status_code
            == 503
        )
    app.dependency_overrides.clear()
    get_engine().dispose()
    get_engine.cache_clear()


def test_filters_include_only_available_grades_and_sorted_options(quiz_client) -> None:
    client, _ = quiz_client
    res = client.get("/api/filters")
    assert res.status_code == 200
    assert res.json() == {
        "grades": [1, 2],
        "years": [2024, 2023, 2022],
        "fields": ["架空分野A", "架空分野B", "架空分野C"],
        # 小分類の候補（仮の保存先は小分類を持たないので空）
        "subfields": [],
    }


def test_filters_grade_limits_year_and_field(quiz_client) -> None:
    client, _ = quiz_client
    assert client.get("/api/filters?grade=1").json() == {
        "grades": [1],
        "years": [2024],
        "fields": ["架空分野C"],
        "subfields": [],
    }


def test_filters_invalid_grade_422(quiz_client) -> None:
    client, _ = quiz_client
    assert client.get("/api/filters?grade=3").status_code == 422


def test_quiz_filters_by_grade_year_field(quiz_client) -> None:
    client, repo = quiz_client
    result = post_quiz(client, years=[2023], fields=["架空分野A"], count=10)
    assert result.status_code == 200
    assert {q["question_id"] for q in result.json()["questions"]} == {101, 103}
    assert repo.calls == [(2, [2023], ["架空分野A"])]


def test_quiz_count_and_no_duplicates(quiz_client) -> None:
    client, _ = quiz_client
    result = post_quiz(client, count=2)
    ids = [q["question_id"] for q in result.json()["questions"]]
    assert len(ids) == len(set(ids)) == 2


def test_quiz_returns_available_count_if_less_than_requested(quiz_client) -> None:
    client, _ = quiz_client
    result = post_quiz(client, count=10)
    assert len(result.json()["questions"]) == 3


def test_quiz_returns_empty_list_for_no_match(quiz_client) -> None:
    client, _ = quiz_client
    result = post_quiz(client, years=[2099])
    assert result.status_code == 200
    assert result.json() == {"questions": []}


def test_all_years_and_fields_if_omitted(quiz_client) -> None:
    client, repo = quiz_client
    result = client.post(
        "/api/quiz-sessions",
        json={"grade": 2},
        headers={"Origin": "http://testserver"},
    )
    assert result.status_code == 200
    assert len(result.json()["questions"]) == 3
    assert repo.calls == [(2, [], [])]


def test_correct_answer_and_alt_answers_are_never_exposed(quiz_client) -> None:
    client, _ = quiz_client
    response = post_quiz(client)
    raw = json.dumps(response.json(), ensure_ascii=False)
    assert response.status_code == 200
    assert "correct_answer" not in raw
    assert "alt_answers" not in raw
    assert "秘密の正答" not in raw
    assert "秘密の別解" not in raw
    assert "password_hash" not in raw


def test_multiple_blanks_have_separate_labels_and_ids(quiz_client) -> None:
    client, _ = quiz_client
    response = post_quiz(client)
    question = next(q for q in response.json()["questions"] if q["question_id"] == 102)
    assert [blank["label"] for blank in question["blanks"]] == ["イ", "ロ"]
    assert [blank["blank_id"] for blank in question["blanks"]] == [1002, 1003]
    assert all(blank["choices"] is None for blank in question["blanks"])


def test_choices_shuffled_and_original_data_unchanged() -> None:
    repo = DummyQuestionRepository()
    request = QuizRequest(grade=2, years=[2023], fields=["架空分野A"], count=10)
    response = build_quiz(request, repo, Random(17))
    result = next(q for q in response.questions if q.question_id == 101)
    original = list(DUMMY_QUESTIONS[0].blanks[0].choices)
    assert sorted(result.blanks[0].choices or []) == sorted(original)
    assert result.blanks[0].choices != original
    assert DUMMY_QUESTIONS[0].blanks[0].choices == tuple(original)


def test_random_selection_is_repeatable_with_injected_rng() -> None:
    repo = DummyQuestionRepository()
    request = QuizRequest(grade=2, count=2)
    a = build_quiz(request, repo, Random(3))
    b = build_quiz(request, repo, Random(3))
    assert a.model_dump() == b.model_dump()


def test_duplicate_db_rows_do_not_duplicate_question() -> None:
    repo = DummyQuestionRepository(questions=(DUMMY_QUESTIONS[0], DUMMY_QUESTIONS[0]))
    result = build_quiz(QuizRequest(grade=2, count=5), repo, Random(3))
    assert len(result.questions) == 1


@pytest.mark.parametrize(
    "changes",
    [
        {"grade": 3},
        {"grade": 0},
        {"count": 0},
        {"count": 51},
        {"years": [2007]},
        {"fields": ["  "]},
        {"mode": "anything"},
        {"unexpected": "not allowed"},
    ],
)
def test_bad_request_is_422(quiz_client, changes) -> None:
    client, _ = quiz_client
    assert post_quiz(client, **changes).status_code == 422


def test_field_whitespace_stripped_before_query(quiz_client) -> None:
    client, repo = quiz_client
    response = post_quiz(client, years=[2023], fields=["  架空分野A  "])
    assert response.status_code == 200
    assert repo.calls == [(2, [2023], ["架空分野A"])]


def test_wrong_only_mode_is_not_silently_treated_as_random(quiz_client) -> None:
    client, repo = quiz_client
    response = post_quiz(client, mode="wrong_only")
    assert response.status_code == 200
    assert response.json() == {"questions": []}
    assert not repo.calls


def test_quiz_rejects_foreign_origin(quiz_client) -> None:
    client, repo = quiz_client
    result = client.post(
        "/api/quiz-sessions",
        json={"grade": 2},
        headers={"Origin": "https://evil.example.com"},
    )
    assert result.status_code == 403
    assert not repo.calls


def test_quiz_rejects_no_origin(quiz_client) -> None:
    client, repo = quiz_client
    assert client.post("/api/quiz-sessions", json={"grade": 2}).status_code == 403
    assert not repo.calls


def test_quiz_accepts_vite_origin(quiz_client) -> None:
    client, _ = quiz_client
    result = client.post(
        "/api/quiz-sessions",
        json={"grade": 2},
        headers={"Origin": "http://localhost:5173"},
    )
    assert result.status_code == 200
