"""一次問題の複数画像。既存の1枚画像を保持する。"""

import sqlalchemy as sa
from alembic import op

revision = "f5a6b7c8d9e0"
down_revision = "e4f5a6b7c8d9"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "first_exam_question_images",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "question_id",
            sa.Integer(),
            sa.ForeignKey("first_exam_questions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("image_path", sa.String(255), nullable=False),
        sa.Column("display_order", sa.Integer(), nullable=False),
        sa.UniqueConstraint("question_id", "image_path", name="uq_first_image_path"),
        sa.UniqueConstraint("question_id", "display_order", name="uq_first_image_order"),
        sa.CheckConstraint("display_order BETWEEN 0 AND 19", name="ck_first_image_order"),
    )
    op.create_index(
        "ix_first_exam_question_images_question_id", "first_exam_question_images", ["question_id"]
    )
    op.execute(
        sa.text(
            "INSERT INTO first_exam_question_images (question_id,image_path,display_order) "
            "SELECT id,image_file,0 FROM first_exam_questions WHERE image_file IS NOT NULL AND image_file != ''"
        )
    )


def downgrade():
    if op.get_bind().scalar(
        sa.text(
            "SELECT COUNT(*) FROM (SELECT i.question_id FROM first_exam_question_images i "
            "JOIN first_exam_questions q ON q.id=i.question_id GROUP BY i.question_id "
            "HAVING COUNT(*) > 1 OR MAX(i.image_path) != COALESCE(MAX(q.image_file),''))"
        )
    ):
        raise RuntimeError(
            "一次問題の複数画像が失われます。画像とバックアップを確認してから戻してください。"
        )
    op.drop_index(
        "ix_first_exam_question_images_question_id", table_name="first_exam_question_images"
    )
    op.drop_table("first_exam_question_images")
