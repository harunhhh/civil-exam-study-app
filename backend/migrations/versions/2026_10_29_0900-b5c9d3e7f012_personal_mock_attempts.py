"""ホームの個人採点と配信された受験の記録を分ける。"""

import sqlalchemy as sa
from alembic import op

revision = "b5c9d3e7f012"
down_revision = "a4b8c2d6e901"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("mock_exam_attempts") as batch:
        batch.add_column(
            sa.Column("purpose", sa.String(12), nullable=False, server_default="assigned")
        )
        batch.drop_constraint("uq_mock_attempt_person_section", type_="unique")
        batch.create_unique_constraint(
            "uq_mock_attempt_person_section_purpose",
            ["mock_exam_id", "user_id", "section_key", "purpose"],
        )
        batch.create_check_constraint(
            op.f("ck_mock_exam_attempts_purpose"), "purpose IN ('assigned', 'personal')"
        )


def downgrade():
    if (
        op.get_bind()
        .execute(sa.text("SELECT COUNT(*) FROM mock_exam_attempts WHERE purpose = 'personal'"))
        .scalar()
    ):
        raise RuntimeError("個人採点の受験記録があるため、記録を失うダウングレードを停止しました。")
    with op.batch_alter_table("mock_exam_attempts") as batch:
        batch.drop_constraint(op.f("ck_mock_exam_attempts_purpose"), type_="check")
        batch.drop_constraint("uq_mock_attempt_person_section_purpose", type_="unique")
        batch.create_unique_constraint(
            "uq_mock_attempt_person_section", ["mock_exam_id", "user_id", "section_key"]
        )
        batch.drop_column("purpose")
