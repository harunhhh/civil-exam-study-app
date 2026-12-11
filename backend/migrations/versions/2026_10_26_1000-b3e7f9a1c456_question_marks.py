"""Add per-user question browsing marks without changing answer history."""

import sqlalchemy as sa
from alembic import op

revision = "b3e7f9a1c456"
down_revision = "a2d6e8f0b345"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "question_marks",
        sa.Column(
            "user_id",
            sa.Integer(),
            sa.ForeignKey("users.user_id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column(
            "blank_id",
            sa.Integer(),
            sa.ForeignKey("blanks.blank_id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("manual", sa.Boolean(), nullable=False, server_default="0"),
        sa.Column("dismissed_wrong_log_id", sa.Integer(), nullable=False, server_default="0"),
    )


def downgrade():
    op.drop_table("question_marks")
