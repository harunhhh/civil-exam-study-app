"""Phase 2 schema updates: F19, F20, F21, F22, F26, F31, F34, F35 tables and columns."""

import sqlalchemy as sa
from alembic import op

revision = "c4f8a1e2b567"
down_revision = "b3e7f9a1c456"
branch_labels = None
depends_on = None


def upgrade():
    # 1. users テーブルの拡張 (F19, F20)
    with op.batch_alter_table("users") as batch_op:
        batch_op.add_column(sa.Column("target_grade", sa.String(length=10), nullable=True))
        batch_op.add_column(
            sa.Column("is_studying", sa.Boolean(), nullable=False, server_default="1")
        )
        batch_op.add_column(
            sa.Column("failed_login_count", sa.Integer(), nullable=False, server_default="0")
        )
        batch_op.add_column(sa.Column("locked_at", sa.DateTime(timezone=True), nullable=True))

    # 2. exam_dates テーブルの拡張 (F21)
    with op.batch_alter_table("exam_dates") as batch_op:
        batch_op.add_column(sa.Column("grade", sa.String(length=10), nullable=True))

    # 3. answer_logs.is_correct を nullable に変更 (F34 模擬試験の相互採点待ち用)
    with op.batch_alter_table("answer_logs") as batch_op:
        batch_op.alter_column("is_correct", existing_type=sa.Boolean(), nullable=True)

    # 4. user_exam_dates テーブルの作成 (F21, F22)
    op.create_table(
        "user_exam_dates",
        sa.Column(
            "user_id",
            sa.Integer(),
            sa.ForeignKey("users.user_id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column(
            "exam_date_id",
            sa.Integer(),
            sa.ForeignKey("exam_dates.exam_date_id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )

    # 5. announcements テーブルの作成 (F26)
    op.create_table(
        "announcements",
        sa.Column("announcement_id", sa.Integer(), primary_key=True),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("target_audience", sa.String(length=20), nullable=False, server_default="all"),
        sa.Column(
            "created_by_user_id",
            sa.Integer(),
            sa.ForeignKey("users.user_id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
    )

    # 6. announcement_questions テーブルの作成 (F26)
    op.create_table(
        "announcement_questions",
        sa.Column(
            "announcement_id",
            sa.Integer(),
            sa.ForeignKey("announcements.announcement_id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column(
            "question_id",
            sa.Integer(),
            sa.ForeignKey("questions.question_id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("order_num", sa.Integer(), nullable=False, server_default="1"),
    )

    # 7. announcement_checks テーブルの作成 (F26)
    op.create_table(
        "announcement_checks",
        sa.Column(
            "announcement_id",
            sa.Integer(),
            sa.ForeignKey("announcements.announcement_id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column(
            "user_id",
            sa.Integer(),
            sa.ForeignKey("users.user_id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("checked_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("check_method", sa.String(length=20), nullable=False, server_default="manual"),
    )

    # 8. mock_exams テーブルの作成 (F31, F34)
    op.create_table(
        "mock_exams",
        sa.Column("mock_exam_id", sa.Integer(), primary_key=True),
        sa.Column("title", sa.String(length=100), nullable=False),
        sa.Column("grade", sa.String(length=10), nullable=False),
        sa.Column("time_limit_minutes", sa.Integer(), nullable=False, server_default="60"),
        sa.Column(
            "reviewer_user_id",
            sa.Integer(),
            sa.ForeignKey("users.user_id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("is_published", sa.Boolean(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )

    # 9. mock_exam_questions テーブルの作成 (F31)
    op.create_table(
        "mock_exam_questions",
        sa.Column(
            "mock_exam_id",
            sa.Integer(),
            sa.ForeignKey("mock_exams.mock_exam_id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column(
            "question_id",
            sa.Integer(),
            sa.ForeignKey("questions.question_id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("order_num", sa.Integer(), nullable=False, server_default="1"),
    )

    # 10. app_settings テーブルの作成 (F31)
    op.create_table(
        "app_settings",
        sa.Column("setting_id", sa.Integer(), primary_key=True),
        sa.Column(
            "mock_exam_default_time_limit_minutes",
            sa.Integer(),
            nullable=False,
            server_default="60",
        ),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )

    # 11. experience_formats テーブルの作成 (F35)
    op.create_table(
        "experience_formats",
        sa.Column("experience_format_id", sa.Integer(), primary_key=True),
        sa.Column("title", sa.String(length=100), nullable=False),
        sa.Column("grade", sa.String(length=10), nullable=False),
        sa.Column("prompt_config", sa.Text(), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )

    # 12. experience_answers テーブルの作成 (F35)
    op.create_table(
        "experience_answers",
        sa.Column("experience_answer_id", sa.Integer(), primary_key=True),
        sa.Column(
            "user_id",
            sa.Integer(),
            sa.ForeignKey("users.user_id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "experience_format_id",
            sa.Integer(),
            sa.ForeignKey("experience_formats.experience_format_id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column(
            "mock_exam_id",
            sa.Integer(),
            sa.ForeignKey("mock_exams.mock_exam_id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )

    # 13. peer_reviews テーブルの作成 (F34)
    op.create_table(
        "peer_reviews",
        sa.Column("peer_review_id", sa.Integer(), primary_key=True),
        sa.Column(
            "answer_log_id",
            sa.Integer(),
            sa.ForeignKey("answer_logs.answer_log_id", ondelete="CASCADE"),
            nullable=True,
        ),
        sa.Column(
            "experience_answer_id",
            sa.Integer(),
            sa.ForeignKey("experience_answers.experience_answer_id", ondelete="CASCADE"),
            nullable=True,
        ),
        sa.Column(
            "mock_exam_id",
            sa.Integer(),
            sa.ForeignKey("mock_exams.mock_exam_id", ondelete="CASCADE"),
            nullable=True,
        ),
        sa.Column(
            "reviewer_user_id",
            sa.Integer(),
            sa.ForeignKey("users.user_id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("is_correct", sa.Boolean(), nullable=False),
        sa.Column("comment", sa.Text(), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("answer_log_id", name="uq_peer_reviews_answer_log"),
        sa.UniqueConstraint("experience_answer_id", name="uq_peer_reviews_experience_answer"),
    )


def downgrade():
    op.drop_table("peer_reviews")
    op.drop_table("experience_answers")
    op.drop_table("experience_formats")
    op.drop_table("app_settings")
    op.drop_table("mock_exam_questions")
    op.drop_table("mock_exams")
    op.drop_table("announcement_checks")
    op.drop_table("announcement_questions")
    op.drop_table("announcements")
    op.drop_table("user_exam_dates")

    with op.batch_alter_table("answer_logs") as batch_op:
        batch_op.alter_column("is_correct", existing_type=sa.Boolean(), nullable=False)

    with op.batch_alter_table("exam_dates") as batch_op:
        batch_op.drop_column("grade")

    with op.batch_alter_table("users") as batch_op:
        batch_op.drop_column("locked_at")
        batch_op.drop_column("failed_login_count")
        batch_op.drop_column("is_studying")
        batch_op.drop_column("target_grade")
