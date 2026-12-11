"""一次試験の選択肢ごとの画像。既存の問題画像は変更しない。"""

import sqlalchemy as sa
from alembic import op

revision = "a6b7c8d9e0f1"
down_revision = "f5a6b7c8d9e0"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "first_exam_choice_images",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "question_id",
            sa.Integer(),
            sa.ForeignKey("first_exam_questions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("choice_number", sa.Integer(), nullable=False),
        sa.Column("image_path", sa.String(255), nullable=False),
        sa.Column("display_order", sa.Integer(), nullable=False),
        sa.UniqueConstraint(
            "question_id", "choice_number", "image_path", name="uq_first_choice_image_path"
        ),
        sa.UniqueConstraint(
            "question_id", "choice_number", "display_order", name="uq_first_choice_image_order"
        ),
        sa.CheckConstraint("choice_number BETWEEN 1 AND 4", name="ck_first_choice_image_number"),
        sa.CheckConstraint("display_order BETWEEN 0 AND 19", name="ck_first_choice_image_order"),
    )
    op.create_index(
        "ix_first_exam_choice_images_question_id", "first_exam_choice_images", ["question_id"]
    )


def downgrade():
    if op.get_bind().scalar(sa.text("SELECT COUNT(*) FROM first_exam_choice_images")):
        raise RuntimeError(
            "選択肢の画像が失われるため戻せません。画像とバックアップを確認してください。"
        )
    op.drop_index("ix_first_exam_choice_images_question_id", table_name="first_exam_choice_images")
    op.drop_table("first_exam_choice_images")
