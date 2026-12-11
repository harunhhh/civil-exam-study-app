"""デモ用のサンプルデータを DB に入れる (F29)。

社外発表やデモを動かせるようにするためのもの。
中身はすべて自作のダミーで、本物の過去問・利用者の個人情報・社内素材は使わない。

backend/ で次のように実行する。

    python -m scripts.seed_demo
    python -m scripts.seed_demo --with-assets  # ダミー画像アセットも同時に配置

- 先に `alembic upgrade head` と同じ処理で DB を最新の形にしてから入れる
  （大分類8つと小分類は、このときマイグレーションが入れる。ここでは作らない）
- すでにユーザか問題が入っている DB には入れない（本物のデータを壊さないため）
- やり直すときは data/app.db を消してから、もう一度実行する

ログインに使うメールアドレスとパスワードは、実行後に表示する。
パスワードはデモ用の決まった値なので、本番の DB では絶対に使わない。
"""

import argparse
import json
import sys
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.passwords import hash_password
from app.db.database_url import get_database_url
from app.db.session import get_engine
from app.models import (
    AltAnswer,
    Announcement,
    AnnouncementCheck,
    AnnouncementQuestion,
    AnswerLog,
    Blank,
    Choice,
    ExamDate,
    ExperienceAnswer,
    ExperienceFormat,
    Explanation,
    Field,
    KeyPoint,
    MockExam,
    MockExamQuestion,
    PeerReview,
    Question,
    Report,
    Subfield,
    SubQuestion,
    User,
    UserExamDate,
)

DEMO_PASSWORD = "demo-pass-1234"
ALEMBIC_INI = Path(__file__).resolve().parents[1] / "alembic.ini"


@dataclass
class DemoUser:
    email: str
    name: str
    role: str
    target_grade: str | None = None
    is_studying: bool = True
    deleted: bool = False
    failed_login_count: int = 0
    locked: bool = False


# デモ用ユーザ定義 (F19, F20)
USERS = [
    DemoUser(
        "admin@example.com", "（ダミー）管理 太郎", "admin", target_grade=None, is_studying=False
    ),
    DemoUser(
        "learner1@example.com", "（ダミー）学習 一郎", "learner", target_grade="2", is_studying=True
    ),
    DemoUser(
        "learner2@example.com", "（ダミー）学習 二郎", "learner", target_grade="1", is_studying=True
    ),
    DemoUser(
        "learner3@example.com",
        "（ダミー）学習 三子",
        "learner",
        target_grade="both",
        is_studying=False,
    ),
    # F19 ログインロック確認用ユーザ（3回失敗でロック状態）
    DemoUser(
        "locked@example.com",
        "（ダミー）ロック 四郎",
        "learner",
        target_grade="2",
        is_studying=True,
        failed_login_count=3,
        locked=True,
    ),
    # 削除済みユーザ。A02 の「削除済みの一覧と復元」確認用。ログイン不可
    DemoUser(
        "deleted@example.com",
        "（ダミー）削除 済子",
        "learner",
        target_grade=None,
        is_studying=False,
        deleted=True,
    ),
]

LEAD = "（ダミー）次の文章の{labels}に当てはまる適切な語句を答えなさい。"


@dataclass
class DemoBlank:
    label: str
    answer: str
    choices: list[str] | None = None  # None なら記入式
    alt_answers: list[str] = field(default_factory=list)
    explanations: list[str] = field(default_factory=list)  # 古い順。最後が今の解説
    key_points: list[str] = field(default_factory=list)  # 採点ポイント


@dataclass
class DemoSub:
    """小問（⑴ ⑵ …）。文の中の空欄は {{イ}} の形で書く。"""

    text: str
    blanks: list[DemoBlank]


@dataclass
class DemoQuestion:
    grade: int
    year: int
    number: int
    field_name: str  # マイグレーションで入る大分類の名前
    subfield_name: str | None  # その大分類の小分類の名前
    subs: list[DemoSub]
    status: str = "checked"  # 分類の確認状態
    note: str | None = None  # 分類に迷った理由
    deleted: bool = False


