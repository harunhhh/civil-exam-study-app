"""add question and blank images

Revision ID: 5d2f8a1c9b37
Revises: 3c9e1b7d2a40
Create Date: 2026-10-15 15:00:00.000000

問題と解答（空欄）に図（表・グラフなど）を何枚でも持たせる。
- question_images：問題の図。今までの questions.image_path をここへ移し、列は消す
- blank_images：解答の図。採点のあとに正答と一緒に見せる
画像そのものは今までどおり data/images に置き、DB にはファイルの場所だけを入れる。
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "5d2f8a1c9b37"
down_revision: str | Sequence[str] | None = "3c9e1b7d2a40"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        "question_images",
        sa.Column("question_image_id", sa.Integer(), nullable=False),
        sa.Column("question_id", sa.Integer(), nullable=False),
        sa.Column("label", sa.String(length=20), nullable=True),
        sa.Column("image_path", sa.String(length=255), nullable=False),
        sa.ForeignKeyConstraint(
            ["question_id"],
            ["questions.question_id"],
            name=op.f("fk_question_images_question_id_questions"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("question_image_id", name=op.f("pk_question_images")),
        sa.UniqueConstraint(
            "question_id", "image_path", name="uq_question_images_question_id_image_path"
        ),
        sa.UniqueConstraint("question_id", "label", name="uq_question_images_question_id_label"),
    )
    op.create_table(
        "blank_images",
        sa.Column("blank_image_id", sa.Integer(), nullable=False),
        sa.Column("blank_id", sa.Integer(), nullable=False),
        sa.Column("label", sa.String(length=20), nullable=True),
        sa.Column("image_path", sa.String(length=255), nullable=False),
        sa.ForeignKeyConstraint(
            ["blank_id"],
            ["blanks.blank_id"],
            name=op.f("fk_blank_images_blank_id_blanks"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("blank_image_id", name=op.f("pk_blank_images")),
        sa.UniqueConstraint("blank_id", "image_path", name="uq_blank_images_blank_id_image_path"),
        sa.UniqueConstraint("blank_id", "label", name="uq_blank_images_blank_id_label"),
    )
    # 今までの1枚だけの図を、新しい表へ移す（ラベルは空）
    op.execute(
        "INSERT INTO question_images (question_id, image_path) "
        "SELECT question_id, image_path FROM questions "
        "WHERE image_path IS NOT NULL AND image_path <> ''"
    )
    with op.batch_alter_table("questions", schema=None) as batch_op:
        batch_op.drop_column("image_path")


def downgrade() -> None:
    """Downgrade schema."""
    with op.batch_alter_table("questions", schema=None) as batch_op:
        batch_op.add_column(sa.Column("image_path", sa.String(length=255), nullable=True))
    # 戻すときは、問題ごとに最初に登録した図だけを列へ戻す（2枚目からは失われる）
    op.execute(
        "UPDATE questions SET image_path = ("
        "SELECT image_path FROM question_images "
        "WHERE question_images.question_id = questions.question_id "
        "ORDER BY question_image_id LIMIT 1)"
    )
    op.drop_table("blank_images")
    op.drop_table("question_images")
