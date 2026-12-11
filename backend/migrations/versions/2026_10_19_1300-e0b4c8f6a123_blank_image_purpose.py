"""Distinguish alternative answer images from explanation images."""

import sqlalchemy as sa
from alembic import op

revision = "e0b4c8f6a123"
down_revision = "d9a3b7e5f012"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("blank_images") as batch:
        batch.add_column(
            sa.Column("purpose", sa.String(20), server_default="explanation", nullable=False)
        )
        batch.drop_constraint("uq_blank_images_blank_id_image_path", type_="unique")
        batch.drop_constraint("uq_blank_images_blank_id_label", type_="unique")
        batch.create_unique_constraint(
            "uq_blank_images_blank_id_image_path", ["blank_id", "image_path", "purpose"]
        )
        batch.create_unique_constraint(
            "uq_blank_images_blank_id_label", ["blank_id", "label", "purpose"]
        )
        batch.create_check_constraint(
            "blank_image_purpose", "purpose IN ('explanation', 'alternative')"
        )


def downgrade():
    if (
        op.get_bind()
        .execute(sa.text("SELECT count(*) FROM blank_images WHERE purpose = 'alternative'"))
        .scalar()
    ):
        raise RuntimeError(
            "保存済みの別解画像があります。データ保護のためダウングレードできません。"
        )
    with op.batch_alter_table("blank_images") as batch:
        batch.drop_constraint("blank_image_purpose", type_="check")
        batch.drop_constraint("uq_blank_images_blank_id_image_path", type_="unique")
        batch.drop_constraint("uq_blank_images_blank_id_label", type_="unique")
        batch.drop_column("purpose")
        batch.create_unique_constraint(
            "uq_blank_images_blank_id_image_path", ["blank_id", "image_path"]
        )
        batch.create_unique_constraint("uq_blank_images_blank_id_label", ["blank_id", "label"])
