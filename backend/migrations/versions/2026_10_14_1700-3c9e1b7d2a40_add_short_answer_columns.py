"""add short answer columns

Revision ID: 3c9e1b7d2a40
Revises: 6a816c5356ed
Create Date: 2026-10-14 17:00:00.000000

LLM で書き起こした CSV（docs/import/llm-csv-guide.md）を取り込むために足す。
- 記述（short_answer）の模範解答は空欄（blanks）の1つとして持つ。表の形の解答例は 255 文字を
  超えるので、正答・別解（alt_answers.text）・学習者の答え（answer_logs.answer）を長い文字にする
- 記述で答える数（blanks.answer_count）と、採点のポイント（key_points）を持つ
- 問題の試験区分（必須・選択(1)・選択(2)）と、元の PDF の場所（source）を持つ
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "3c9e1b7d2a40"
down_revision: str | Sequence[str] | None = "6a816c5356ed"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

EXAM_SECTION_CHECK = (
    "exam_section IS NULL OR exam_section IN ('required', 'elective_1', 'elective_2', 'elective')"
)


def upgrade() -> None:
    """Upgrade schema."""
    with op.batch_alter_table("questions", schema=None) as batch_op:
        batch_op.add_column(sa.Column("exam_section", sa.String(length=20), nullable=True))
        batch_op.add_column(sa.Column("source", sa.String(length=255), nullable=True))
        batch_op.create_check_constraint("exam_section", EXAM_SECTION_CHECK)
    with op.batch_alter_table("blanks", schema=None) as batch_op:
        batch_op.add_column(sa.Column("answer_count", sa.Integer(), nullable=True))
        batch_op.alter_column(
            "correct_answer", existing_type=sa.String(length=255), type_=sa.Text()
        )
        batch_op.create_check_constraint("answer_count", "answer_count IS NULL OR answer_count > 0")
    with op.batch_alter_table("alt_answers", schema=None) as batch_op:
        batch_op.alter_column("text", existing_type=sa.String(length=255), type_=sa.Text())
    with op.batch_alter_table("answer_logs", schema=None) as batch_op:
        batch_op.alter_column("answer", existing_type=sa.String(length=255), type_=sa.Text())
    op.create_table(
        "key_points",
        sa.Column("key_point_id", sa.Integer(), nullable=False),
        sa.Column("blank_id", sa.Integer(), nullable=False),
        sa.Column("display_order", sa.Integer(), nullable=False),
        sa.Column("text", sa.Text(), nullable=False),
        sa.ForeignKeyConstraint(
            ["blank_id"],
            ["blanks.blank_id"],
            name=op.f("fk_key_points_blank_id_blanks"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("key_point_id", name=op.f("pk_key_points")),
        sa.UniqueConstraint(
            "blank_id", "display_order", name="uq_key_points_blank_id_display_order"
        ),
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_table("key_points")
    with op.batch_alter_table("answer_logs", schema=None) as batch_op:
        batch_op.alter_column("answer", existing_type=sa.Text(), type_=sa.String(length=255))
    with op.batch_alter_table("alt_answers", schema=None) as batch_op:
        batch_op.alter_column("text", existing_type=sa.Text(), type_=sa.String(length=255))
    with op.batch_alter_table("blanks", schema=None) as batch_op:
        batch_op.drop_constraint("answer_count", type_="check")
        batch_op.alter_column(
            "correct_answer", existing_type=sa.Text(), type_=sa.String(length=255)
        )
        batch_op.drop_column("answer_count")
    with op.batch_alter_table("questions", schema=None) as batch_op:
        batch_op.drop_constraint("exam_section", type_="check")
        batch_op.drop_column("source")
        batch_op.drop_column("exam_section")
