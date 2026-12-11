"""お知らせの記述採点ペアと提出ごとの担当者を保存する。"""

import sqlalchemy as sa
from alembic import op

revision = "f2a3b4c5d6e7"
down_revision = "e1f2a3b4c5d6"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "announcement_reviewers",
        sa.Column(
            "announcement_id",
            sa.Integer(),
            sa.ForeignKey("announcements.announcement_id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column(
            "examinee_user_id",
            sa.Integer(),
            sa.ForeignKey("users.user_id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column(
            "reviewer_user_id", sa.Integer(), sa.ForeignKey("users.user_id", ondelete="SET NULL")
        ),
        sa.Column("assigned_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "reviewer_user_id IS NULL OR examinee_user_id <> reviewer_user_id",
            name=op.f("ck_announcement_reviewers_not_self"),
        ),
    )
    op.create_index(
        "ix_announcement_reviewers_reviewer_user_id", "announcement_reviewers", ["reviewer_user_id"]
    )
    op.create_table(
        "announcement_answer_assignments",
        sa.Column(
            "answer_log_id",
            sa.Integer(),
            sa.ForeignKey("answer_logs.answer_log_id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column(
            "announcement_id",
            sa.Integer(),
            sa.ForeignKey("announcements.announcement_id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "run_id",
            sa.String(36),
            sa.ForeignKey("announcement_learning_runs.run_id", ondelete="CASCADE"),
            nullable=True,
        ),
        sa.Column(
            "reviewer_user_id", sa.Integer(), sa.ForeignKey("users.user_id", ondelete="SET NULL")
        ),
        sa.Column("assigned_at", sa.DateTime(timezone=True), nullable=False),
    )
    for name in ["announcement_id", "run_id", "reviewer_user_id"]:
        op.create_index(
            f"ix_announcement_answer_assignments_{name}", "announcement_answer_assignments", [name]
        )


def downgrade():
    op.drop_table("announcement_answer_assignments")
    op.drop_table("announcement_reviewers")
