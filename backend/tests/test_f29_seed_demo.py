"""F29（公開用のダミーデータ）の単体・統合テスト。

デモ手順とすべてダミーのデータ（過去問・利用者・会社ロゴ・キャラクター）が
整合性を持って正しく用意されることを検証する。
"""

from datetime import UTC, datetime
from pathlib import Path

from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from app.db.base import Base
from app.models import (
    Announcement,
    AnnouncementQuestion,
    AnswerLog,
    ExamDate,
    Field,
    KeyPoint,
    PeerReview,
    Subfield,
    User,
    UserExamDate,
)
from scripts.generate_dummy_assets import generate_assets
from scripts.seed_demo import has_data, seed


def test_seed_demo_populates_all_phase2_tables(tmp_path: Path):
    """seed_demo がフェーズ2の全テーブルに整合したダミーデータを投入できることを確認する。"""
    db_file = tmp_path / "test_demo.db"
    engine = create_engine(f"sqlite:///{db_file}")
    Base.metadata.create_all(engine)

    now = datetime.now(UTC)
    with Session(engine) as db:
        # 大分類・小分類を最低限準備（マイグレーション同等）
        f_doko = Field(field_id=1, name="土工", display_order=1)
        f_conc = Field(field_id=2, name="コンクリート工", display_order=2)
        f_qual = Field(field_id=3, name="品質管理", display_order=3)
        f_safe = Field(field_id=4, name="安全管理", display_order=4)
        f_plan = Field(field_id=5, name="施工計画", display_order=5)
        f_env = Field(field_id=6, name="環境保全・建設副産物", display_order=6)
        f_proc = Field(field_id=7, name="工程管理", display_order=7)
        f_form = Field(field_id=8, name="出来形管理", display_order=8)
        db.add_all([f_doko, f_conc, f_qual, f_safe, f_plan, f_env, f_proc, f_form])
        db.flush()

        # 小分類
        subfields = [
            Subfield(field_id=1, theme="土工", name="盛土", display_order=1),
            Subfield(field_id=1, theme="土工", name="圧密・排水工法", display_order=2),
            Subfield(field_id=2, theme="コンクリート工", name="養生", display_order=1),
            Subfield(field_id=2, theme="コンクリート工", name="暑中コンクリート", display_order=2),
            Subfield(field_id=3, theme="品質管理", name="ヒストグラム", display_order=1),
            Subfield(field_id=3, theme="品質管理", name="品質管理の基本的な用語", display_order=2),
            Subfield(field_id=4, theme="安全管理", name="墜落等による危険の防止", display_order=1),
            Subfield(field_id=5, theme="施工計画", name="施工計画の立案", display_order=1),
            Subfield(field_id=6, theme="環境保全", name="騒音・振動防止対策", display_order=1),
            Subfield(field_id=7, theme="工程管理", name="管きょ布設", display_order=1),
        ]
        db.add_all(subfields)
        db.commit()

        assert not has_data(db)

        # seed 実行
        counts = seed(db, now)

        # 各テーブルにデータが入ったか
        assert counts["users"] >= 6
        assert counts["questions"] >= 10
        assert counts["exam_dates"] >= 3
        assert counts["user_exam_dates"] >= 4
        assert counts["announcements"] >= 2
        assert counts["announcement_questions"] >= 2
        assert counts["announcement_checks"] >= 1
        assert counts["mock_exams"] >= 2
        assert counts["mock_exam_questions"] >= 3
        assert counts["experience_formats"] >= 2
        assert counts["experience_answers"] >= 1
        assert counts["peer_reviews"] >= 1
        assert counts["key_points"] >= 2

        # ユーザ状態の検証 (F19, F20)
        admin = db.scalar(select(User).where(User.login_id == "admin@example.com"))
        assert admin is not None
        assert admin.role == "admin"
        assert not admin.is_studying

        learner1 = db.scalar(select(User).where(User.login_id == "learner1@example.com"))
        assert learner1 is not None
        assert learner1.target_grade == "2"
        assert learner1.is_studying

        locked = db.scalar(select(User).where(User.login_id == "locked@example.com"))
        assert locked is not None
        assert locked.failed_login_count == 3
        assert locked.locked_at is not None

        deleted = db.scalar(select(User).where(User.login_id == "deleted@example.com"))
        assert deleted is not None
        assert deleted.deleted_at is not None

        # 試験日と選択試験日の検証 (F21, F22)
        exam_dates = list(db.scalars(select(ExamDate)))
        assert any(e.grade == "2" for e in exam_dates)
        assert any(e.grade == "1" for e in exam_dates)

        user_dates = list(
            db.scalars(select(UserExamDate).where(UserExamDate.user_id == learner1.user_id))
        )
        assert len(user_dates) == 1

        # 採点ポイントの検証 (F15, F34)
        kp_count = db.scalar(select(KeyPoint))
        assert kp_count is not None

        # 相互採点と採点待ちの検証 (F34)
        reviews = list(db.scalars(select(PeerReview)))
        assert len(reviews) >= 1
        assert reviews[0].is_correct is True

        pending_logs = list(db.scalars(select(AnswerLog).where(AnswerLog.is_correct.is_(None))))
        assert len(pending_logs) >= 1

        # お知らせ・マスコットの検証 (F26)
        ann = db.scalar(select(Announcement).where(Announcement.target_audience == "learners"))
        assert ann is not None
        assert "マスコット" in ann.content
        ann_qs = list(
            db.scalars(
                select(AnnouncementQuestion).where(
                    AnnouncementQuestion.announcement_id == ann.announcement_id
                )
            )
        )
        assert len(ann_qs) >= 1

        # 投入後は has_data が True になること
        assert has_data(db)


def test_generate_dummy_assets(tmp_path: Path):
    """ダミー画像アセットが正しく生成されることを確認する。"""
    results = generate_assets(tmp_path)
    assert len(results) >= 4

    for name, size in results.items():
        file_path = tmp_path / name
        assert file_path.exists()
        assert file_path.stat().st_size == size
        # PNG signature
        data = file_path.read_bytes()
        assert data.startswith(b"\x89PNG\r\n\x1a\n")
