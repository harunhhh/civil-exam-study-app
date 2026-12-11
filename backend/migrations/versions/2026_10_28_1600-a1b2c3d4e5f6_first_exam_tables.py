"""Create first_exam_questions, first_exam_answer_logs, and revert questions.exam_type."""

import sqlalchemy as sa
from alembic import op

revision = "a1b2c3d4e5f6"
down_revision = "074ee1146ecb"
branch_labels = None
depends_on = None


def upgrade() -> None:
    conn = op.get_bind()
    columns = {column["name"] for column in sa.inspect(conn).get_columns("questions")}
    if (
        "exam_type" in columns
        and conn.execute(
            sa.text(
                "SELECT COUNT(*) FROM questions WHERE exam_type = 'first' OR question_type = 'choice'"
            )
        ).scalar()
    ):
        raise RuntimeError(
            "旧形式の一次問題があります。問題・回答・模試の参照を保持する移行が必要なため、"
            "questionsを変更する前に停止しました。バックアップを保管して移行内容を確認してください。"
        )

    # 1. 既存 questions テーブルから exam_type を削除し、ユニーク制約を復元
    if conn.dialect.name == "sqlite":
        cols = [
            "question_id",
            "grade",
            "year",
            "number",
            "field_id",
            "text",
            "deleted_at",
            "subfield_id",
            "question_type",
            "classification_status",
            "classification_note",
            "version",
            "exam_section",
            "source",
            "editor_state",
            "created_at",
        ]
        cols_str = ", ".join(cols)
        conn.execute(sa.text("PRAGMA foreign_keys=OFF"))
        conn.execute(
            sa.text("""
            CREATE TABLE _questions_new (
                question_id INTEGER NOT NULL, 
                grade INTEGER NOT NULL, 
                year INTEGER NOT NULL, 
                number INTEGER NOT NULL, 
                field_id INTEGER, 
                text TEXT NOT NULL, 
                deleted_at DATETIME, 
                subfield_id INTEGER, 
                question_type VARCHAR(20) DEFAULT 'fill_in' NOT NULL, 
                classification_status VARCHAR(20) DEFAULT 'unchecked' NOT NULL, 
                classification_note TEXT, 
                version INTEGER DEFAULT '1' NOT NULL, 
                exam_section VARCHAR(20), 
                source VARCHAR(255), 
                editor_state JSON, 
                created_at DATETIME, 
                CONSTRAINT pk_questions PRIMARY KEY (question_id), 
                CONSTRAINT ck_questions_grade CHECK (grade IN (1, 2)), 
                CONSTRAINT fk_questions_field_id_subfields FOREIGN KEY(field_id, subfield_id) REFERENCES subfields (field_id, subfield_id) ON DELETE RESTRICT, 
                CONSTRAINT ck_questions_classification_status CHECK (classification_status IN ('unchecked', 'checked', 'needs_review')), 
                CONSTRAINT ck_questions_question_type CHECK (question_type IN ('fill_in', 'short_answer', 'correction')), 
                CONSTRAINT uq_questions_grade_year_number UNIQUE (grade, year, number), 
                CONSTRAINT fk_questions_field_id_fields FOREIGN KEY(field_id) REFERENCES fields (field_id) ON DELETE RESTRICT, 
                CONSTRAINT ck_questions_subfield_needs_field CHECK (subfield_id IS NULL OR field_id IS NOT NULL), 
                CONSTRAINT ck_questions_exam_section CHECK (exam_section IS NULL OR exam_section IN ('required', 'elective_1', 'elective_2', 'elective', 'original'))
            )
        """)
        )
        conn.execute(
            sa.text(f"INSERT INTO _questions_new ({cols_str}) SELECT {cols_str} FROM questions")
        )
        conn.execute(sa.text("DROP TABLE questions"))
        conn.execute(sa.text("ALTER TABLE _questions_new RENAME TO questions"))
        conn.execute(sa.text("PRAGMA foreign_keys=ON"))
    else:
        with op.batch_alter_table("questions") as batch_op:
            batch_op.drop_constraint("uq_questions_grade_year_exam_type_number", type_="unique")
            batch_op.create_unique_constraint(
                "uq_questions_grade_year_number", ["grade", "year", "number"]
            )
            batch_op.drop_column("exam_type")

    # 2. first_exam_questions テーブルの作成
    op.create_table(
        "first_exam_questions",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("grade", sa.Integer(), nullable=False),
        sa.Column("year", sa.Integer(), nullable=False),
        sa.Column("period", sa.String(length=10), server_default="", nullable=False),
        sa.Column("number", sa.Integer(), nullable=False),
        sa.Column("exam_section", sa.String(length=50), nullable=True),
        sa.Column("field_id", sa.Integer(), nullable=True),
        sa.Column("subfield_id", sa.Integer(), nullable=True),
        sa.Column("text", sa.Text(), nullable=False),
        sa.Column("choice_1", sa.Text(), nullable=False),
        sa.Column("choice_2", sa.Text(), nullable=False),
        sa.Column("choice_3", sa.Text(), nullable=False),
        sa.Column("choice_4", sa.Text(), nullable=False),
        sa.Column("correct_choice", sa.Integer(), nullable=False),
        sa.Column("explanation", sa.Text(), nullable=True),
        sa.Column("image_file", sa.String(length=255), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.ForeignKeyConstraint(["field_id"], ["fields.field_id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["subfield_id"], ["subfields.subfield_id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "grade",
            "year",
            "period",
            "number",
            name="uq_first_exam_questions_grade_year_period_number",
        ),
        sa.CheckConstraint("grade IN (1, 2)", name="ck_first_exam_questions_grade"),
        sa.CheckConstraint(
            "correct_choice BETWEEN 1 AND 4", name="ck_first_exam_questions_correct_choice"
        ),
    )

    # 3. first_exam_answer_logs テーブルの作成
    op.create_table(
        "first_exam_answer_logs",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("question_id", sa.Integer(), nullable=False),
        sa.Column("selected_choice", sa.Integer(), nullable=False),
        sa.Column("is_correct", sa.Boolean(), nullable=False),
        sa.Column(
            "answered_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.ForeignKeyConstraint(["question_id"], ["first_exam_questions.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.user_id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.CheckConstraint(
            "selected_choice BETWEEN 1 AND 4", name="ck_first_exam_answer_logs_selected_choice"
        ),
    )


def downgrade() -> None:
    op.drop_table("first_exam_answer_logs")
    op.drop_table("first_exam_questions")

    with op.batch_alter_table("questions") as batch_op:
        batch_op.add_column(
            sa.Column("exam_type", sa.String(length=20), nullable=False, server_default="second")
        )
        batch_op.drop_constraint("uq_questions_grade_year_number", type_="unique")
        batch_op.create_unique_constraint(
            "uq_questions_grade_year_exam_type_number", ["grade", "year", "exam_type", "number"]
        )
