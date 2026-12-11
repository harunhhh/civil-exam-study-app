"""Mark sessions replaced by a newer login of the same user."""

import sqlalchemy as sa
from alembic import op

revision = "a2d6e8f0b345"
down_revision = "f1c5d9a7b234"
branch_labels = None
depends_on = None


def upgrade():
    # 既存の行は NULL（使えるまま）。更新直後にログイン中の人を追い出さない
    with op.batch_alter_table("sessions") as batch:
        batch.add_column(sa.Column("replaced_at", sa.DateTime(timezone=True), nullable=True))


def downgrade():
    # 追い出し済みの行を残すと、列を消したあとに使えるログイン状態へ戻ってしまう
    op.execute("DELETE FROM sessions WHERE replaced_at IS NOT NULL")
    with op.batch_alter_table("sessions") as batch:
        batch.drop_column("replaced_at")
