"""既存DBの問題形式制約にも一次試験の四肢択一を許可する。"""

import sqlalchemy as sa
from alembic import op

revision = "d1e5f9a3b678"
down_revision = "c0d4e8f2a567"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("questions") as batch:
        batch.drop_constraint(op.f("ck_questions_question_type"), type_="check")
        batch.create_check_constraint(
            op.f("ck_questions_question_type"),
            "question_type IN ('fill_in', 'short_answer', 'correction', 'choice')",
        )


def downgrade():
    if (
        op.get_bind()
        .execute(sa.text("SELECT COUNT(*) FROM questions WHERE question_type = 'choice'"))
        .scalar()
    ):
        raise RuntimeError(
            "一次試験の択一問題があるため、互換性を失うダウングレードを停止しました。"
        )
    with op.batch_alter_table("questions") as batch:
        batch.drop_constraint(op.f("ck_questions_question_type"), type_="check")
        batch.create_check_constraint(
            op.f("ck_questions_question_type"),
            "question_type IN ('fill_in', 'short_answer', 'correction')",
        )