# 問題文はすべて自作のダミー。既存テストとの互換性を保つため問題構成（2級6問、1級3問、要確認1問、削除済1問）を維持
QUESTIONS = [
    DemoQuestion(
        2,
        2023,
        2,
        "土工",
        "盛土",
        [
            DemoSub(
                "（ダミー）盛土の締固めでは、{{イ}}を管理する。",
                [
                    DemoBlank(
                        "イ",
                        "含水比",
                        ["含水比", "粒度", "強度", "密度"],
                        explanations=[
                            "（ダミー）解説の1版目。",
                            "（ダミー）締固めの管理に使う値。",
                        ],
                        key_points=["締固め管理における含水比の重要性"],
                    ),
                ],
            ),
            DemoSub(
                "（ダミー）締固めには{{ロ}}を使い、表面に{{ハ}}をつけて雨水を流す。",
                [
                    DemoBlank("ロ", "ローラー", ["ローラー", "ブルドーザー", "クレーン", "ポンプ"]),
                    DemoBlank("ハ", "勾配", alt_answers=["横断勾配"]),
                ],
            ),
        ],
    ),
    DemoQuestion(
        2,
        2023,
        3,
        "コンクリート工",
        "養生",
        [
            DemoSub(
                "（ダミー）コンクリートの打込み後は、{{イ}}を行い、表面の乾燥を防ぐ。",
                [
                    DemoBlank(
                        "イ",
                        "養生",
                        alt_answers=["湿潤養生"],
                        explanations=["（ダミー）打込み後に行う作業。"],
                    ),
                ],
            ),
            DemoSub(
                "（ダミー）気温が低いときは、{{ロ}}コンクリートとして扱う。",
                [
                    DemoBlank("ロ", "寒中", ["寒中", "暑中", "マス", "水中"]),
                ],
            ),
        ],
    ),
    DemoQuestion(
        2,
        2022,
        2,
        "品質管理",
        "ヒストグラム",
        [
            DemoSub(
                "（ダミー）品質のばらつきは、{{イ}}を使って確認する。",
                [
                    DemoBlank(
                        "イ",
                        "ヒストグラム",
                        ["ヒストグラム", "ガントチャート", "ネットワーク", "フロー"],
                    ),
                ],
            ),
        ],
    ),
    DemoQuestion(
        2,
        2022,
        3,
        "安全管理",
        "墜落等による危険の防止",
        [
            DemoSub(
                "（ダミー）高さ{{イ}}m以上の作業床の端には、手すりを設ける。",
                [
                    DemoBlank("イ", "2", alt_answers=["２"]),
                ],
            ),
        ],
    ),
    DemoQuestion(
        2,
        2021,
        2,
        "施工計画",
        "施工計画の立案",
        [
            DemoSub(
                "（ダミー）施工計画では、まず{{イ}}を調べてから工法を決める。",
                [
                    DemoBlank(
                        "イ",
                        "現場条件",
                        alt_answers=["現地条件"],
                        explanations=["（ダミー）計画の前に確かめること。"],
                    ),
                ],
            ),
        ],
    ),
    DemoQuestion(
        2,
        2021,
        3,
        "環境保全・建設副産物",
        "騒音・振動防止対策",
        [
            DemoSub(
                "（ダミー）騒音を抑えるため、{{イ}}型の建設機械を使う。",
                [
                    DemoBlank("イ", "低騒音", ["低騒音", "大型", "高速", "旧"]),
                ],
            ),
        ],
    ),
    DemoQuestion(
        1,
        2023,
        2,
        "土工",
        "圧密・排水工法",
        [
            DemoSub(
                "（ダミー）軟弱地盤では、地盤の水を抜いて{{イ}}を早める。",
                [
                    DemoBlank("イ", "圧密", ["圧密", "膨張", "凍結", "風化"]),
                ],
            ),
            DemoSub(
                "（ダミー）水を抜くための材料を、地盤に{{ロ}}方向に入れる。",
                [
                    DemoBlank("ロ", "鉛直", alt_answers=["垂直"]),
                ],
            ),
        ],
    ),
    DemoQuestion(
        1,
        2023,
        3,
        "コンクリート工",
        "暑中コンクリート",
        [
            DemoSub(
                "（ダミー）暑い時期は、{{イ}}を抑えるため、打込みの温度に注意する。",
                [
                    DemoBlank(
                        "イ",
                        "ひび割れ",
                        alt_answers=["ひびわれ", "クラック"],
                        explanations=["（ダミー）温度が高いと起きやすい不具合。"],
                        key_points=["温度応力によるひび割れの防止対策"],
                    ),
                ],
            ),
        ],
    ),
    DemoQuestion(
        1,
        2022,
        2,
        "工程管理",
        "管きょ布設",
        [
            DemoSub(
                "（ダミー）作業の順序と関係を表す工程表を{{イ}}式工程表という。",
                [
                    DemoBlank(
                        "イ", "ネットワーク", ["ネットワーク", "バーチャート", "曲線", "斜線"]
                    ),
                ],
            ),
        ],
    ),
    # 分類が「要確認」の問題。A03 で分類の状態を絞り込む確認用
    DemoQuestion(
        1,
        2022,
        3,
        "安全管理",
        None,
        [
            DemoSub(
                "（ダミー）作業前に危険を予想して話し合う活動を{{イ}}活動という。",
                [
                    DemoBlank("イ", "KY", alt_answers=["ＫＹ", "危険予知"]),
                ],
            ),
        ],
        status="needs_review",
        note="（ダミー）安全管理か施工計画か迷った",
    ),
    # 削除済みの問題。A03 の「削除済みの一覧と復元」確認用。出題されない
    DemoQuestion(
        2,
        2020,
        2,
        "出来形管理",
        None,
        [
            DemoSub("（ダミー）削除済みの問題。{{イ}}", [DemoBlank("イ", "ダミー")]),
        ],
        status="unchecked",
        deleted=True,
    ),
]


