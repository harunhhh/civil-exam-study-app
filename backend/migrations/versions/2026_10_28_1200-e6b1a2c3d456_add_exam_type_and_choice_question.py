"""F32: add exam_type to questions and allow choice question_type."""

import sqlalchemy as sa
from alembic import op

revision = "e6b1a2c3d456"
down_revision = "e6c0d4e5a901"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("questions") as batch_op:
        batch_op.add_column(
            sa.Column("exam_type", sa.String(length=20), nullable=False, server_default="second")
        )
        batch_op.drop_constraint("uq_questions_grade_year_number", type_="unique")
        batch_op.create_unique_constraint(
            "uq_questions_grade_year_exam_type_number", ["grade", "year", "exam_type", "number"]
        )


def downgrade():
    with op.batch_alter_table("questions") as batch_op:
        batch_op.drop_constraint("uq_questions_grade_year_exam_type_number", type_="unique")
        batch_op.create_unique_constraint(
            "uq_questions_grade_year_number", ["grade", "year", "number"]
        )
        batch_op.drop_column("exam_type")
