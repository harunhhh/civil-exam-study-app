from datetime import date
from typing import ClassVar

from sqlalchemy import String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class ExamDate(Base):
    """試験日。画面には今日以降で一番近い試験日までの残り日数を出す（F13）。

    残り日数は日がたつと変わるので保存せず、その都度計算する。
    """

    __tablename__ = "exam_dates"

    exam_date_id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(100))
    exam_date: Mapped[date]
    # 対象級（"1", "2", 空＝両方・共通）(F21)
    grade: Mapped[str | None] = mapped_column(String(10), nullable=True)

    # 更新回数。編集画面を開いた時点の値と比べ、ほかの人が先に保存していたら上書きせず409にする。
    # 保存のたびに services 側で1増やす（version_id_generator=False）。SQLAlchemyは
    # UPDATE ... WHERE version = 読んだ値 で書くので、同時に保存したときも後の方は0行になり、検出できる
    version: Mapped[int] = mapped_column(default=1, server_default="1")
    __mapper_args__: ClassVar[dict] = {"version_id_col": version, "version_id_generator": False}
