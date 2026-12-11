from datetime import datetime
from typing import ClassVar

from sqlalchemy import Boolean, CheckConstraint, DateTime, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class User(Base):
    """ユーザ（学習者・管理者）。"""

    __tablename__ = "users"
    __table_args__ = (
        # 権限に決まった2つ以外の値が入らないようにする
        CheckConstraint("role IN ('learner', 'admin')", name="role"),
    )

    # 内部専用の番号。メールアドレスが変わっても参照先が変わらないよう、ログインIDとは分ける
    user_id: Mapped[int] = mapped_column(primary_key=True)
    # メールアドレス。保存前に小文字にそろえる（そろえる処理は services 側）。
    # 削除済みのユーザと同じアドレスで登録したときは、新しい行を作らずそのユーザを
    # 復元するので、削除済みの行も一意制約の対象のままでよい
    login_id: Mapped[str] = mapped_column(String(255), unique=True)
    name: Mapped[str] = mapped_column(String(100))
    role: Mapped[str] = mapped_column(String(20))
    password_hash: Mapped[str] = mapped_column(String(255))
    # 論理削除した日時（UTC）。空なら削除されていない。削除済みのユーザはログインできない。
    # 間違えて消しても復元できるよう行は残し、1年たったら完全に削除する
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    # 受ける級（1級・2級・両方・空）(F20)
    target_grade: Mapped[str | None] = mapped_column(String(10), nullable=True)
    # 学習中かどうか（試験を受けることが決まっている人）(F20)
    is_studying: Mapped[bool] = mapped_column(Boolean, default=True, server_default="1")
    # 連続ログイン失敗回数（3回でアカウントロック）(F19)
    failed_login_count: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    # ロックされた日時。空ならロックされていない(F19)
    locked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    # 更新回数。編集画面を開いた時点の値と比べ、ほかの人が先に保存していたら上書きせず409にする。
    # 保存のたびに services 側で1増やす（version_id_generator=False）。SQLAlchemyは
    # UPDATE ... WHERE version = 読んだ値 で書くので、同時に保存したときも後の方は0行になり、検出できる
    version: Mapped[int] = mapped_column(default=1, server_default="1")
    __mapper_args__: ClassVar[dict] = {"version_id_col": version, "version_id_generator": False}
