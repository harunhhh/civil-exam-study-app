"""Preserve workspace state, removed answers, and question revisions."""

import sqlalchemy as sa
from alembic import op

revision = "9e2b7c4a6f10"
down_revision = "5d2f8a1c9b37"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("blanks", sa.Column("archived", sa.Boolean(), nullable=False, server_default="0"))
    op.add_column(
        "sub_questions", sa.Column("archived", sa.Boolean(), nullable=False, server_default="0")
    )
    with op.batch_alter_table("questions") as batch:
        batch.add_column(sa.Column("editor_state", sa.JSON(), nullable=True))
        batch.drop_constraint(op.f("ck_questions_exam_section"), type_="check")
        batch.create_check_constraint(
            op.f("ck_questions_exam_section"),
            "exam_section IS NULL OR exam_section IN ('required', 'elective_1', 'elective_2', 'elective', 'original')",
        )
    op.create_table(
        "question_revisions",
        sa.Column("revision_id", sa.Integer(), primary_key=True),
        sa.Column(
            "question_id",
            sa.Integer(),
            sa.ForeignKey("questions.question_id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("operation", sa.String(20), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("snapshot", sa.JSON(), nullable=False),
    )
    op.create_index("ix_question_revisions_question_id", "question_revisions", ["question_id"])


def downgrade():
    # 新機能のデータがある場合は履歴を失わないよう拒否する。未使用DBは従来どおり巻き戻せる。
    bind = op.get_bind()
    used = sum(
        bind.execute(sa.text(sql)).scalar()
        for sql in [
            "SELECT count(*) FROM question_revisions",
            "SELECT count(*) FROM blanks WHERE archived = 1",
            "SELECT count(*) FROM sub_questions WHERE archived = 1",
            "SELECT count(*) FROM questions WHERE exam_section = 'original' OR (editor_state IS NOT NULL AND editor_state != 'null')",
        ]
    )
    if used:
        raise RuntimeError(
            "新しい履歴・形式のデータがあります。データ保護のためバックアップから復元してください。"
        )
    op.drop_index("ix_question_revisions_question_id", table_name="question_revisions")
    op.drop_table("question_revisions")
    with op.batch_alter_table("questions") as batch:
        batch.drop_column("editor_state")
        batch.drop_constraint(op.f("ck_questions_exam_section"), type_="check")
        batch.create_check_constraint(
            op.f("ck_questions_exam_section"),
            "exam_section IS NULL OR exam_section IN ('required', 'elective_1', 'elective_2', 'elective')",
        )
    with op.batch_alter_table("blanks") as batch:
        batch.drop_column("archived")
    with op.batch_alter_table("sub_questions") as batch:
        batch.drop_column("archived")
