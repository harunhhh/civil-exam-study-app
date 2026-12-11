"""模試の学習モード・お知らせリンクを追加しmainの分岐を統合する。"""

import sqlalchemy as sa
from alembic import op

revision = "e2f6a0b4c789"
down_revision = ("d1e5f9a3b678", "074ee1146ecb")
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("mock_exams") as batch:
        batch.add_column(
            sa.Column("grading_mode", sa.String(20), nullable=False, server_default="peer")
        )
    with op.batch_alter_table("mock_exam_items") as batch:
        batch.drop_constraint(op.f("ck_mock_exam_items_order_num"), type_="check")
        batch.create_check_constraint(op.f("ck_mock_exam_items_order_num"), "order_num > 0")
    with op.batch_alter_table("announcements") as batch:
        batch.add_column(sa.Column("mock_exam_id", sa.Integer(), nullable=True))
        batch.create_foreign_key(
            op.f("fk_announcements_mock_exam_id_mock_exams"),
            "mock_exams",
            ["mock_exam_id"],
            ["mock_exam_id"],
            ondelete="RESTRICT",
        )


def downgrade():
    bind = op.get_bind()
    if bind.execute(sa.text("SELECT COUNT(*) FROM mock_exam_items WHERE order_num > 50")).scalar():
        raise RuntimeError(
            "50問を超える模試があるため、上限がある版へのダウングレードを停止しました。"
        )
    if (
        bind.execute(
            sa.text("SELECT COUNT(*) FROM mock_exams WHERE grading_mode <> 'peer'")
        ).scalar()
        or bind.execute(
            sa.text("SELECT COUNT(*) FROM announcements WHERE mock_exam_id IS NOT NULL")
        ).scalar()
    ):
        raise RuntimeError(
            "個人学習または模試リンクがあるため、データを失うダウングレードを停止しました。"
        )
    with op.batch_alter_table("announcements") as batch:
        batch.drop_constraint(op.f("fk_announcements_mock_exam_id_mock_exams"), type_="foreignkey")
        batch.drop_column("mock_exam_id")
    with op.batch_alter_table("mock_exams") as batch:
        batch.drop_column("grading_mode")

    with op.batch_alter_table("mock_exam_items") as batch:
        batch.drop_constraint(op.f("ck_mock_exam_items_order_num"), type_="check")
        batch.create_check_constraint(
            op.f("ck_mock_exam_items_order_num"), "order_num BETWEEN 1 AND 50"
        )
