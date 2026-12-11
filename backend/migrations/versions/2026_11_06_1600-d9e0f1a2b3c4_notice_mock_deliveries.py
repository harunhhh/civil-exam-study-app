"""既存受験を移動せず、お知らせごとの独立した模試を識別する。"""

import sqlalchemy as sa
from alembic import op

revision = "d9e0f1a2b3c4"
down_revision = "c8d9e0f1a2b3"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("mock_exams") as batch:
        batch.add_column(sa.Column("announcement_id", sa.Integer(), nullable=True))
        batch.add_column(sa.Column("source_mock_exam_id", sa.Integer(), nullable=True))
        batch.create_foreign_key(
            "fk_mock_exam_notice",
            "announcements",
            ["announcement_id"],
            ["announcement_id"],
            ondelete="SET NULL",
        )
        batch.create_foreign_key(
            "fk_mock_exam_source",
            "mock_exams",
            ["source_mock_exam_id"],
            ["mock_exam_id"],
            ondelete="RESTRICT",
        )
        batch.create_unique_constraint(
            "uq_mock_exam_notice_source", ["announcement_id", "source_mock_exam_id"]
        )
        batch.create_index("ix_mock_exams_announcement_id", ["announcement_id"])
        batch.create_index("ix_mock_exams_source_mock_exam_id", ["source_mock_exam_id"])


def downgrade():
    if (
        op.get_bind()
        .execute(sa.text("SELECT COUNT(*) FROM mock_exams WHERE source_mock_exam_id IS NOT NULL"))
        .scalar()
    ):
        raise RuntimeError("お知らせ別の受験・ペアを失うためダウングレードを停止しました。")
    with op.batch_alter_table("mock_exams") as batch:
        batch.drop_index("ix_mock_exams_announcement_id")
        batch.drop_index("ix_mock_exams_source_mock_exam_id")
        batch.drop_constraint("uq_mock_exam_notice_source", type_="unique")
        batch.drop_constraint("fk_mock_exam_notice", type_="foreignkey")
        batch.drop_constraint("fk_mock_exam_source", type_="foreignkey")
        batch.drop_column("announcement_id")
        batch.drop_column("source_mock_exam_id")
