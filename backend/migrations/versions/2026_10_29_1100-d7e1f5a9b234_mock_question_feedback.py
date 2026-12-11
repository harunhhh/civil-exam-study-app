"""全問題の任意フィードバックを受験時の問題単位で保存する。"""

import sqlalchemy as sa
from alembic import op

revision = "d7e1f5a9b234"
down_revision = "c6d0e4f8a123"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "mock_question_feedback",
        sa.Column("feedback_id", sa.Integer(), primary_key=True),
        sa.Column(
            "attempt_id",
            sa.String(36),
            sa.ForeignKey("mock_exam_attempts.attempt_id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("unit_index", sa.Integer(), nullable=False),
        sa.Column(
            "reviewer_user_id", sa.Integer(), sa.ForeignKey("users.user_id", ondelete="SET NULL")
        ),
        sa.Column("comment", sa.String(500)),
        sa.Column("content", sa.JSON(), nullable=False),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("feedback_seen_at", sa.DateTime(timezone=True)),
        sa.UniqueConstraint(
            "attempt_id", "unit_index", name="uq_mock_question_feedback_attempt_unit"
        ),
        sa.CheckConstraint("unit_index >= 0", name=op.f("ck_mock_question_feedback_unit_index")),
    )
    with op.batch_alter_table("peer_reviews") as batch:
        batch.add_column(sa.Column("question_feedback_id", sa.Integer(), nullable=True))
        batch.create_foreign_key(
            op.f("fk_peer_reviews_question_feedback_id_mock_question_feedback"),
            "mock_question_feedback",
            ["question_feedback_id"],
            ["feedback_id"],
            ondelete="SET NULL",
        )


def downgrade():
    if op.get_bind().execute(sa.text("SELECT COUNT(*) FROM mock_question_feedback")).scalar():
        raise RuntimeError(
            "問題別フィードバックがあるため、情報を失うダウングレードを停止しました。"
        )
    with op.batch_alter_table("peer_reviews") as batch:
        batch.drop_constraint(
            op.f("fk_peer_reviews_question_feedback_id_mock_question_feedback"), type_="foreignkey"
        )
        batch.drop_column("question_feedback_id")
    op.drop_table("mock_question_feedback")
