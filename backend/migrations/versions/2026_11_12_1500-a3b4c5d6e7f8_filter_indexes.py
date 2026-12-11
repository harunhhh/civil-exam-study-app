"""絞り込みと集計に使う列に索引を足す。データは変えない（downgrade は索引を消すだけ）。"""

from alembic import op

revision = "a3b4c5d6e7f8"
down_revision = "f2a3b4c5d6e7"
branch_labels = None
depends_on = None

# (索引の名前, 表, 列)。名前はモデルの命名規則（ix_<表>_<列>）と合わせる
INDEXES = [
    # 進捗・成績・学習期間の集計は「利用者 × 解答日時」で絞る。解答の数だけ増え続ける表
    ("ix_answer_logs_user_id_answered_at", "answer_logs", ["user_id", "answered_at"]),
    ("ix_answer_logs_blank_id", "answer_logs", ["blank_id"]),
    (
        "ix_first_exam_answer_logs_user_id_answered_at",
        "first_exam_answer_logs",
        ["user_id", "answered_at"],
    ),
    ("ix_first_exam_answer_logs_question_id", "first_exam_answer_logs", ["question_id"]),
    ("ix_choices_blank_id", "choices", ["blank_id"]),
    ("ix_alt_answers_blank_id", "alt_answers", ["blank_id"]),
    ("ix_blanks_sub_question_id", "blanks", ["sub_question_id"]),
    ("ix_sessions_user_id", "sessions", ["user_id"]),
    ("ix_first_exam_questions_field_id", "first_exam_questions", ["field_id"]),
    ("ix_first_exam_questions_subfield_id", "first_exam_questions", ["subfield_id"]),
    ("ix_questions_field_id", "questions", ["field_id"]),
    ("ix_questions_subfield_id", "questions", ["subfield_id"]),
    ("ix_experience_answers_user_id", "experience_answers", ["user_id"]),
    ("ix_experience_answers_mock_exam_id", "experience_answers", ["mock_exam_id"]),
    (
        "ix_experience_answers_experience_format_id",
        "experience_answers",
        ["experience_format_id"],
    ),
    ("ix_reports_question_id", "reports", ["question_id"]),
    ("ix_reports_first_exam_question_id", "reports", ["first_exam_question_id"]),
    ("ix_reports_user_id", "reports", ["user_id"]),
]


def upgrade():
    for name, table, columns in INDEXES:
        op.create_index(name, table, columns)


def downgrade():
    for name, table, _ in reversed(INDEXES):
        op.drop_index(name, table_name=table)
