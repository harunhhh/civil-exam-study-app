"""個別完全削除は管理者・論理削除済み・影響確認に限定し、バックアップは取らない。"""

from datetime import UTC, datetime

from conftest import login_as
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import AnswerLog, Blank, FirstExamQuestion, Question, User
from app.services import permanent_deletion
from scripts import backup_db

H = {"Origin": "http://testserver"}


def prepare(database_api, monkeypatch, *, kind="questions", deleted=True):
    client, engine = database_api
    login_as(client)
    with Session(engine) as db:
        now = datetime.now(UTC) if deleted else None
        if kind == "users":
            db.get(User, 2).deleted_at = now
        elif kind == "first-questions":
            db.add(
                FirstExamQuestion(
                    id=1,
                    grade=1,
                    year=2026,
                    number=1,
                    text="削除する問題",
                    choice_1="",
                    choice_2="",
                    choice_3="",
                    choice_4="",
                    correct_choice=1,
                    deleted_at=now,
                )
            )
        else:
            db.add(
                Question(
                    question_id=1, grade=2, year=2026, number=1, text="削除する問題", deleted_at=now
                )
            )
            db.flush()
            db.add(Blank(blank_id=1, question_id=1, label="イ", correct_answer="答え"))
            db.flush()
            db.add(
                AnswerLog(
                    user_id=2,
                    blank_id=1,
                    answer="答え",
                    is_correct=True,
                    answered_at=datetime.now(UTC),
                )
            )
        db.commit()
    backups = []
    # 1 件ずつの完全削除ではバックアップを取らない。取ろうとしたら記録して、テストで落とす。
    monkeypatch.setattr(backup_db, "take_backup", lambda *args: backups.append(True))
    return (
        client,
        engine,
        f"/api/admin/deleted-records/{kind}/{2 if kind == 'users' else 1}",
        backups,
    )


def test_deleted_question_cascades_only_after_confirmation_without_backup(
    database_api, monkeypatch
):
    client, engine, path, backups = prepare(database_api, monkeypatch)
    impact = client.get(path)
    assert impact.status_code == 200, impact.text
    assert {"label": "解答履歴", "count": 1} in impact.json()["related"]
    payload = {"fingerprint": impact.json()["fingerprint"], "confirmation": "完全削除"}
    assert (
        client.request("DELETE", path, json={**payload, "confirmation": ""}, headers=H).status_code
        == 422
    )
    assert not backups
    assert client.request("DELETE", path, json=payload, headers=H).status_code == 200
    assert not backups
    with Session(engine) as db:
        assert db.get(Question, 1) is None
        assert db.scalar(select(AnswerLog)) is None
        assert db.get(User, 2) is not None


def test_active_and_updated_records_are_not_deleted(database_api, monkeypatch):
    client, engine, path, backups = prepare(database_api, monkeypatch, deleted=False)
    assert client.get(path).status_code == 409
    with Session(engine) as db:
        db.get(Question, 1).deleted_at = datetime.now(UTC)
        db.commit()
    impact = client.get(path).json()
    with Session(engine) as db:
        db.get(Question, 1).version += 1
        db.commit()
    response = client.request(
        "DELETE",
        path,
        json={"fingerprint": impact["fingerprint"], "confirmation": "完全削除"},
        headers=H,
    )
    assert response.status_code == 409
    assert not backups


def test_first_exam_question_and_user_can_be_deleted_individually(database_api, monkeypatch):
    client, engine, path, backups = prepare(database_api, monkeypatch, kind="first-questions")
    impact = client.get(path).json()
    assert (
        client.request(
            "DELETE",
            path,
            json={"fingerprint": impact["fingerprint"], "confirmation": "完全削除"},
            headers=H,
        ).status_code
        == 200
    )
    with Session(engine) as db:
        assert db.get(FirstExamQuestion, 1) is None
        db.get(User, 2).deleted_at = datetime.now(UTC)
        db.commit()
    path = "/api/admin/deleted-records/users/2"
    impact = client.get(path).json()
    assert (
        client.request(
            "DELETE",
            path,
            json={"fingerprint": impact["fingerprint"], "confirmation": "完全削除"},
            headers=H,
        ).status_code
        == 200
    )
    assert not backups
    with Session(engine) as db:
        assert db.get(User, 2) is None
        assert db.get(User, 1) is not None


def test_learner_cannot_preview_or_delete(database_api, monkeypatch):
    client, _, path, backups = prepare(database_api, monkeypatch)
    impact = client.get(path).json()
    login_as(client, "learner")
    assert client.get(path).status_code == 403
    assert (
        client.request(
            "DELETE",
            path,
            json={"fingerprint": impact["fingerprint"], "confirmation": "完全削除"},
            headers=H,
        ).status_code
        == 403
    )
    assert not backups


