from sqlalchemy import CheckConstraint, ForeignKey, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class BlankImage(Base):
    """解答（空欄の正答・記述の模範解答）の図。1つの空欄に何枚でも持てる。

    採点のあとに正答と一緒に見せる。画像そのものは DB に入れず、ファイルの場所を持つ。
    並び順の列は持たず、登録した順（ID の順）に見せる。
    """

    __tablename__ = "blank_images"
    __table_args__ = (
        UniqueConstraint(
            "blank_id", "image_path", "purpose", name="uq_blank_images_blank_id_image_path"
        ),
        UniqueConstraint("blank_id", "label", "purpose", name="uq_blank_images_blank_id_label"),
        CheckConstraint("purpose IN ('explanation', 'alternative')", name="blank_image_purpose"),
    )

    blank_image_id: Mapped[int] = mapped_column(primary_key=True)
    # 空欄を消したら図の行も消す（問題の完全削除・編集で空欄を減らしたとき）
    blank_id: Mapped[int] = mapped_column(ForeignKey("blanks.blank_id", ondelete="CASCADE"))
    purpose: Mapped[str] = mapped_column(
        String(20), default="explanation", server_default="explanation"
    )
    # 画面に出す名前（例：図1）。なければ空
    label: Mapped[str | None] = mapped_column(String(20))
    # 画像ファイルの場所（data/ からの相対パス）
    image_path: Mapped[str] = mapped_column(String(255))
