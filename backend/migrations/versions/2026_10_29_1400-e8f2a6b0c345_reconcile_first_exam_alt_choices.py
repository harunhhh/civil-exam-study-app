"""重複していた一次別解の移行IDを一意化し、旧適用状態の不足列を補う。

旧c6d0e4f8a123は一次別解または採点確認日時のいずれかを意味していた。
そのIDと後続d7の適用記録を保持し、どちらの旧DBからもheadへ進める。
"""

import sqlalchemy as sa
from alembic import op

revision = "e8f2a6b0c345"
down_revision = "d7e1f5a9b234"
branch_labels = None
depends_on = None


def upgrade():
    inspector = sa.inspect(op.get_bind())
    if "feedback_seen_at" not in {
        column["name"] for column in inspector.get_columns("peer_reviews")
    }:
        op.add_column(
            "peer_reviews", sa.Column("feedback_seen_at", sa.DateTime(timezone=True), nullable=True)
        )
    if "alt_choices" not in {
        column["name"] for column in inspector.get_columns("first_exam_questions")
    }:
        op.add_column(
            "first_exam_questions", sa.Column("alt_choices", sa.String(50), nullable=True)
        )


def downgrade():
    # 別解が登録済みなら、列を削除して失う操作を拒否する。
    if (
        op.get_bind()
        .execute(
            sa.text("SELECT 1 FROM first_exam_questions WHERE alt_choices IS NOT NULL LIMIT 1")
        )
        .first()
    ):
        raise RuntimeError(
            "別解が保存されているためdowngradeできません。別解を保持したまま現在のリビジョンを利用してください。"
        )
    with op.batch_alter_table("first_exam_questions") as batch:
        batch.drop_column("alt_choices")
    # feedback_seen_atは移行先d7の正式な構成なので保持する。
