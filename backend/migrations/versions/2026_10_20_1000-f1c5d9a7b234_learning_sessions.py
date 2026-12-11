"""Add latest learning state per user and grade without changing existing data."""

import sqlalchemy as sa
from alembic import op

revision = "f1c5d9a7b234"
down_revision = "e0b4c8f6a123"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "learning_sessions",
        sa.Column("session_id", sa.String(36), primary_key=True),
        sa.Column(
            "user_id",
            sa.Integer(),
            sa.ForeignKey("users.user_id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("grade", sa.Integer(), nullable=False),
        sa.Column("state", sa.JSON(), nullable=False),
        sa.Column("fingerprints", sa.JSON(), nullable=False),
        sa.Column("last_operation", sa.String(36)),
        sa.Column("last_payload", sa.String(64)),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.UniqueConstraint("user_id", "grade"),
        sa.CheckConstraint("grade IN (1, 2)", name="grade"),
    )


def downgrade():
    # 保存した学習を知らずに消さない。
    if op.get_bind().execute(sa.text("SELECT count(*) FROM learning_sessions")).scalar():
        raise RuntimeError("保存済みの学習があります。データ保護のためダウングレードできません。")
    op.drop_table("learning_sessions")
