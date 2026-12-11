"""フェーズ2 DB・認証・試験日機能の単体テスト（F18, F19, F20, F21, F22, 第5章DB）。"""

from datetime import UTC, datetime

from conftest import login_as
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (
    Announcement,
    AnnouncementCheck,
    AnswerLog,
    AppSetting,
    Blank,
    ExperienceAnswer,
    ExperienceFormat,
    MockExam,
    PeerReview,
    Question,
    User,
)

HEADERS = {"Origin": "http://testserver"}


def test_f18_registration_endpoint_removed(database_api):
    """F18: 新規登録エンドポイント (POST /api/auth/register) が削除されていること。"""
    client, _ = database_api
    response = client.post(
        "/api/auth/register",
        json={"email": "newuser@example.com", "password": "secure-password-123"},
        headers=HEADERS,
    )
    # ルートが存在しないため 404 または 405
    assert response.status_code in (404, 405)


def test_f19_login_rate_limiting_and_lock(database_api):
    """F19: パスワードを3回続けて間違えるとアカウントがロックされ、以降ログインできないこと。"""
    client, engine = database_api

    # 1回目の失敗
    r1 = client.post(
        "/api/auth/login",
        json={"email": "learner@example.com", "password": "wrong-password"},
        headers=HEADERS,
    )
    assert r1.status_code == 401
    with Session(engine) as db:
        user = db.scalar(select(User).where(User.login_id == "learner@example.com"))
        assert user.failed_login_count == 1
        assert user.locked_at is None

    # 2回目の失敗
    r2 = client.post(
        "/api/auth/login",
        json={"email": "learner@example.com", "password": "wrong-password"},
        headers=HEADERS,
    )
    assert r2.status_code == 401
    with Session(engine) as db:
        user = db.scalar(select(User).where(User.login_id == "learner@example.com"))
        assert user.failed_login_count == 2
        assert user.locked_at is None

    # 3回目の失敗 -> アカウントロック (403)
    r3 = client.post(
        "/api/auth/login",
        json={"email": "learner@example.com", "password": "wrong-password"},
        headers=HEADERS,
    )
    assert r3.status_code == 403
    assert "ロック" in r3.json()["detail"]
    with Session(engine) as db:
        user = db.scalar(select(User).where(User.login_id == "learner@example.com"))
        assert user.failed_login_count == 3
        assert user.locked_at is not None

    # ロック後は正しいパスワードを入力しても拒否される
    r4 = client.post(
        "/api/auth/login",
        json={"email": "learner@example.com", "password": "dummy-password!"},
        headers=HEADERS,
    )
    assert r4.status_code == 403
    assert "ロック" in r4.json()["detail"]

    # 管理者がロック解除（failed_login_count=0, locked_at=None）
    with Session(engine) as db:
        user = db.scalar(select(User).where(User.login_id == "learner@example.com"))
        user.failed_login_count = 0
        user.locked_at = None
        db.commit()

    # 解除後は正しいパスワードでログイン成功
    r5 = client.post(
        "/api/auth/login",
        json={"email": "learner@example.com", "password": "dummy-password!"},
        headers=HEADERS,
    )
    assert r5.status_code == 200
    assert r5.json()["email"] == "learner@example.com"


def test_f20_user_target_grade_and_is_studying(database_api):
    """F20: ユーザ情報に受ける級と学習中フラグが保持されること。"""
    _, engine = database_api
    with Session(engine) as db:
        user = db.scalar(select(User).where(User.login_id == "learner@example.com"))
        # 既存行の既定値確認
        assert user.is_studying is True
        assert user.target_grade is None

        # 更新
        user.target_grade = "1"
        user.is_studying = False
        db.commit()

        updated = db.scalar(select(User).where(User.login_id == "learner@example.com"))
        assert updated.target_grade == "1"
        assert updated.is_studying is False