def test_question_in_mock_is_blocked_without_deleting_references(database_api, monkeypatch):
    from app.models import MockExam, MockExamItem, MockExamSection

    client, engine, path, backups = prepare(database_api, monkeypatch)
    with Session(engine) as db:
        now = datetime.now(UTC)
        db.add(
            MockExam(
                mock_exam_id=1, title="参照中の模試", grade="2", created_at=now, updated_at=now
            )
        )
        db.flush()
        db.add(MockExamSection(mock_exam_id=1, section_key="main", time_limit_minutes=30))
        db.flush()
        db.add(MockExamItem(mock_exam_id=1, section_key="main", order_num=1, question_id=1))
        db.commit()
    impact = client.get(path).json()
    assert impact["blockers"]
    result = client.request(
        "DELETE",
        path,
        json={"fingerprint": impact["fingerprint"], "confirmation": "完全削除"},
        headers=H,
    )
    assert result.status_code == 409 and not backups
    with Session(engine) as db:
        assert db.get(Question, 1) is not None
        assert db.get(MockExamItem, (1, "main", 1)) is not None


def test_deleted_user_removes_own_attempt_but_preserves_mock(database_api, monkeypatch):
    from datetime import timedelta

    from app.models import MockExam, MockExamAttempt

    client, engine, path, backups = prepare(database_api, monkeypatch, kind="users")
    with Session(engine) as db:
        now = datetime.now(UTC)
        db.add(
            MockExam(
                mock_exam_id=1, title="保持する模試", grade="2", created_at=now, updated_at=now
            )
        )
        db.flush()
        db.add(
            MockExamAttempt(
                attempt_id="deleted-user-attempt",
                mock_exam_id=1,
                user_id=2,
                section_key="main",
                state={},
                answers={},
                started_at=now,
                expires_at=now + timedelta(hours=1),
            )
        )
        db.commit()
    impact = client.get(path).json()
    assert {"label": "模擬試験の受験記録", "count": 1} in impact["related"]
    response = client.request(
        "DELETE",
        path,
        json={"fingerprint": impact["fingerprint"], "confirmation": "完全削除"},
        headers=H,
    )
    assert response.status_code == 200, response.text
    assert not backups
    with Session(engine) as db:
        assert db.get(User, 2) is None and db.get(MockExamAttempt, "deleted-user-attempt") is None
        assert db.get(MockExam, 1) is not None


def test_actual_delete_creates_no_backup(tmp_path, monkeypatch):
    import sqlite3

    from sqlalchemy import create_engine

    from app.db.base import Base
    from app.db.sqlite_foreign_keys import enable_sqlite_foreign_keys
    from scripts import backup_bundle, backup_db

    root = tmp_path / "application"
    data = root / "data"
    data.mkdir(parents=True)
    (root / "sample.txt").write_text("バックアップ対象")
    database = data / "app.db"
    engine = create_engine(f"sqlite:///{database}")
    enable_sqlite_foreign_keys(engine)
    Base.metadata.create_all(engine)
    monkeypatch.setattr(backup_bundle.database_url, "DATA_DIR", data)
    monkeypatch.setattr(backup_db, "backup_dir", lambda: data / "backups")
    with Session(engine) as db:
        db.add(
            User(
                user_id=2,
                login_id="deleted@example.com",
                name="削除する利用者",
                role="learner",
                password_hash="test",
                deleted_at=datetime.now(UTC),
            )
        )
        db.commit()
        impact = permanent_deletion.preview(db, "users", 2, 1)
        result = permanent_deletion.permanently_delete(
            db, "users", 2, 1, impact["fingerprint"], "完全削除"
        )
        assert result == {"deleted": True} and db.get(User, 2) is None
    # 実際の DB で消しても、バックアップの保存先には何も作られない。
    assert not (data / "backups").exists()
    with sqlite3.connect(database.as_uri() + "?mode=ro", uri=True) as db:
        assert db.execute("SELECT COUNT(*) FROM users WHERE user_id=2").fetchone()[0] == 0
    engine.dispose()


