"""採点結果を本人が確認した日時を保持する。"""

import sqlalchemy as sa
from alembic import op

revision = "c6d0e4f8a123"
down_revision = "b5c9d3e7f012"
branch_labels = None
depends_on = None


def upgrade():
    # 旧重複IDを適用したDBや、両方の列が追加済みのDBも保持する。
    columns = {column["name"] for column in sa.inspect(op.get_bind()).get_columns("peer_reviews")}
    if "feedback_seen_at" not in columns:
        op.add_column(
            "peer_reviews", sa.Column("feedback_seen_at", sa.DateTime(timezone=True), nullable=True)
        )


def downgrade():
    columns = {
        column["name"] for column in sa.inspect(op.get_bind()).get_columns("first_exam_questions")
    }
    if "alt_choices" in columns:
        raise RuntimeError("旧重複IDの適用状態です。先にupgrade headで状態を整えてください。")
    with op.batch_alter_table("peer_reviews") as batch:
        batch.drop_column("feedback_seen_at")
