"""お知らせに1次試験問題（4択）をリンクするためのテーブルを追加。

Revision ID: f9a3b2c1d456
Revises: e8f2a6b0c345
Create Date: 2026-10-29 15:00:00
"""

import sqlalchemy as sa
from alembic import op

revision = "f9a3b2c1d456"
down_revision = "e8f2a6b0c345"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "announcement_first_exam_questions",
        sa.Column(
            "announcement_id",
            sa.Integer(),
            sa.ForeignKey("announcements.announcement_id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column(
            "first_exam_question_id",
            sa.Integer(),
            sa.ForeignKey("first_exam_questions.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("order_num", sa.Integer(), nullable=False, server_default="1"),
    )


def downgrade():
    op.drop_table("announcement_first_exam_questions")