def prepare_new_targets(database_api, monkeypatch):
    from datetime import timedelta

    from app.models import (
        Announcement,
        AnnouncementCheck,
        AnnouncementLearningRun,
        AnnouncementMockExam,
        AnnouncementRecipient,
        ExperienceAnswer,
        ExperienceFormat,
        MockExam,
        MockExamAttempt,
        MockExamItem,
        MockExamSection,
        MockQuestionFeedback,
        Report,
    )

    client, engine = database_api
    login_as(client)
    now = datetime.now(UTC)
    with Session(engine) as db:
        db.add(Question(question_id=1, grade=2, year=2026, number=1, text="保持する問題"))
        db.add(
            ExperienceFormat(
                experience_format_id=1,
                title="経験",
                grade="2",
                prompt_config="{}",
                created_at=now,
                updated_at=now,
            )
        )
        db.add_all(
            [
                MockExam(
                    mock_exam_id=i, title=f"模試{i}", grade="2", created_at=now, updated_at=now
                )
                for i in [1, 3]
            ]
        )
        db.flush()
        db.add(
            Announcement(
                announcement_id=1,
                title="削除済みのお知らせ",
                content="本文",
                created_at=now,
                deleted_at=now,
                mock_exam_id=1,
            )
        )
        db.flush()
        db.add(
            MockExam(
                mock_exam_id=2,
                title="配信用の写し",
                grade="2",
                created_at=now,
                updated_at=now,
                announcement_id=1,
                source_mock_exam_id=1,
            )
        )
        db.add(Report(report_id=1, user_id=2, question_id=1, content="修正報告", reported_at=now))
        db.add(Report(report_id=2, user_id=2, question_id=1, content="残す報告", reported_at=now))
        db.flush()
        db.add(AnnouncementMockExam(announcement_id=1, mock_exam_id=1, order_num=1))
        db.add(AnnouncementCheck(announcement_id=1, user_id=2, checked_at=now))
        db.add(
            AnnouncementRecipient(
                recipient_id=1, announcement_id=1, user_id=2, name="架空学習者", captured_at=now
            )
        )
        for i in [1, 2, 3]:
            db.add(MockExamSection(mock_exam_id=i, section_key="main", time_limit_minutes=30))
        db.flush()
        db.add(
            AnnouncementLearningRun(run_id="notice-run", recipient_id=1, started_at=now, answers={})
        )
        for i in [1, 2, 3]:
            db.add(MockExamItem(mock_exam_id=i, section_key="main", order_num=1, question_id=1))
            db.add(
                MockExamAttempt(
                    attempt_id=f"attempt-{i}",
                    mock_exam_id=i,
                    user_id=2,
                    section_key="main",
                    state={},
                    answers={},
                    started_at=now,
                    expires_at=now + timedelta(hours=1),
                )
            )
        db.flush()
        db.add(
            ExperienceAnswer(
                experience_answer_id=1,
                user_id=2,
                experience_format_id=1,
                content="残す本文",
                mock_exam_id=2,
                created_at=now,
                updated_at=now,
            )
        )
        db.add(
            MockQuestionFeedback(
                feedback_id=1,
                attempt_id="attempt-2",
                unit_index=0,
                reviewer_user_id=1,
                content={},
                reviewed_at=now,
            )
        )
        db.commit()
    backups = []
    # 1 件ずつの完全削除ではバックアップを取らない。取ろうとしたら記録して、テストで落とす。
    monkeypatch.setattr(backup_db, "take_backup", lambda *args: backups.append(True))
    return client, engine, backups


def delete_confirmed(client, kind, record_id):
    path = f"/api/admin/deleted-records/{kind}/{record_id}"
    response = client.get(path)
    assert response.status_code == 200, response.text
    impact = response.json()
    result = client.request(
        "DELETE", path, json={"fingerprint": impact["fingerprint"], "confirmation": True}, headers=H
    )
    assert result.status_code == 200, result.text
    return impact


def test_deleted_notice_removes_only_its_delivery_data(database_api, monkeypatch):
    from app.models import Announcement, AnnouncementLearningRun, MockExam, MockExamAttempt

    client, engine, backups = prepare_new_targets(database_api, monkeypatch)
    impact = delete_confirmed(client, "announcements", 1)
    assert not impact["blockers"] and not backups
    with Session(engine) as db:
        assert db.get(Announcement, 1) is None
        assert db.get(AnnouncementLearningRun, "notice-run") is None
        assert db.get(MockExam, 2) is None
        assert db.get(MockExamAttempt, "attempt-2") is None
        assert db.get(MockExam, 1) is not None and db.get(MockExam, 3) is not None
        assert db.get(Question, 1) is not None and db.get(User, 2) is not None
        assert db.connection().exec_driver_sql("PRAGMA foreign_key_check").all() == []


