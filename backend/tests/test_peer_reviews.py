"""相互採点（F34）のテスト。

- 模擬試験の短文記述・経験記述を管理者が指定した採点者1人が判定する
- 答えた人の名前は採点者に出さない（匿名化）
- 採点者は自分の答えは採点しない（一覧に出ず、判定もできない）
- 判定結果は短文記述の answer_logs.is_correct にも反映される
"""

import json
from datetime import UTC, datetime

from conftest import login_as, own_experience_answers
from sqlalchemy.orm import Session

from app.models import (
    AnswerLog,
    Blank,
    ExperienceAnswer,
    ExperienceFormat,
    Explanation,
    Field,
    KeyPoint,
    MockExam,
    MockExamQuestion,
    Question,
    User,
)


def seed_peer_review_test_data(engine):
    now = datetime.now(UTC)
    with Session(engine) as db:
        # 採点者（User 3: reviewer）
        reviewer = User(
            user_id=3,
            login_id="reviewer@example.com",
            name="採点担当学習者",
            role="learner",
            password_hash=db.get(User, 1).password_hash,
        )
        db.add(reviewer)
        db.flush()

        # 分野
        field = Field(field_id=1, name="土工", display_order=1)
        db.add(field)
        db.flush()

        # 短文記述問題（Question 101, Blank 101, KeyPoint 101）
        q_short = Question(
            question_id=101,
            field_id=1,
            grade=1,
            year=2020,
            number=1,
            question_type="short_answer",
            text="土工の締固め管理方式について述べよ。",
        )
        db.add(q_short)
        db.flush()

        blank_short = Blank(
            blank_id=101,
            question_id=101,
            label="A",
            correct_answer="品質規定方式と工法規定方式",
        )
        db.add(blank_short)
        db.flush()

        exp = Explanation(
            explanation_id=101,
            blank_id=101,
            body="品質規定方式と工法規定方式がある。",
            updated_at=now,
        )
        db.add(exp)
        kp = KeyPoint(
            key_point_id=101,
            blank_id=101,
            display_order=1,
            text="締固め密度の規定または使用機械・締固め回数の規定に言及していること",
        )
        db.add(kp)

        # 模擬試験（MockExam 1: 採点者は User 3）
        mock_exam = MockExam(
            mock_exam_id=1,
            title="第1回 1級土木模擬試験",
            grade="1",
            time_limit_minutes=60,
            reviewer_user_id=3,
            is_published=True,
            created_at=now,
            updated_at=now,
        )
        db.add(mock_exam)
        db.flush()

        mock_q = MockExamQuestion(mock_exam_id=1, question_id=101, order_num=1)
        db.add(mock_q)

        # 学習者（User 2）の短文記述解答（is_correct=None で採点待ち）
        ans_log = AnswerLog(
            answer_log_id=101,
            user_id=2,
            blank_id=101,
            answer="品質規定方式で密度を管理する。",
            is_correct=None,
            answered_at=now,
            mock_exam_id=1,
        )
        db.add(ans_log)

        # 採点者自身（User 3）の短文記述解答（採点対象から除外されるべきもの）
        reviewer_own_log = AnswerLog(
            answer_log_id=102,
            user_id=3,
            blank_id=101,
            answer="工法規定方式を用いる。",
            is_correct=None,
            answered_at=now,
            mock_exam_id=1,
        )
        db.add(reviewer_own_log)

        # 経験記述フォーマット
        exp_format = ExperienceFormat(
            experience_format_id=1,
            title="施工計画・安全管理",
            grade="1",
            prompt_config=json.dumps(
                {"sections": [{"label": "工事名", "hint": ""}, {"label": "安全対策", "hint": ""}]}
            ),
            is_active=True,
            created_at=now,
            updated_at=now,
        )
        db.add(exp_format)
        db.flush()

        # 学習者（User 2）の経験記述解答（mock_exam_id=1）
        exp_ans = ExperienceAnswer(
            experience_answer_id=201,
            user_id=2,
            experience_format_id=1,
            content=json.dumps(
                {"answers": ["○○道路改良工事", "安全帯の完全使用と始業前点検を実施した。"]}
            ),
            mock_exam_id=1,
            created_at=now,
            updated_at=now,
        )
        db.add(exp_ans)

        db.commit()


