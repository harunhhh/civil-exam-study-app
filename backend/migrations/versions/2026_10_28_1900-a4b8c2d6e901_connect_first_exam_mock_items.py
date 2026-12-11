"""mainの一次専用テーブルへ模試を接続しマイグレーションを統合する。"""

import sqlalchemy as sa
from alembic import op

revision = "a4b8c2d6e901"
down_revision = ("f3a7b1c5d890", "a1b2c3d4e5f6")
branch_labels = None
depends_on = None

OLD_SOURCE = "(question_id IS NOT NULL AND experience_format_id IS NULL) OR (question_id IS NULL AND experience_format_id IS NOT NULL)"
NEW_SOURCE = "(question_id IS NOT NULL AND experience_format_id IS NULL AND first_exam_question_id IS NULL) OR (question_id IS NULL AND experience_format_id IS NOT NULL AND first_exam_question_id IS NULL) OR (question_id IS NULL AND experience_format_id IS NULL AND first_exam_question_id IS NOT NULL)"


def upgrade():
    # 旧模試側の分岐が後に実行されても、questionsはmainの二次専用定義に揃える。
    with op.batch_alter_table("questions") as batch:
        batch.drop_constraint(op.f("ck_questions_question_type"), type_="check")
        batch.create_check_constraint(
            op.f("ck_questions_question_type"),
            "question_type IN ('fill_in', 'short_answer', 'correction')",
        )
    with op.batch_alter_table("mock_exam_items") as batch:
        batch.add_column(sa.Column("first_exam_question_id", sa.Integer(), nullable=True))
        batch.create_foreign_key(
            op.f("fk_mock_exam_items_first_exam_question_id_first_exam_questions"),
            "first_exam_questions",
            ["first_exam_question_id"],
            ["id"],
            ondelete="RESTRICT",
        )
        batch.drop_constraint(op.f("ck_mock_exam_items_one_source"), type_="check")
        batch.create_check_constraint(op.f("ck_mock_exam_items_one_source"), NEW_SOURCE)


def downgrade():
    if (
        op.get_bind()
        .execute(
            sa.text("SELECT COUNT(*) FROM mock_exam_items WHERE first_exam_question_id IS NOT NULL")
        )
        .scalar()
    ):
        raise RuntimeError(
            "一次問題を出題する模試があるため、参照を失うダウングレードを停止しました。"
        )
    with op.batch_alter_table("mock_exam_items") as batch:
        batch.drop_constraint(op.f("ck_mock_exam_items_one_source"), type_="check")
        batch.create_check_constraint(op.f("ck_mock_exam_items_one_source"), OLD_SOURCE)
        batch.drop_constraint(
            op.f("fk_mock_exam_items_first_exam_question_id_first_exam_questions"),
            type_="foreignkey",
        )
        batch.drop_column("first_exam_question_id")
