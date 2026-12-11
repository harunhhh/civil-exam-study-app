"""add classification and sub questions

問題の分類（大分類・小分類・分類の確認状態）と、小問（⑴ ⑵ …）を追加する。
あわせて、社内の分類資料の大分類8つと、問題集の出題項目から作った小分類97個を入れる。

Revision ID: 8fab0071e2f1
Revises: 311f025a2c3d
Create Date: 2026-10-13 14:10:19.350102

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "8fab0071e2f1"
down_revision: str | Sequence[str] | None = "311f025a2c3d"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# 大分類（社内の分類資料の8つ）。マイグレーションは後から変えないので、データもここに直接書く
FIELDS = [
    "施工計画",
    "土工",
    "コンクリート工",
    "品質管理",
    "出来形管理",
    "工程管理",
    "安全管理",
    "環境保全・建設副産物",
]

# 小分類。問題集の「分野 → テーマ → 出題項目」の出題項目を、ガイドの大分類に当てはめたもの。
# 出来形管理に当たる出題項目は問題集にないので、小分類はない（管理者が後から追加できる）
SUBFIELDS = {
    "施工計画": [
        (
            "施工計画",
            [
                "施工計画の立案",
                "施工計画立案時の留意事項",
                "施工計画書の作成",
                "施工体制台帳の作成",
                "建設物・機械等の設置届",
            ],
        ),
    ],
    "土工": [
        ("盛土・切土", ["盛土", "切土"]),
        (
            "軟弱地盤対策工法",
            [
                "表層処理工法",
                "圧密・排水工法",
                "地下水位低下工法",
                "締固め工法",
                "固結工法",
                "掘削置換工法",
                "盛土補強工法",
                "荷重軽減工法",
                "押え盛土工法",
            ],
        ),
        ("土留め支保工内の掘削", ["切ばり式土留め支保工内の掘削", "根切り底面の掘削破壊現象"]),
        ("法面保護工", ["植生工", "構造物工"]),
    ],
    "コンクリート工": [
        (
            "コンクリートの施工",
            [
                "コンクリートの現場内運搬",
                "打込み",
                "締固め",
                "打継ぎ",
                "仕上げ",
                "養生",
            ],
        ),
        (
            "施工環境に応じたコンクリート",
            ["暑中コンクリート", "寒中コンクリート", "マスコンクリート"],
        ),
        ("鉄筋工・型枠・型枠支保工", ["鉄筋工", "コンクリートの側圧", "型枠、型枠支保工の取外し"]),
    ],
    "品質管理": [
        (
            "品質管理の基本",
            [
                "品質管理の基本的な用語",
                "品質管理の目的や手順",
                "品質特性",
                "品質標準",
                "作業標準",
                "その他の事項",
            ],
        ),
        ("ヒストグラムと管理図", ["ヒストグラム", "管理図", "測定データ"]),
        ("盛土の品質管理試験等", ["試験・測定方法", "締固め曲線の作図", "締固め曲線の特徴"]),
        ("盛土の締固め管理", ["品質規定方式と工法規定方式", "情報化施工"]),
        (
            "コンクリートの非破壊検査",
            [
                "電磁波を利用する方法",
                "電磁誘導法",
                "反発度法",
                "打音法（たたきによる方法）",
                "自然電位法",
            ],
        ),
        (
            "コンクリートのひび割れ",
            [
                "沈みひび割れ",
                "コールドジョイントによるひび割れ",
                "水和熱によるひび割れ",
                "アルカリシリカ反応によるひび割れ",
                "乾燥収縮によるひび割れ",
            ],
        ),
        ("コンクリートの劣化機構", ["中性化", "塩害", "凍害"]),
        (
            "レディーミクストコンクリート",
            [
                "工場の選定",
                "種類の選定",
                "荷卸し時点での試験",
                "単位水量",
                "コンクリートの混和材料",
            ],
        ),
        (
            "鉄筋の加工・組立て等",
            [
                "鉄筋の発注及び納入",
                "鉄筋の加工、組立て完了後の検査",
                "ガス圧接継手の外観検査",
            ],
        ),
    ],
    "工程管理": [
        ("工程管理", ["プレキャストボックスカルバート", "管きょ布設", "プレキャストL型擁壁"]),
    ],
    "安全管理": [
        (
            "足場・高所作業",
            [
                "墜落等による危険の防止",
                "安全ネット",
                "飛来崩壊災害による危険の防止",
                "通路と足場",
            ],
        ),
        (
            "型枠支保工",
            [
                "型枠の構成",
                "計画の届出",
                "型枠支保工の材料",
                "型枠支保工の組立て図",
                "型枠支保工の措置",
                "コンクリートの打設作業",
                "型枠支保工の組立て等の作業",
            ],
        ),
        ("明り掘削作業・土止め支保工", ["明り掘削作業", "土止め支保工"]),
        ("車両系建設機械", ["車両系建設機械", "移動式クレーン"]),
        ("地下埋設物・架空線", ["地下埋設物に近接して行う作業", "架空線に近接して行う作業"]),
        (
            "その他の安全管理",
            [
                "統括安全衛生責任者",
                "高所作業車の作業指揮者",
                "コンクリート造の工作物の解体等作業主任者",
                "ずい道工事",
                "酸素欠乏危険作業",
                "土石流による危険の防止",
            ],
        ),
    ],
    "環境保全・建設副産物": [
        (
            "建設副産物・環境保全",
            [
                "廃棄物の処理及び清掃に関する法律（廃棄物処理法）",
                "建設副産物適正処理推進要綱",
                "建設工事に係る資材の再資源化等に関する法律（建設リサイクル法）",
                "騒音・振動防止対策",
            ],
        ),
    ],
}

fields_table = sa.table(
    "fields",
    sa.column("field_id", sa.Integer),
    sa.column("name", sa.String),
    sa.column("display_order", sa.Integer),
)
subfields_table = sa.table(
    "subfields",
    sa.column("field_id", sa.Integer),
    sa.column("theme", sa.String),
    sa.column("name", sa.String),
    sa.column("display_order", sa.Integer),
)


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        "subfields",
        sa.Column("subfield_id", sa.Integer(), nullable=False),
        sa.Column("field_id", sa.Integer(), nullable=False),
        sa.Column("theme", sa.String(length=100), nullable=False),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column("display_order", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(
            ["field_id"],
            ["fields.field_id"],
            name=op.f("fk_subfields_field_id_fields"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("subfield_id", name=op.f("pk_subfields")),
        sa.UniqueConstraint("field_id", "name", name="uq_subfields_field_id_name"),
        sa.UniqueConstraint("field_id", "subfield_id", name="uq_subfields_field_id_subfield_id"),
    )
    op.create_table(
        "sub_questions",
        sa.Column("sub_question_id", sa.Integer(), nullable=False),
        sa.Column("question_id", sa.Integer(), nullable=False),
        sa.Column("number", sa.Integer(), nullable=False),
        sa.Column("text", sa.Text(), nullable=False),
        sa.ForeignKeyConstraint(
            ["question_id"],
            ["questions.question_id"],
            name=op.f("fk_sub_questions_question_id_questions"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("sub_question_id", name=op.f("pk_sub_questions")),
        sa.UniqueConstraint("question_id", "number", name="uq_sub_questions_question_id_number"),
    )
    with op.batch_alter_table("blanks", schema=None) as batch_op:
        batch_op.add_column(sa.Column("sub_question_id", sa.Integer(), nullable=True))
        batch_op.create_foreign_key(
            batch_op.f("fk_blanks_sub_question_id_sub_questions"),
            "sub_questions",
            ["sub_question_id"],
            ["sub_question_id"],
            ondelete="CASCADE",
        )

    with op.batch_alter_table("questions", schema=None) as batch_op:
        batch_op.add_column(sa.Column("subfield_id", sa.Integer(), nullable=True))
        batch_op.add_column(
            sa.Column(
                "question_type", sa.String(length=20), server_default="fill_in", nullable=False
            )
        )
        batch_op.add_column(
            sa.Column(
                "classification_status",
                sa.String(length=20),
                server_default="unchecked",
                nullable=False,
            )
        )
        batch_op.add_column(sa.Column("classification_note", sa.Text(), nullable=True))
        batch_op.alter_column("field_id", existing_type=sa.INTEGER(), nullable=True)
        batch_op.create_foreign_key(
            "fk_questions_field_id_subfields",
            "subfields",
            ["field_id", "subfield_id"],
            ["field_id", "subfield_id"],
            ondelete="RESTRICT",
        )
        # 自動生成ではチェック制約が検出されないので、手で足す
        batch_op.create_check_constraint(
            "question_type", "question_type IN ('fill_in', 'short_answer', 'correction')"
        )
        batch_op.create_check_constraint(
            "classification_status",
            "classification_status IN ('unchecked', 'checked', 'needs_review')",
        )
        batch_op.create_check_constraint(
            "subfield_needs_field", "subfield_id IS NULL OR field_id IS NOT NULL"
        )

    insert_classifications()


def insert_classifications() -> None:
    """大分類と小分類を入れる。同じ名前がすでにあれば入れない（管理者が登録済みの DB のため）。"""
    conn = op.get_bind()
    field_ids = {}
    for order, name in enumerate(FIELDS, start=1):
        field_id = conn.scalar(
            sa.select(fields_table.c.field_id).where(fields_table.c.name == name)
        )
        if field_id is None:
            conn.execute(sa.insert(fields_table).values(name=name, display_order=order))
            field_id = conn.scalar(
                sa.select(fields_table.c.field_id).where(fields_table.c.name == name)
            )
        field_ids[name] = field_id

    for field_name, themes in SUBFIELDS.items():
        order = 0
        for theme, names in themes:
            for name in names:
                order += 1
                exists = conn.scalar(
                    sa.select(sa.func.count())
                    .select_from(subfields_table)
                    .where(
                        subfields_table.c.field_id == field_ids[field_name],
                        subfields_table.c.name == name,
                    )
                )
                if not exists:
                    conn.execute(
                        sa.insert(subfields_table).values(
                            field_id=field_ids[field_name],
                            theme=theme,
                            name=name,
                            display_order=order,
                        )
                    )


def downgrade() -> None:
    """Downgrade schema.

    大分類が空の問題があると、field_id を null 不可に戻せないので失敗する。
    入れた大分類（fields の行）は、問題が使っている可能性があるので消さずに残す。
    """
    with op.batch_alter_table("questions", schema=None) as batch_op:
        batch_op.drop_constraint("subfield_needs_field", type_="check")
        batch_op.drop_constraint("classification_status", type_="check")
        batch_op.drop_constraint("question_type", type_="check")
        batch_op.drop_constraint("fk_questions_field_id_subfields", type_="foreignkey")
        batch_op.alter_column("field_id", existing_type=sa.INTEGER(), nullable=False)
        batch_op.drop_column("classification_note")
        batch_op.drop_column("classification_status")
        batch_op.drop_column("question_type")
        batch_op.drop_column("subfield_id")

    with op.batch_alter_table("blanks", schema=None) as batch_op:
        batch_op.drop_constraint(
            batch_op.f("fk_blanks_sub_question_id_sub_questions"), type_="foreignkey"
        )
        batch_op.drop_column("sub_question_id")

    op.drop_table("sub_questions")
    op.drop_table("subfields")