def test_peer_review_lifecycle(database_api):
    client, engine = database_api
    seed_peer_review_test_data(engine)

    # 1. 採点者（User 3: reviewer）でログイン
    login_as(client, "reviewer")

    # 採点待ち件数取得
    count_res = client.get("/api/peer-reviews/pending-count")
    assert count_res.status_code == 200
    assert count_res.json()["pending_count"] == 2  # 短文1件 + 経験1件（自分の解答は除外）

    # 採点対象一覧取得
    res = client.get("/api/peer-reviews/assigned")
    assert res.status_code == 200
    data = res.json()
    assert data["total"] == 2
    assert data["pending_count"] == 2

    # 匿名性の確認: 回答者の名前やメールアドレスが含まれていないこと
    raw_text = res.text
    assert "learner@example.com" not in raw_text
    assert "架空学習者" not in raw_text

    # 採点者自身の解答（log 102）が含まれていないこと
    answer_log_ids = [item["answer_log_id"] for item in data["items"] if item["answer_log_id"]]
    assert 101 in answer_log_ids
    assert 102 not in answer_log_ids

    # 短文記述のアイテム検証
    short_item = next(item for item in data["items"] if item["kind"] == "short_answer")
    assert short_item["learner_answer"] == "品質規定方式で密度を管理する。"
    assert "品質規定方式" in short_item["model_answer"]
    assert len(short_item["key_points"]) == 1
    assert short_item["is_correct"] is None

    # 2. 短文記述を判定（正解・コメントあり）
    submit_short = client.post(
        "/api/peer-reviews",
        json={
            "answer_log_id": 101,
            "mock_exam_id": 1,
            "is_correct": True,
            "comment": "密度管理のキーワードが適切に含まれています。",
        },
        headers={"Origin": "http://testserver"},
    )
    assert submit_short.status_code == 200
    review_data = submit_short.json()
    assert review_data["is_correct"] is True
    assert review_data["comment"] == "密度管理のキーワードが適切に含まれています。"

    # 短文記述の判定確定後、answer_logs.is_correct が更新されていること
    with Session(engine) as db:
        log = db.get(AnswerLog, 101)
        assert log.is_correct is True

    # 3. 経験記述を判定（不正解・コメントあり）
    submit_exp = client.post(
        "/api/peer-reviews",
        json={
            "experience_answer_id": 201,
            "mock_exam_id": 1,
            "is_correct": False,
            "comment": "安全対策の具体性がやや不足しています。",
        },
        headers={"Origin": "http://testserver"},
    )
    assert submit_exp.status_code == 200

    # 4. 判定後のステータス確認
    res_after = client.get("/api/peer-reviews/assigned?status=reviewed")
    assert res_after.status_code == 200
    reviewed_items = res_after.json()["items"]
    assert len(reviewed_items) == 2
    assert res_after.json()["pending_count"] == 0

    # 5. 判定の更新（書き直し）
    update_exp = client.post(
        "/api/peer-reviews",
        json={
            "experience_answer_id": 201,
            "mock_exam_id": 1,
            "is_correct": True,
            "comment": "再検討した結果、合格基準を満たしていると判定しました。",
        },
        headers={"Origin": "http://testserver"},
    )
    assert update_exp.status_code == 200
    assert update_exp.json()["is_correct"] is True

    # 6. 学習者（User 2: learner）でログインして振り返りを確認
    login_as(client, "learner")

    # 振り返り画面（S07）の短文記述履歴で判定が「正解」になっていること
    history = client.get("/api/me/answers?written_only=true").json()
    target_history = next(item for item in history["items"] if item["answer_log_id"] == 101)
    assert target_history["is_correct"] is True
    assert target_history["review_type"] == "peer"
    assert "密度管理" in target_history["peer_comment"]

    # 保存した経験記述に peer_review が含まれていること
    exp_reviews = own_experience_answers(client)
    target_exp = next(item for item in exp_reviews["items"] if item["experience_answer_id"] == 201)
    assert target_exp["peer_review"]["is_correct"] is True
    assert "再検討した結果" in target_exp["peer_review"]["comment"]

    # 7. 権限テスト: 採点者でない一般学習者（User 2）が採点しようとすると 403
    forbidden_submit = client.post(
        "/api/peer-reviews",
        json={
            "answer_log_id": 101,
            "mock_exam_id": 1,
            "is_correct": True,
        },
        headers={"Origin": "http://testserver"},
    )
    assert forbidden_submit.status_code == 403

    # 8. 採点者（User 3）が自分の解答を採点しようとすると 400
    login_as(client, "reviewer")
    own_submit = client.post(
        "/api/peer-reviews",
        json={
            "answer_log_id": 102,
            "mock_exam_id": 1,
            "is_correct": True,
        },
        headers={"Origin": "http://testserver"},
    )
    assert own_submit.status_code == 400