def test_mock_removes_copies_attempts_and_feedback_but_keeps_source_data(database_api, monkeypatch):
    from app.models import (
        Announcement,
        AnnouncementMockExam,
        ExperienceAnswer,
        MockExam,
        MockExamAttempt,
        MockExamItem,
        MockQuestionFeedback,
    )

    client, engine, backups = prepare_new_targets(database_api, monkeypatch)
    impact = delete_confirmed(client, "mock-exams", 1)
    assert {"label": "模擬試験の出題設定", "count": 2} in impact["related"]
    assert {"label": "模擬試験（配信用の写しを含む）", "count": 2} in impact["related"]
    assert {"label": "経験記述の解答", "count": 1} in impact["retained"]
    assert not backups
    with Session(engine) as db:
        assert db.get(MockExam, 1) is None and db.get(MockExam, 2) is None
        assert db.get(MockExam, 3) is not None
        assert db.get(MockExamAttempt, "attempt-3") is not None
        assert db.get(MockExamItem, (3, "main", 1)) is not None
        assert db.get(MockExamAttempt, "attempt-2") is None
        assert db.get(MockQuestionFeedback, 1) is None
        assert db.get(Announcement, 1).mock_exam_id is None
        assert db.get(AnnouncementMockExam, (1, 1)) is None
        assert db.get(ExperienceAnswer, 1).content == "残す本文"
        assert db.get(ExperienceAnswer, 1).mock_exam_id is None
        assert db.get(Question, 1) is not None and db.get(User, 2) is not None
        assert db.connection().exec_driver_sql("PRAGMA foreign_key_check").all() == []


def test_report_delete_keeps_question_user_and_other_reports(database_api, monkeypatch):
    from app.models import Report

    client, engine, backups = prepare_new_targets(database_api, monkeypatch)
    delete_confirmed(client, "reports", 1)
    assert not backups
    with Session(engine) as db:
        assert db.get(Report, 1) is None and db.get(Report, 2) is not None
        assert db.get(Question, 1) is not None and db.get(User, 2) is not None


def test_related_content_change_requires_new_preview(database_api, monkeypatch):
    from app.models import MockQuestionFeedback

    client, engine, backups = prepare_new_targets(database_api, monkeypatch)
    path = "/api/admin/deleted-records/mock-exams/1"
    impact = client.get(path).json()
    with Session(engine) as db:
        db.get(MockQuestionFeedback, 1).comment = "確認後の更新"
        db.commit()
    response = client.request(
        "DELETE", path, json={"fingerprint": impact["fingerprint"], "confirmation": True}, headers=H
    )
    assert response.status_code == 409 and not backups


def test_new_targets_reject_false_confirmation_and_learner(database_api, monkeypatch):
    client, _, backups = prepare_new_targets(database_api, monkeypatch)
    for kind in ["announcements", "mock-exams", "reports"]:
        path = f"/api/admin/deleted-records/{kind}/1"
        impact = client.get(path).json()
        for confirmation in [False, ""]:
            response = client.request(
                "DELETE",
                path,
                json={"fingerprint": impact["fingerprint"], "confirmation": confirmation},
                headers=H,
            )
            assert response.status_code == 422
    login_as(client, "learner")
    for kind in ["announcements", "mock-exams", "reports"]:
        path = f"/api/admin/deleted-records/{kind}/1"
        assert client.get(path).status_code == 403
        assert (
            client.request(
                "DELETE", path, json={"fingerprint": "0" * 64, "confirmation": True}, headers=H
            ).status_code
            == 403
        )
    assert not backups


def test_new_target_untrusted_origin_preserves_records(database_api, monkeypatch):
    from app.models import Announcement, MockExam, MockExamAttempt, Report

    client, engine, backups = prepare_new_targets(database_api, monkeypatch)
    for kind in ["announcements", "mock-exams", "reports"]:
        path = f"/api/admin/deleted-records/{kind}/1"
        payload = {"fingerprint": client.get(path).json()["fingerprint"], "confirmation": True}
        assert (
            client.request(
                "DELETE", path, json=payload, headers={"Origin": "https://untrusted.invalid"}
            ).status_code
            == 403
        )
    assert not backups
    with Session(engine) as db:
        assert db.get(Announcement, 1) is not None
        assert db.get(MockExam, 1) is not None and db.get(MockExam, 2) is not None
        assert db.get(MockExamAttempt, "attempt-2") is not None
        assert db.get(Report, 1) is not None


def test_active_announcement_requires_normal_delete_first(database_api, monkeypatch):
    from app.models import Announcement

    client, engine, backups = prepare_new_targets(database_api, monkeypatch)
    with Session(engine) as db:
        db.get(Announcement, 1).deleted_at = None
        db.commit()
    assert client.get("/api/admin/deleted-records/announcements/1").status_code == 409
    assert not backups
