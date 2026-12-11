"""Persist each user's optional study goal without changing existing user rows."""

import sqlalchemy as sa
from alembic import op

revision = "c8f2a6d4e901"
down_revision = "a7c3d9e1f205"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "study_goals",
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("goal", sa.String(80), nullable=False),
        sa.CheckConstraint("length(goal) <= 80", name=op.f("ck_study_goals_goal_length")),
        sa.ForeignKeyConstraint(["user_id"], ["users.user_id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_id"),
    )


def downgrade():
    if op.get_bind().execute(sa.text("SELECT count(*) FROM study_goals WHERE goal != ''")).scalar():
        raise RuntimeError(
            "保存済みの中間目標があります。データ保護のためバックアップから復元してください。"
        )
    op.drop_table("study_goals")
