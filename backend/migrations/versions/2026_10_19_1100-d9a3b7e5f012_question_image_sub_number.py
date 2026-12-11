"""Scope problem images to a subquestion, retaining legacy common images."""

import sqlalchemy as sa
from alembic import op

revision = "d9a3b7e5f012"
down_revision = "c8f2a6d4e901"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("question_images") as batch:
        batch.add_column(
            sa.Column("sub_question_number", sa.Integer(), server_default="0", nullable=False)
        )
        batch.drop_constraint("uq_question_images_question_id_image_path", type_="unique")
        batch.drop_constraint("uq_question_images_question_id_label", type_="unique")
        batch.create_unique_constraint(
            "uq_question_images_question_id_image_path",
            ["question_id", "image_path", "sub_question_number"],
        )
        batch.create_unique_constraint(
            "uq_question_images_question_id_label", ["question_id", "label", "sub_question_number"]
        )
        batch.create_check_constraint("image_sub_number", "sub_question_number BETWEEN 0 AND 50")


def downgrade():
    if (
        op.get_bind()
        .execute(sa.text("SELECT count(*) FROM question_images WHERE sub_question_number != 0"))
        .scalar()
    ):
        raise RuntimeError(
            "小問に保存済みの画像があります。データ保護のためダウングレードできません。"
        )
    with op.batch_alter_table("question_images") as batch:
        batch.drop_constraint("image_sub_number", type_="check")
        batch.drop_constraint("uq_question_images_question_id_image_path", type_="unique")
        batch.drop_constraint("uq_question_images_question_id_label", type_="unique")
        batch.drop_column("sub_question_number")
        batch.create_unique_constraint(
            "uq_question_images_question_id_image_path", ["question_id", "image_path"]
        )
        batch.create_unique_constraint(
            "uq_question_images_question_id_label", ["question_id", "label"]
        )