def test_admin_can_list_and_review_non_mock_experience_and_short_answers(database_api):
    client, engine = database_api
    seed_peer_review_test_data(engine)
    now = datetime.now(UTC)
    with Session(engine) as db:
        # 2級経験記述フォーマットと模擬試験外の経験記述解答（R18/R21）
        exp2 = ExperienceFormat(
            experience_format_id=2,
            title="2級 品質管理",
            grade="2",
            prompt_config=json.dumps(
                {"sections": [{"label": "工事概要", "hint": ""}, {"label": "対策", "hint": ""}]}
            ),
            is_active=True,
            created_at=now,
            updated_at=now,
        )
        db.add(exp2)
        db.flush()
        db.add(
            ExperienceAnswer(
                experience_answer_id=202,
                user_id=2,
                experience_format_id=2,
                content=json.dumps(
                    {
                        "answers": ["河川護岸工事", "コンクリート温度管理を徹底"],
                        "review_request_mode": "explicit",
                        "review_requested_at": now.isoformat(),
                    }
                ),
                mock_exam_id=None,
                created_at=now,
                updated_at=now,
            )
        )
        db.commit()

    # 学習者採点者（User 3）には模擬試験外の経験記述は出ない
    login_as(client, "reviewer")
    reviewer_items = client.get("/api/peer-reviews/assigned").json()["items"]
    assert 202 not in [item["experience_answer_id"] for item in reviewer_items]

    # 管理者には回答者ID・氏名付きで一覧に出て、mock_exam_id=None でも採点・通知できる
    login_as(client, "admin")
    admin_data = client.get("/api/peer-reviews/assigned?status=pending").json()
    target = next(item for item in admin_data["items"] if item["experience_answer_id"] == 202)
    assert target["learner_user_id"] == 2
    assert target["learner_name"] is not None
    assert target["mock_exam_id"] is None
    assert target["grade"] == "2"

    batch_res = client.post(
        "/api/peer-reviews/batch",
        json={
            "reviews": [
                {
                    "experience_answer_id": 202,
                    "mock_exam_id": None,
                    "is_correct": True,
                    "comment": "2級経験記述の対策が明確に書けています。",
                }
            ]
        },
        headers={"Origin": "http://testserver"},
    )
    assert batch_res.status_code == 200, batch_res.text

    # 本人（User 2）に通知・フィードバックが届き、経験記述の振り返りにも反映される
    login_as(client, "learner")
    deliveries = client.get("/api/peer-reviews/feedback-deliveries").json()
    assert deliveries["unread_count"] >= 1
    exp_list = own_experience_answers(client)["items"]
    reviewed_exp = next(item for item in exp_list if item["experience_answer_id"] == 202)
    assert reviewed_exp["peer_review"]["is_correct"] is True
    assert "2級経験記述" in reviewed_exp["peer_review"]["comment"]
