from sqlalchemy import ForeignKey, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Subfield(Base):
    """小分類（出題項目）。大分類（fields）の下に属する。

    最初は問題集の出題項目（大分類 → テーマ → 出題項目）を登録し、
    その後は管理者が画面から追加・変更する。
    """

    __tablename__ = "subfields"
    __table_args__ = (
        # 同じ大分類の中に、同じ名前の小分類を2つ作らないようにする
        UniqueConstraint("field_id", "name", name="uq_subfields_field_id_name"),
        # questions から「大分類と小分類の組み合わせ」で指せるようにする（食い違い防止）
        UniqueConstraint("field_id", "subfield_id", name="uq_subfields_field_id_subfield_id"),
    )

    subfield_id: Mapped[int] = mapped_column(primary_key=True)
    # 大分類を消したら、その小分類も一緒に消す。
    # 小分類を使っている問題があれば、questions 側の RESTRICT で消せない
    field_id: Mapped[int] = mapped_column(ForeignKey("fields.field_id", ondelete="CASCADE"))
    # 問題集のテーマ名（例：軟弱地盤対策工法）。画面で小分類をまとめて見せる見出しに使う
    theme: Mapped[str] = mapped_column(String(100))
    name: Mapped[str] = mapped_column(String(100))
    # 大分類の中での表示順。小さいほど上
    display_order: Mapped[int]
