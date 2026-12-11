"""模擬試験の1次・2次、部ごとの時間、出題構成を保存する。"""

import sqlalchemy as sa
from alembic import op

revision = "a8b2c6d0e345"
down_revision = "f7d1e5a6b012"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("mock_exams") as batch:
        batch.add_column(sa.Column("exam_stage", sa.String(1), nullable=False, server_default="2"))
    op.create_table(
        "mock_exam_sections",
        sa.Column(
            "mock_exam_id",
            sa.Integer(),
            sa.ForeignKey("mock_exams.mock_exam_id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("section_key", sa.String(20), primary_key=True),
        sa.Column("time_limit_minutes", sa.Integer(), nullable=False),
        sa.Column("slot_count", sa.Integer(), nullable=False, server_default="0"),
        sa.CheckConstraint("section_key IN ('main', 'morning', 'afternoon')", name="section_key"),
        sa.CheckConstraint("time_limit_minutes BETWEEN 1 AND 480", name="time_limit"),
    )
    op.create_table(
        "mock_exam_items",
        sa.Column("mock_exam_id", sa.Integer(), primary_key=True),
        sa.Column("section_key", sa.String(20), primary_key=True),
        sa.Column("order_num", sa.Integer(), primary_key=True),
        sa.Column(
            "question_id", sa.Integer(), sa.ForeignKey("questions.question_id", ondelete="RESTRICT")
        ),
        sa.Column(
            "experience_format_id",
            sa.Integer(),
            sa.ForeignKey("experience_formats.experience_format_id", ondelete="RESTRICT"),
        ),
        sa.ForeignKeyConstraint(
            ["mock_exam_id", "section_key"],
            ["mock_exam_sections.mock_exam_id", "mock_exam_sections.section_key"],
            ondelete="CASCADE",
        ),
        sa.CheckConstraint(
            "(question_id IS NOT NULL AND experience_format_id IS NULL) OR (question_id IS NULL AND experience_format_id IS NOT NULL)",
            name="one_source",
        ),
        sa.CheckConstraint("order_num BETWEEN 1 AND 50", name="order_num"),
    )
    # 既存の試験・出題順を保持する。旧テーブルも互換用として残す。
    op.execute(
        "INSERT INTO mock_exam_sections (mock_exam_id, section_key, time_limit_minutes, slot_count) SELECT m.mock_exam_id, 'main', m.time_limit_minutes, (SELECT COUNT(*) FROM mock_exam_questions q WHERE q.mock_exam_id = m.mock_exam_id) FROM mock_exams m"
    )
    op.execute(
        "INSERT INTO mock_exam_items (mock_exam_id, section_key, order_num, question_id) SELECT mock_exam_id, 'main', ROW_NUMBER() OVER (PARTITION BY mock_exam_id ORDER BY order_num, question_id), question_id FROM mock_exam_questions"
    )


def downgrade():
    op.drop_table("mock_exam_items")
    op.drop_table("mock_exam_sections")
    with op.batch_alter_table("mock_exams") as batch:
        batch.drop_column("exam_stage")
