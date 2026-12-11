"""一次問題を二次問題と同じ論理削除・復元方式にする。"""

import sqlalchemy as sa
from alembic import op

revision = "e4f5a6b7c8d9"
down_revision = "d3e4f5a6b7c8"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "first_exam_questions", sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True)
    )


def downgrade():
    # 削除状態を黙って失い、出題対象へ戻すことを防ぐ。
    if op.get_bind().scalar(
        sa.text("SELECT COUNT(*) FROM first_exam_questions WHERE deleted_at IS NOT NULL")
    ):
        raise RuntimeError(
            "削除済みの一次問題があります。復元・バックアップを確認してから戻してください。"
        )
    with op.batch_alter_table("first_exam_questions") as batch:
        batch.drop_column("deleted_at")
