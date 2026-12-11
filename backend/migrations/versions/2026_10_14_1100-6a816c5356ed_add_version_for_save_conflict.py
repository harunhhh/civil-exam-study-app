"""add version for save conflict

Revision ID: 6a816c5356ed
Revises: 8fab0071e2f1
Create Date: 2026-10-14 11:00:00.000000

問題・ユーザー・試験日に更新回数（version）を足す。2人の管理者が同じものを開いて
順に保存すると、先に保存した人の変更が黙って消えていたため、保存時に比べて409にする。
今ある行は 1 から始める。
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "6a816c5356ed"
down_revision: str | Sequence[str] | None = "8fab0071e2f1"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TABLES = ("questions", "users", "exam_dates")


def upgrade() -> None:
    """Upgrade schema."""
    for table in TABLES:
        with op.batch_alter_table(table, schema=None) as batch_op:
            batch_op.add_column(
                sa.Column("version", sa.Integer(), server_default="1", nullable=False)
            )


def downgrade() -> None:
    """Downgrade schema."""
    for table in reversed(TABLES):
        with op.batch_alter_table(table, schema=None) as batch_op:
            batch_op.drop_column("version")
