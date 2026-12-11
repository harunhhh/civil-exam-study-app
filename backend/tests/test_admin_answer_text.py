"""F24：管理者は学習者が書いた答えと、その空欄の今の正答を見比べられる。"""

from conftest import login_as, own_experience_answers
from sqlalchemy.orm import Session
from test_quiz_database import add_dummy_questions

from app.models import Blank, Question

ORIGIN = {"Origin": "http://testserver"}


def add_short_answer(engine):
    with Session(engine) as db:
        db.add(
            Question(
                question_id=3,
                grade=2,
                year=2025,
                number=5,
                field_id=1,
                text="架空の記述{{解答}}",
                question_type="short_answer",
            )
        )
        db.flush()
        db.add(Blank(blank_id=3, question_id=3, label="解答", correct_answer="架空の模範解答"))
        db.commit()


def test_written_only_returns_short_answers_and_counts_them_alone(database_api):
    client, engine = database_api
    add_dummy_questions(engine)
    add_short_answer(engine)
    login_as(client, "learner")
    answer(client, "架空誤答")
    response = client.post(
        "/api/answers",
        json={
            "question_id": 3,
            "answers": [{"blank_id": 3, "answer": "架空の記述\n2行目", "self_judged": True}],
        },
        headers=ORIGIN,
    )
    assert response.status_code == 200, response.text
    # 学習者が自分の記述の答えを振り返るときも、記述問題だけに絞れる（F35）。正答は出さない
    own = client.get("/api/me/answers?written_only=true").json()
    assert own["total"] == 1 and "correct_answer" not in own["items"][0]
    login_as(client, "admin")
    assert client.get("/api/admin/learners/2/answers").json()["total"] == 2
    written = client.get("/api/admin/learners/2/answers?written_only=true").json()
    assert written["total"] == 1
    [item] = written["items"]
    assert item["answer"] == "架空の記述\n2行目"
    assert item["correct_answer"] == "架空の模範解答"
    assert item["is_correct"] is True


def answer(client, text):
    response = client.post(
        "/api/answers",
        json={"question_id": 1, "answers": [{"blank_id": 1, "answer": text}]},
        headers=ORIGIN,
    )
    assert response.status_code == 200, response.text


def test_admin_sees_written_answer_with_correct_answer(database_api):
    client, engine = database_api
    add_dummy_questions(engine)
    login_as(client, "learner")
    answer(client, "架空誤答")
    login_as(client, "admin")
    [item] = client.get("/api/admin/learners/2/answers").json()["items"]
    assert item["answer"] == "架空誤答"
    assert item["correct_answer"] == "架空正答"
    assert item["is_correct"] is False
    assert (item["grade"], item["year"], item["number"], item["label"]) == (2, 2023, 1, "イ")


def test_learner_own_history_does_not_include_correct_answer(database_api):
    client, engine = database_api
    add_dummy_questions(engine)
    login_as(client, "learner")
    answer(client, "架空誤答")
    [item] = client.get("/api/me/answers").json()["items"]
    assert item["answer"] == "架空誤答"
    assert "correct_answer" not in item


def test_learner_cannot_read_another_learners_answers(database_api):
    client, engine = database_api
    add_dummy_questions(engine)
    login_as(client, "learner")
    assert client.get("/api/admin/learners/2/answers").status_code == 403


def test_admin_saves_written_feedback_and_prevents_cross_user_tampering(database_api):
    import json
    from datetime import UTC, datetime

    from app.models import ExperienceAnswer, ExperienceFormat, User

    client, engine = database_api
    add_dummy_questions(engine)
    add_short_answer(engine)
    now = datetime.now(UTC)
    with Session(engine) as db:
        db.add(
            User(
                user_id=3,
                login_id="other@example.com",
                name="別学習者",
                role="learner",
                password_hash=db.get(User, 2).password_hash,
            )
        )
        db.add(
            ExperienceFormat(
                experience_format_id=1,
                title="2級 安全管理",
                grade="2",
                prompt_config=json.dumps({"sections": [{"label": "対策", "hint": ""}]}),
                is_active=True,
                created_at=now,
                updated_at=now,
            )
        )
        db.flush()
        db.add(
            ExperienceAnswer(
                experience_answer_id=10,
                user_id=2,
                experience_format_id=1,
                content=json.dumps({"answers": ["墜落防止措置を実施した。"]}),
                mock_exam_id=None,
                created_at=now,
                updated_at=now,
            )
        )
        db.commit()

    # 学習者2が短文記述に回答
    login_as(client, "learner")
    res = client.post(
        "/api/answers",
        json={
            "question_id": 3,
            "answers": [{"blank_id": 3, "answer": "現場での記述解答", "self_judged": False}],
        },
        headers=ORIGIN,
    )
    assert res.status_code == 200
    # 学習者は管理者用フィードバックAPIを呼べない（403）
    assert (
        client.post(
            "/api/admin/learners/2/written-feedback",
            json={"experience_answer_id": 10, "is_correct": True, "comment": "不正"},
            headers=ORIGIN,
        ).status_code
        == 403
    )

    # 管理者が学習者2の短文記述と経験記述にフィードバックを保存
    login_as(client, "admin")
    history = client.get("/api/admin/learners/2/answers?written_only=true").json()
    log_id = history["items"][0]["answer_log_id"]

    # 別ユーザ（user_id=3）のパスで学習者2の解答IDを指定すると 404 で拒否される
    assert (
        client.post(
            "/api/admin/learners/3/written-feedback",
            json={"answer_log_id": log_id, "is_correct": True, "comment": "別ユーザ指定"},
            headers=ORIGIN,
        ).status_code
        == 404
    )

    short_fb = client.post(
        "/api/admin/learners/2/written-feedback",
        json={
            "answer_log_id": log_id,
            "is_correct": True,
            "comment": "管理者が成績確認からフィードバックしました。",
        },
        headers=ORIGIN,
    )
    assert short_fb.status_code == 200, short_fb.text
    assert short_fb.json()["is_correct"] is True

    exp_fb = client.post(
        "/api/admin/learners/2/written-feedback",
        json={
            "experience_answer_id": 10,
            "is_correct": True,
            "comment": "経験記述の対策が具体的です。",
        },
        headers=ORIGIN,
    )
    assert exp_fb.status_code == 200, exp_fb.text

    # 学習者2本人の振り返り（/api/me/answers）と、保存した経験記述に同じ内容が入る
    login_as(client, "learner")
    own_short = client.get("/api/me/answers?written_only=true").json()["items"][0]
    assert own_short["is_correct"] is True
    assert own_short["review_type"] == "peer"
    assert own_short["peer_comment"] == "管理者が成績確認からフィードバックしました。"
    assert own_short["reviewed_at"] is not None

    own_exp = own_experience_answers(client)["items"][0]
    assert own_exp["peer_review"]["is_correct"] is True
    assert own_exp["peer_review"]["comment"] == "経験記述の対策が具体的です。"
