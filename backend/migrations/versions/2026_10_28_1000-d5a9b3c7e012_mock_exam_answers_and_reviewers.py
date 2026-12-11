"""F34: record which mock exam an answer belongs to, and the reviewer per examinee."""

import sqlalchemy as sa
from alembic import op

revision = "d5a9b3c7e012"
down_revision = "c4f8a1e2b567"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("answer_logs") as batch_op:
        batch_op.add_column(sa.Column("mock_exam_id", sa.Integer(), nullable=True))
        batch_op.create_foreign_key(
            op.f("fk_answer_logs_mock_exam_id_mock_exams"),
            "mock_exams",
            ["mock_exam_id"],
            ["mock_exam_id"],
            ondelete="SET NULL",
        )
        batch_op.create_index(op.f("ix_answer_logs_mock_exam_id"), ["mock_exam_id"])

    op.create_table(
        "mock_exam_reviewers",
        sa.Column(
            "mock_exam_id",
            sa.Integer(),
            sa.ForeignKey(
                "mock_exams.mock_exam_id",
                ondelete="CASCADE",
                name=op.f("fk_mock_exam_reviewers_mock_exam_id_mock_exams"),
            ),
            primary_key=True,
        ),
        sa.Column(
            "examinee_user_id",
            sa.Integer(),
            sa.ForeignKey(
                "users.user_id",
                ondelete="CASCADE",
                name=op.f("fk_mock_exam_reviewers_examinee_user_id_users"),
            ),
            primary_key=True,
        ),
        sa.Column(
            "reviewer_user_id",
            sa.Integer(),
            sa.ForeignKey(
                "users.user_id",
                ondelete="CASCADE",
                name=op.f("fk_mock_exam_reviewers_reviewer_user_id_users"),
            ),
            nullable=False,
        ),
        sa.Column("assigned_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "examinee_user_id <> reviewer_user_id", name=op.f("ck_mock_exam_reviewers_not_self")
        ),
        sa.PrimaryKeyConstraint(
            "mock_exam_id", "examinee_user_id", name=op.f("pk_mock_exam_reviewers")
        ),
    )
    op.create_index(
        op.f("ix_mock_exam_reviewers_reviewer_user_id"),
        "mock_exam_reviewers",
        ["reviewer_user_id"],
    )


def downgrade():
    op.drop_index(op.f("ix_mock_exam_reviewers_reviewer_user_id"), table_name="mock_exam_reviewers")
    op.drop_table("mock_exam_reviewers")
    with op.batch_alter_table("answer_logs") as batch_op:
        batch_op.drop_index(op.f("ix_answer_logs_mock_exam_id"))
        batch_op.drop_constraint(op.f("fk_answer_logs_mock_exam_id_mock_exams"), type_="foreignkey")
        batch_op.drop_column("mock_exam_id")