def has_data(db: Session) -> bool:
    return bool(
        db.scalar(select(func.count()).select_from(User))
        or db.scalar(select(func.count()).select_from(Question))
    )


def seed(db: Session, now: datetime) -> dict[str, int]:
    """ダミーのデータを入れて、テーブルごとの件数を返す。"""
    password_hash = hash_password(DEMO_PASSWORD)
    users: dict[str, User] = {}
    for u in USERS:
        user = User(
            login_id=u.email,
            name=u.name,
            role=u.role,
            password_hash=password_hash,
            target_grade=u.target_grade,
            is_studying=u.is_studying,
            failed_login_count=u.failed_login_count,
            locked_at=now - timedelta(hours=1) if u.locked else None,
            deleted_at=now - timedelta(days=10) if u.deleted else None,
        )
        db.add(user)
        users[u.email] = user
    db.flush()  # ここで ID が決まる

    fields = {f.name: f for f in db.scalars(select(Field))}
    subfields = {(s.field_id, s.name): s for s in db.scalars(select(Subfield))}
    admin = users["admin@example.com"]

    # (空欄, 元のデータ, 削除済みの問題か)
    blanks: list[tuple[Blank, DemoBlank, bool]] = []
    question_map: dict[tuple[int, int, int], Question] = {}

    for q in QUESTIONS:
        field_row = fields[q.field_name]
        subfield = subfields[(field_row.field_id, q.subfield_name)] if q.subfield_name else None
        labels = "・".join(f"（{b.label}）" for s in q.subs for b in s.blanks)

        question = Question(
            grade=q.grade,
            year=q.year,
            number=q.number,
            field_id=field_row.field_id,
            subfield_id=subfield.subfield_id if subfield else None,
            text=LEAD.format(labels=labels),
            question_type="fill_in",
            classification_status=q.status,
            classification_note=q.note,
            deleted_at=now - timedelta(days=5) if q.deleted else None,
        )
        db.add(question)
        db.flush()
        question_map[(q.grade, q.year, q.number)] = question

        for number, s in enumerate(q.subs, start=1):
            sub = SubQuestion(question_id=question.question_id, number=number, text=s.text)
            db.add(sub)
            db.flush()
            for b in s.blanks:
                blank = Blank(
                    question_id=question.question_id,
                    sub_question_id=sub.sub_question_id,
                    label=b.label,
                    correct_answer=b.answer,
                )
                db.add(blank)
                db.flush()
                blanks.append((blank, b, q.deleted))
                db.add_all(Choice(blank_id=blank.blank_id, text=t) for t in b.choices or [])
                db.add_all(AltAnswer(blank_id=blank.blank_id, text=t) for t in b.alt_answers)
                # 採点ポイント (KeyPoint)
                for order, kp in enumerate(b.key_points, start=1):
                    db.add(
                        KeyPoint(
                            blank_id=blank.blank_id,
                            display_order=order,
                            text=kp,
                        )
                    )
                # 解説
                for days_ago, body in zip(
                    range(len(b.explanations), 0, -1), b.explanations, strict=True
                ):
                    db.add(
                        Explanation(
                            blank_id=blank.blank_id,
                            body=body,
                            updated_by=admin.user_id,
                            updated_at=now - timedelta(days=days_ago),
                        )
                    )

    # 試験日 (ExamDate) (F21)
    today = now.date()
    exam2 = ExamDate(
        name="（ダミー）2級 第二次検定",
        grade="2",
        exam_date=today + timedelta(days=40),
    )
    exam1 = ExamDate(
        name="（ダミー）1級 第二次検定",
        grade="1",
        exam_date=today + timedelta(days=70),
    )
    exam_past = ExamDate(
        name="（ダミー）前回の試験",
        grade=None,
        exam_date=date(today.year - 1, 10, 1),
    )
    db.add_all([exam2, exam1, exam_past])
    db.flush()

    # 学習者が選んだ試験日 (UserExamDate) (F21・F22)
    learner1 = users["learner1@example.com"]
    learner2 = users["learner2@example.com"]
    learner3 = users["learner3@example.com"]
    db.add_all(
        [
            UserExamDate(
                user_id=learner1.user_id,
                exam_date_id=exam2.exam_date_id,
                created_at=now - timedelta(days=20),
            ),
            UserExamDate(
                user_id=learner2.user_id,
                exam_date_id=exam1.exam_date_id,
                created_at=now - timedelta(days=20),
            ),
            UserExamDate(
                user_id=learner3.user_id,
                exam_date_id=exam2.exam_date_id,
                created_at=now - timedelta(days=20),
            ),
            UserExamDate(
                user_id=learner3.user_id,
                exam_date_id=exam1.exam_date_id,
                created_at=now - timedelta(days=20),
            ),
        ]
    )

    # 経験記述フォーマット (ExperienceFormat) (F35)
    exp_format_2 = ExperienceFormat(
        title="（ダミー）2級 施工体験記述",
        grade="2",
        prompt_config=json.dumps(
            {
                "title": "工事概要及び施工上の安全管理",
                "sections": [
                    {"name": "工事概要", "fields": ["工事名", "発注者名", "工事場所", "工期"]},
                    {"name": "現場状況と課題", "fields": ["現場状況の把握", "安全管理上の課題"]},
                    {"name": "具体的措置", "fields": ["講じた措置", "留意した事項"]},
                ],
            },
            ensure_ascii=False,
        ),
        is_active=True,
        created_at=now - timedelta(days=30),
        updated_at=now - timedelta(days=30),
    )
    exp_format_1 = ExperienceFormat(
        title="（ダミー）1級 施工体験記述",
        grade="1",
        prompt_config=json.dumps(
            {
                "title": "品質管理及び工程管理の総合的対策",
                "sections": [
                    {"name": "工事概要", "fields": ["工事名", "工期", "請負代金"]},
                    {"name": "品質管理", "fields": ["管理項目", "管理値", "測定方法"]},
                    {"name": "工程短縮対策", "fields": ["工程上の制約", "実施した対策内容"]},
                ],
            },
            ensure_ascii=False,
        ),
        is_active=True,
        created_at=now - timedelta(days=30),
        updated_at=now - timedelta(days=30),
    )
    db.add_all([exp_format_2, exp_format_1])
    db.flush()

    # 経験記述の解答 (ExperienceAnswer) (F35)
    exp_ans1 = ExperienceAnswer(
        user_id=learner1.user_id,
        experience_format_id=exp_format_2.experience_format_id,
        content="（ダミー）工事名：市道改良工事。安全管理：クレーン旋回範囲への立入禁止措置を講じた。",
        created_at=now - timedelta(days=5),
        updated_at=now - timedelta(days=5),
    )
    db.add(exp_ans1)
    db.flush()

    # 模擬試験 (MockExam) (F31)
    mock2 = MockExam(
        title="（ダミー）第1回 2級第二次 模擬試験",
        grade="2",
        time_limit_minutes=60,
        reviewer_user_id=admin.user_id,
        is_published=True,
        created_at=now - timedelta(days=14),
        updated_at=now - timedelta(days=14),
    )
    mock1 = MockExam(
        title="（ダミー）第1回 1級第二次 模擬試験",
        grade="1",
        time_limit_minutes=90,
        reviewer_user_id=admin.user_id,
        is_published=True,
        created_at=now - timedelta(days=14),
        updated_at=now - timedelta(days=14),
    )
    db.add_all([mock2, mock1])
    db.flush()

    # 模擬試験の問題構成 (MockExamQuestion) (F31)
    # 2級問題 (2023 No.2, No.3, 2022 No.2) を紐付け
    q_2_23_2 = question_map.get((2, 2023, 2))
    q_2_23_3 = question_map.get((2, 2023, 3))
    q_2_22_2 = question_map.get((2, 2022, 2))
    order = 1
    for q in [q_2_23_2, q_2_23_3, q_2_22_2]:
        if q:
            db.add(
                MockExamQuestion(
                    mock_exam_id=mock2.mock_exam_id, question_id=q.question_id, order_num=order
                )
            )
            order += 1

    # お知らせ (Announcement) (F26)
    ann1 = Announcement(
        title="（ダミー）第1回 模擬試験のお知らせ",
        content="（ダミー）マスコットからのお知らせ：第1回模擬試験を公開しました。各自時間を作って挑戦しましょう！",
        target_audience="all",
        created_by_user_id=admin.user_id,
        created_at=now - timedelta(days=3),
        expires_at=now + timedelta(days=30),
    )
    ann2 = Announcement(
        title="（ダミー）おすすめ復習問題（土工・コンクリート工）",
        content="（ダミー）マスコットです！土工とコンクリート工の重要問題をピックアップしました。リンクからすぐに解けます！",
        target_audience="learners",
        created_by_user_id=admin.user_id,
        created_at=now - timedelta(days=1),
        expires_at=now + timedelta(days=14),
    )
    db.add_all([ann1, ann2])
    db.flush()

    # お知らせのリンク問題 (AnnouncementQuestion) (F26)
    if q_2_23_2:
        db.add(
            AnnouncementQuestion(
                announcement_id=ann2.announcement_id, question_id=q_2_23_2.question_id, order_num=1
            )
        )
    if q_2_23_3:
        db.add(
            AnnouncementQuestion(
                announcement_id=ann2.announcement_id, question_id=q_2_23_3.question_id, order_num=2
            )
        )

    # お知らせチェックマーク (AnnouncementCheck) (F26)
    db.add(
        AnnouncementCheck(
            announcement_id=ann1.announcement_id,
            user_id=learner1.user_id,
            checked_at=now - timedelta(days=2),
            check_method="manual",
        )
    )

    # 解答履歴 (AnswerLog)
    active_blanks = [(blank, b) for blank, b, deleted in blanks if not deleted]
    for email, miss_every in [("learner1@example.com", 3), ("learner2@example.com", 2)]:
        u = users[email]
        for i, (blank, b) in enumerate(active_blanks):
            correct = (i + 1) % miss_every != 0
            db.add(
                AnswerLog(
                    user_id=u.user_id,
                    blank_id=blank.blank_id,
                    answer=b.answer if correct else "（ダミー）まちがい",
                    is_correct=correct,
                    answered_at=now - timedelta(days=len(active_blanks) - i, hours=1),
                )
            )

    # 模擬試験に対する相互採点 (F34)
    # learner1 の回答 -> 管理者による採点済み
    if active_blanks:
        sample_blank, _ = active_blanks[0]
        reviewed_log = AnswerLog(
            user_id=learner1.user_id,
            blank_id=sample_blank.blank_id,
            answer="（ダミー学習者記述）含水比を適正に保つ。",
            is_correct=True,
            answered_at=now - timedelta(days=2),
        )
        db.add(reviewed_log)
        db.flush()

        db.add(
            PeerReview(
                answer_log_id=reviewed_log.answer_log_id,
                mock_exam_id=mock2.mock_exam_id,
                reviewer_user_id=admin.user_id,
                is_correct=True,
                comment="（ダミー採点コメント）要点が的確に書けています。",
                reviewed_at=now - timedelta(days=1),
            )
        )

        # learner2 の回答 -> 採点待ち（is_correct=None）
        pending_log = AnswerLog(
            user_id=learner2.user_id,
            blank_id=sample_blank.blank_id,
            answer="（ダミー学習者記述）締め固め度を測定する。",
            is_correct=None,  # 採点待ち
            answered_at=now - timedelta(hours=3),
        )
        db.add(pending_log)

    # 不具合・修正報告 (Report)
    first_question_id = blanks[0][0].question_id
    db.add_all(
        [
            Report(
                user_id=learner1.user_id,
                question_id=first_question_id,
                content="（ダミー）選択肢の表記が気になります。",
                reported_at=now - timedelta(days=2),
            ),
            Report(
                user_id=learner1.user_id,
                question_id=first_question_id,
                content="（ダミー）対応済みの報告。",
                status="resolved",
                reported_at=now - timedelta(days=7),
            ),
        ]
    )

    db.commit()

    models = [
        User,
        Question,
        SubQuestion,
        Blank,
        Choice,
        AltAnswer,
        Explanation,
        KeyPoint,
        AnswerLog,
        ExamDate,
        UserExamDate,
        Announcement,
        AnnouncementQuestion,
        AnnouncementCheck,
        MockExam,
        MockExamQuestion,
        ExperienceFormat,
        ExperienceAnswer,
        PeerReview,
        Report,
    ]
    return {m.__tablename__: db.scalar(select(func.count()).select_from(m)) for m in models}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="デモ用サンプルデータを投入する (F29)")
    parser.add_argument(
        "--with-assets",
        action="store_true",
        help="公開・デモ用のダミー画像アセット (ロゴ・キャラクター) も同時に配置する",
    )
    args = parser.parse_args(argv)

    if settings.environment == "production":
        # DB の形の更新より先に止める。本番の DB には何もしない
        print(
            "本番の設定（SHIKAKU_ENVIRONMENT=production）では、サンプルデータを入れません。",
            file=sys.stderr,
        )
        return 1

    print(f"DB: {get_database_url()}")
    command.upgrade(Config(str(ALEMBIC_INI)), "head")

    with Session(get_engine()) as db:
        if has_data(db):
            print(
                "この DB にはすでにユーザか問題が入っているので、サンプルデータは入れません。\n"
                "やり直すときは data/app.db を消してから、もう一度実行してください。",
                file=sys.stderr,
            )
            return 1
        counts = seed(db, datetime.now(UTC))

    print("サンプルデータを入れました: " + "、".join(f"{k} {v}件" for k, v in counts.items()))

    if args.with_assets:
        from scripts.generate_dummy_assets import generate_assets

        base_dir = Path(__file__).resolve().parents[2]
        assets_dir = base_dir / "frontend" / "public" / "private-assets"
        print(f"\nダミー画像アセットを配置します: {assets_dir}")
        created = generate_assets(assets_dir)
        for name in created:
            print(f"  作成: {name}")

    # パスワードは画面に出さない（backend/README.md の「デモ用のサンプルデータ」に書いてある）
    print(
        "\nログイン（パスワードは backend/README.md の「デモ用のサンプルデータ」を見る。デモ専用）"
    )
    for u in USERS:
        notes = []
        if u.deleted:
            notes.append("削除済み。ログイン不可")
        if u.locked:
            notes.append("ロック中。管理者の解除が必要")
        if u.target_grade:
            notes.append(f"目標: {u.target_grade}級")
        if u.is_studying:
            notes.append("学習中")
        note_str = f" （{', '.join(notes)}）" if notes else ""
        print(f"  {u.role:8} {u.email}{note_str}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
