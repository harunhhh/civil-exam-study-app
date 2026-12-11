"""お知らせの大問リンクに小問IDの選択範囲を追加する。"""

import sqlalchemy as sa
from alembic import op

revision = "c8d9e0f1a2b3"
down_revision = "b7c8d9e0f1a2"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("announcement_questions") as batch:
        batch.add_column(sa.Column("sub_question_ids", sa.JSON(), nullable=True))


def downgrade():
    if (
        op.get_bind()
        .execute(
            sa.text(
                "SELECT COUNT(*) FROM announcement_questions "
                "WHERE sub_question_ids IS NOT NULL AND sub_question_ids != 'null'"
            )
        )
        .scalar()
    ):
        raise RuntimeError("小問配信の設定があるため、情報を失うダウングレードを停止しました。")
    with op.batch_alter_table("announcement_questions") as batch:
        batch.drop_column("sub_question_ids")
