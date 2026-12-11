"""Add display period and recoverable deletion without changing existing notices."""

import sqlalchemy as sa
from alembic import op

revision = "e6b0c3d4f789"
down_revision = "d5a9b2c3e678"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "announcements", sa.Column("starts_at", sa.DateTime(timezone=True), nullable=True)
    )
    op.add_column(
        "announcements", sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True)
    )
    op.add_column(
        "announcements", sa.Column("published_at", sa.DateTime(timezone=True), nullable=True)
    )
    op.add_column(
        "announcements", sa.Column("version", sa.Integer(), nullable=False, server_default="1")
    )
    op.execute("UPDATE announcements SET published_at = created_at")
    op.create_index(
        "ix_announcements_publication", "announcements", ["published_at", "deleted_at", "starts_at"]
    )


def downgrade():
    op.drop_index("ix_announcements_publication", table_name="announcements")
    with op.batch_alter_table("announcements") as batch:
        batch.drop_column("version")
        batch.drop_column("published_at")
        batch.drop_column("deleted_at")
        batch.drop_column("starts_at")
