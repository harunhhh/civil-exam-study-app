"""reportsテーブルにfirst_exam_question_idを追加し、question_idをnullableに変更

Revision ID: d3e4f5a6b7c8
Revises: f9a3b2c1d456
Create Date: 2026-10-30 10:00:00
"""

import sqlalchemy as sa
from alembic import op

revision = "d3e4f5a6b7c8"
down_revision = "f9a3b2c1d456"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("reports") as batch:
        batch.add_column(
            sa.Column(
                "first_exam_question_id",
                sa.Integer(),
                sa.ForeignKey("first_exam_questions.id", ondelete="CASCADE"),
                nullable=True,
            )
        )
        batch.alter_column(
            "question_id",
            existing_type=sa.Integer(),
            nullable=True,
        )


def downgrade():
    with op.batch_alter_table("reports") as batch:
        batch.alter_column(
            "question_id",
            existing_type=sa.Integer(),
            nullable=False,
        )
        batch.drop_column("first_exam_question_id")
