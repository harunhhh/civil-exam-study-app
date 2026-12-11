"""Track announcement recipients and submitted linked answers independently of checks."""

import sqlalchemy as sa
from alembic import op

revision = "d5a9b2c3e678"
down_revision = "c4f8a1e2b567"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "announcements",
        sa.Column("learning_tracking_enabled", sa.Boolean(), server_default="0", nullable=False),
    )
    op.create_table(
        "announcement_recipients",
        sa.Column("recipient_id", sa.Integer(), primary_key=True),
        sa.Column(
            "announcement_id",
            sa.Integer(),
            sa.ForeignKey("announcements.announcement_id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.user_id", ondelete="SET NULL")),
        sa.Column("name", sa.String(100), nullable=False),
        sa.Column("captured_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("announcement_id", "user_id"),
    )
    op.create_index(
        "ix_announcement_recipients_announcement_id", "announcement_recipients", ["announcement_id"]
    )
    op.create_table(
        "announcement_learning_runs",
        sa.Column("run_id", sa.String(36), primary_key=True),
        sa.Column(
            "recipient_id",
            sa.Integer(),
            sa.ForeignKey("announcement_recipients.recipient_id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True)),
        sa.Column("answers", sa.JSON(), nullable=False),
    )
    op.create_index(
        "ix_announcement_learning_runs_recipient_id", "announcement_learning_runs", ["recipient_id"]
    )


def downgrade():
    op.drop_table("announcement_learning_runs")
    op.drop_table("announcement_recipients")
    op.drop_column("announcements", "learning_tracking_enabled")
