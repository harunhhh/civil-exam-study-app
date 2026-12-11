"""学習期間（study_periods）と、その変更の記録を足す。

テーブルを作るだけで、期間は作らない（本番は公開前で学習中の人はいない）。
すでに学習中の人は、次に学習の設定を保存したときに期間が始まる。
"""

import sqlalchemy as sa
from alembic import op

revision = "e1f2a3b4c5d6"
down_revision = "d9e0f1a2b3c4"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "study_periods",
        sa.Column("period_id", sa.Integer(), primary_key=True),
        sa.Column(
            "user_id",
            sa.Integer(),
            sa.ForeignKey("users.user_id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "exam_date_id",
            sa.Integer(),
            sa.ForeignKey("exam_dates.exam_date_id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("exam_name", sa.String(100), nullable=True),
        sa.Column("exam_day", sa.Date(), nullable=True),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ended_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
        sa.CheckConstraint("ended_at IS NULL OR ended_at > started_at", name="period_order"),
    )
    op.create_index("ix_study_periods_user_id", "study_periods", ["user_id"])
    op.create_index("ix_study_periods_exam_date_id", "study_periods", ["exam_date_id"])
    op.create_table(
        "study_period_changes",
        sa.Column("change_id", sa.Integer(), primary_key=True),
        sa.Column(
            "period_id",
            sa.Integer(),
            sa.ForeignKey("study_periods.period_id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "changed_by",
            sa.Integer(),
            sa.ForeignKey("users.user_id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("changed_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("field", sa.String(20), nullable=False),
        sa.Column("old_value", sa.Text(), nullable=True),
        sa.Column("new_value", sa.Text(), nullable=True),
    )
    op.create_index("ix_study_period_changes_period_id", "study_period_changes", ["period_id"])


def downgrade():
    op.drop_index("ix_study_period_changes_period_id", table_name="study_period_changes")
    op.drop_table("study_period_changes")
    op.drop_index("ix_study_periods_exam_date_id", table_name="study_periods")
    op.drop_index("ix_study_periods_user_id", table_name="study_periods")
    op.drop_table("study_periods")
