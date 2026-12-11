from sqlalchemy import CheckConstraint, ForeignKey, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class QuestionImage(Base):
    """問題の図（表・グラフなど）。1つの問題に何枚でも持てる。

    画像そのものは DB に入れず、data/ 以下のファイルの場所を持つ。
    並び順の列は持たず、登録した順（ID の順）に見せる。
    """

    __tablename__ = "question_images"
    __table_args__ = (
        # 同じ問題に同じファイルを2回つながない
        UniqueConstraint(
            "question_id",
            "image_path",
            "sub_question_number",
            name="uq_question_images_question_id_image_path",
        ),
        # 同じ問題に「図1」を2つ作らない（ラベルが空の図はいくつでもよい）
        UniqueConstraint(
            "question_id",
            "label",
            "sub_question_number",
            name="uq_question_images_question_id_label",
        ),
        CheckConstraint("sub_question_number BETWEEN 0 AND 50", name="image_sub_number"),
    )

    question_image_id: Mapped[int] = mapped_column(primary_key=True)
    # 問題を完全削除したら図の行も消す。問題の論理削除では残る（問題と一緒に見えなくなる）
    question_id: Mapped[int] = mapped_column(
        ForeignKey("questions.question_id", ondelete="CASCADE")
    )
    sub_question_number: Mapped[int] = mapped_column(default=0, server_default="0")
    # 画面に出す名前（例：図1、表-1）。なければ空
    label: Mapped[str | None] = mapped_column(String(20))
    # 画像ファイルの場所（data/ からの相対パス。例：images/R5_1級_問題4_図1.png）
    image_path: Mapped[str] = mapped_column(String(255))
