from datetime import UTC, datetime
from typing import ClassVar

from sqlalchemy import (
    JSON,
    CheckConstraint,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Question(Base):
    """問題（大問）。小問（⑴ ⑵ …）は sub_questions、空欄（イ、ロ…）は blanks に分けて持つ。"""

    __tablename__ = "questions"
    __table_args__ = (
        # 同じPDFを2回取り込んでも、同じ問題が二重に登録されないようにする。
        # 削除済みの問題と同じ番号で登録したときは、新しい行を作らずその問題を復元するので、
        # 削除済みの行もこの制約の対象のままでよい
        UniqueConstraint("grade", "year", "number", name="uq_questions_grade_year_number"),
        CheckConstraint("grade IN (1, 2)", name="grade"),
        # 問題集の記号に合わせる（穴埋め、短文記述、誤りを正す、4択問題）。経験記述は対象外
        CheckConstraint(
            "question_type IN ('fill_in', 'short_answer', 'correction')",
            name="question_type",
        ),
        CheckConstraint(
            "classification_status IN ('unchecked', 'checked', 'needs_review')",
            name="classification_status",
        ),
        CheckConstraint(
            "exam_section IS NULL OR "
            "exam_section IN ('required', 'elective_1', 'elective_2', 'elective', 'original')",
            name="exam_section",
        ),
        # 小分類だけ決まって大分類が空、という状態を作らない
        CheckConstraint("subfield_id IS NULL OR field_id IS NOT NULL", name="subfield_needs_field"),
        # 小分類は、選んだ大分類に属するものだけを選べるようにする。
        # （大分類, 小分類）の組で subfields を指すので、別の大分類の小分類は入らない。
        # 小分類を使っている問題があれば、その小分類は消せない（RESTRICT）
        ForeignKeyConstraint(
            ["field_id", "subfield_id"],
            ["subfields.field_id", "subfields.subfield_id"],
            name="fk_questions_field_id_subfields",
            ondelete="RESTRICT",
        ),
    )

    question_id: Mapped[int] = mapped_column(primary_key=True)
    grade: Mapped[int]
    # 西暦の年度（例：2023）。和暦への変換は画面側で行う
    year: Mapped[int]
    # 大問の番号
    number: Mapped[int]
    # 大分類。「要確認」で分類を決めないまま登録できるよう空を許す。
    # 問題が残っている分類は消せないようにする（RESTRICT）
    field_id: Mapped[int | None] = mapped_column(
        ForeignKey("fields.field_id", ondelete="RESTRICT"), index=True
    )
    # 小分類。小分類がない大分類（出来形管理など）もあるので空を許す
    subfield_id: Mapped[int | None] = mapped_column(index=True)
    # 前文（指示の文）。小問がない問題は、空欄（{{イ}} の形）を含む問題文の全体を入れる
    text: Mapped[str] = mapped_column(Text)
    # 問題の形式。fill_in（穴埋め）／short_answer（記述）／correction（誤りを正す）／choice（4択問題）
    question_type: Mapped[str] = mapped_column(String(20), server_default="fill_in")
    # 分類の確認状態。unchecked（未確認）／checked（確認済み）／needs_review（要確認）。
    # 学習者への出題には関係しない（未確認の問題も出題する）
    classification_status: Mapped[str] = mapped_column(String(20), server_default="unchecked")
    # 分類に迷った理由など
    classification_note: Mapped[str | None] = mapped_column(Text)
    # 試験の区分。required（必須問題）／elective_1（選択問題(1)）／elective_2（選択問題(2)）／
    # elective（選択問題。(1)(2) の区別がない年度）。分からなければ空
    exam_section: Mapped[str | None] = mapped_column(String(20))
    # 元の PDF のファイル名とページ（例：dummy_second_questions_2kyu.pdf p.3）。誤りの報告を確かめるときに使う
    created_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC)
    )
    editor_state: Mapped[dict | None] = mapped_column(JSON)
    source: Mapped[str | None] = mapped_column(String(255))
    # 論理削除した日時（UTC）。空なら削除されていない。
    # 間違えて消しても復元できるよう行は残し、1年たったら完全に削除する
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    # 更新回数。編集画面を開いた時点の値と比べ、ほかの人が先に保存していたら上書きせず409にする。
    # 保存のたびに services 側で1増やす（version_id_generator=False）。SQLAlchemyは
    # UPDATE ... WHERE version = 読んだ値 で書くので、同時に保存したときも後の方は0行になり、検出できる
    version: Mapped[int] = mapped_column(default=1, server_default="1")
    __mapper_args__: ClassVar[dict] = {"version_id_col": version, "version_id_generator": False}