def test_f21_exam_date_grade_and_f22_learner_settings(database_api):
    """F21, F22: 試験日の級、学習者が選んだ試験日一覧の保存・取得API。"""
    client, _ = database_api

    # 管理者ログインで試験日を登録（級付き）
    login_as(client, role="admin")
    resp1 = client.post(
        "/api/admin/exam-dates",
        json={"name": "1級土木実地", "exam_date": "2026-11-15", "grade": "1"},
        headers=HEADERS,
    )
    assert resp1.status_code == 201
    date1_id = resp1.json()["exam_date_id"]
    assert resp1.json()["grade"] == "1"

    resp2 = client.post(
        "/api/admin/exam-dates",
        json={"name": "2級土木実地", "exam_date": "2026-11-22", "grade": "2"},
        headers=HEADERS,
    )
    assert resp2.status_code == 201
    date2_id = resp2.json()["exam_date_id"]
    assert resp2.json()["grade"] == "2"

    # 学習者でログイン
    login_as(client, role="learner")

    # 初期設定の取得
    get_res = client.get("/api/me/exam-settings")
    assert get_res.status_code == 200
    data = get_res.json()
    assert data["target_grade"] is None
    assert data["is_studying"] is True
    assert data["selected_exam_date_ids"] == []

    # 受ける級と試験日を選択して保存
    put_res = client.put(
        "/api/me/exam-settings",
        json={
            "target_grade": "both",
            "is_studying": True,
            "selected_exam_date_ids": [date1_id, date2_id],
        },
        headers=HEADERS,
    )
    assert put_res.status_code == 200
    saved = put_res.json()
    assert saved["target_grade"] == "both"
    assert saved["is_studying"] is True
    assert set(saved["selected_exam_date_ids"]) == {date1_id, date2_id}
    assert len(saved["selected_exam_dates"]) == 2
    assert "days_remaining" in saved["selected_exam_dates"][0]


def test_phase2_new_tables_and_relationships(database_api):
    """第5章で定義された新テーブル（お知らせ、模擬試験、経験記述、相互採点など）に正常に登録・参照できること。"""
    _, engine = database_api

    with Session(engine) as db:
        now = datetime.now(UTC)
        # 1. announcements
        ann = Announcement(
            title="模擬試験実施のお知らせ",
            content="11月1日に模擬試験を実施します。マスコット",
            target_audience="all",
            created_at=now,
        )
        db.add(ann)
        db.flush()

        # 2. announcement_checks
        check = AnnouncementCheck(
            announcement_id=ann.announcement_id,
            user_id=2,
            checked_at=now,
            check_method="manual",
        )
        db.add(check)

        # 3. mock_exams
        mock = MockExam(
            title="第1回 総合模擬試験",
            grade="1",
            time_limit_minutes=90,
            reviewer_user_id=1,
            is_published=True,
            created_at=now,
            updated_at=now,
        )
        db.add(mock)
        db.flush()

        # 4. app_settings
        setting = AppSetting(
            setting_id=1,
            mock_exam_default_time_limit_minutes=60,
            updated_at=now,
        )
        db.add(setting)

        # 5. experience_formats & experience_answers
        fmt = ExperienceFormat(
            title="土工における施工計画",
            grade="1",
            prompt_config='{"fields": ["工事名", "工期", "留意点"]}',
            is_active=True,
            created_at=now,
            updated_at=now,
        )
        db.add(fmt)
        db.flush()

        exp_ans = ExperienceAnswer(
            user_id=2,
            experience_format_id=fmt.experience_format_id,
            content="経験記述本文テスト",
            mock_exam_id=mock.mock_exam_id,
            created_at=now,
            updated_at=now,
        )
        db.add(exp_ans)
        db.flush()

        # 6. peer_reviews
        review = PeerReview(
            experience_answer_id=exp_ans.experience_answer_id,
            mock_exam_id=mock.mock_exam_id,
            reviewer_user_id=1,
            is_correct=True,
            comment="具体的でよく書けています。",
            reviewed_at=now,
        )
        db.add(review)

        # 7. answer_logs.is_correct is nullable for pending reviews
        q = Question(
            grade=1,
            year=2023,
            number=1,
            text="テスト問題",
            question_type="short_answer",
        )
        db.add(q)
        db.flush()

        blank = Blank(
            question_id=q.question_id,
            label="イ",
            correct_answer="模範解答",
        )
        db.add(blank)
        db.flush()

        pending_log = AnswerLog(
            user_id=2,
            blank_id=blank.blank_id,
            answer="受験者の記述",
            is_correct=None,  # 採点待ち
            answered_at=now,
        )
        db.add(pending_log)
        db.commit()

        # 照合
        saved_log = db.scalar(
            select(AnswerLog).where(AnswerLog.answer_log_id == pending_log.answer_log_id)
        )
        assert saved_log.is_correct is None
        assert saved_log.answer == "受験者の記述"

        saved_review = db.scalar(
            select(PeerReview).where(PeerReview.peer_review_id == review.peer_review_id)
        )
        assert saved_review.is_correct is True
        assert saved_review.comment == "具体的でよく書けています。"
