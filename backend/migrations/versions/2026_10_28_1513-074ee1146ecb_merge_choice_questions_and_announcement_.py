"""merge choice questions and announcement period heads

Revision ID: 074ee1146ecb
Revises: e6b1a2c3d456, f7d1e5a6b012
Create Date: 2026-10-28 15:13:55.627553

"""

from collections.abc import Sequence

# revision identifiers, used by Alembic.
revision: str = "074ee1146ecb"
down_revision: str | Sequence[str] | None = ("e6b1a2c3d456", "f7d1e5a6b012")
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""


def downgrade() -> None:
    """Downgrade schema."""
