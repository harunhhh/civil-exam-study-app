"""Record registration dates without inventing dates for existing questions."""

import sqlalchemy as sa
from alembic import op

revision = "a7c3d9e1f205"
down_revision = "9e2b7c4a6f10"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("questions", sa.Column("created_at", sa.DateTime(timezone=True), nullable=True))


def downgrade():
    op.drop_column("questions", "created_at")
