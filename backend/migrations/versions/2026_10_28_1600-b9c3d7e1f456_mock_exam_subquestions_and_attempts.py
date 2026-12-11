"""模試の小問選択と、終了を確定する受験記録を追加する。"""

import sqlalchemy as sa
from alembic import op

revision = "b9c3d7e1f456"
down_revision = "a8b2c6d0e345"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("mock_exam_items") as batch:
        batch.add_column(sa.Column("sub_question_number", sa.Integer(), nullable=True))
    op.create_table(
        "mock_exam_attempts",
        sa.Column("attempt_id", sa.String(36), primary_key=True),
        sa.Column(
            "mock_exam_id",
            sa.Integer(),
            sa.ForeignKey("mock_exams.mock_exam_id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "user_id",
            sa.Integer(),
            sa.ForeignKey("users.user_id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("section_key", sa.String(20), nullable=False),
        sa.Column("state", sa.JSON(), nullable=False),
        sa.Column("answers", sa.JSON(), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("finished_at", sa.DateTime(timezone=True)),
        sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
        sa.UniqueConstraint(
            "mock_exam_id", "user_id", "section_key", name="uq_mock_attempt_person_section"
        ),
    )


def downgrade():
    if (
        op.get_bind().execute(sa.text("SELECT COUNT(*) FROM mock_exam_attempts")).scalar()
        or op.get_bind()
        .execute(
            sa.text("SELECT COUNT(*) FROM mock_exam_items WHERE sub_question_number IS NOT NULL")
        )
        .scalar()
    ):
        raise RuntimeError(
            "小問選択・受験記録が存在するため、データを失うダウングレードを停止しました。"
        )
    op.drop_table("mock_exam_attempts")
    with op.batch_alter_table("mock_exam_items") as batch:
        batch.drop_column("sub_question_number")
