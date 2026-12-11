"""一次問題の解説画像。既存の問題・選択肢画像と回答は保持する。"""

import sqlalchemy as sa
from alembic import op

revision = "b7c8d9e0f1a2"
down_revision = "a6b7c8d9e0f1"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "first_exam_explanation_images",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "question_id",
            sa.Integer(),
            sa.ForeignKey("first_exam_questions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("image_path", sa.String(255), nullable=False),
        sa.Column("display_order", sa.Integer(), nullable=False),
        sa.UniqueConstraint("question_id", "image_path", name="uq_first_explanation_image_path"),
        sa.UniqueConstraint(
            "question_id", "display_order", name="uq_first_explanation_image_order"
        ),
        sa.CheckConstraint(
            "display_order BETWEEN 0 AND 19", name="ck_first_explanation_image_order"
        ),
    )
    op.create_index(
        "ix_first_exam_explanation_images_question_id",
        "first_exam_explanation_images",
        ["question_id"],
    )


def downgrade():
    if op.get_bind().scalar(sa.text("SELECT COUNT(*) FROM first_exam_explanation_images")):
        raise RuntimeError(
            "解説画像が失われるため戻せません。画像とバックアップを確認してください。"
        )
    op.drop_index(
        "ix_first_exam_explanation_images_question_id", table_name="first_exam_explanation_images"
    )
    op.drop_table("first_exam_explanation_images")
