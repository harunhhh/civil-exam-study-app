"""お知らせから複数の模試を案内し、既存の単一リンクを保持する。"""

import sqlalchemy as sa
from alembic import op

revision = "f3a7b1c5d890"
down_revision = "e2f6a0b4c789"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "announcement_mock_exams",
        sa.Column(
            "announcement_id",
            sa.Integer(),
            sa.ForeignKey("announcements.announcement_id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column(
            "mock_exam_id",
            sa.Integer(),
            sa.ForeignKey("mock_exams.mock_exam_id", ondelete="RESTRICT"),
            primary_key=True,
        ),
        sa.Column("order_num", sa.Integer(), nullable=False),
    )
    op.execute(
        "INSERT INTO announcement_mock_exams (announcement_id, mock_exam_id, order_num) SELECT announcement_id, mock_exam_id, 1 FROM announcements WHERE mock_exam_id IS NOT NULL"
    )


def downgrade():
    if (
        op.get_bind()
        .execute(
            sa.text(
                "SELECT COUNT(*) FROM (SELECT announcement_id FROM announcement_mock_exams GROUP BY announcement_id HAVING COUNT(*) > 1)"
            )
        )
        .scalar()
    ):
        raise RuntimeError(
            "複数の模試リンクがあるため、単一リンク版へのダウングレードを停止しました。"
        )
    op.drop_table("announcement_mock_exams")
