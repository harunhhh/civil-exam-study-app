from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]


class SubfieldInput(BaseModel):
    """小分類の追加・変更の入力。"""

    model_config = ConfigDict(extra="forbid")
    field_id: int = Field(gt=0)
    # 問題集のテーマ名など、小分類をまとめて見せる見出し
    theme: Name
    name: Name
    display_order: int = Field(default=0, ge=0)


class SubfieldOrderInput(BaseModel):
    """1つの大分類の中での並び順。その大分類の小分類を全部、上から順に並べる。"""

    model_config = ConfigDict(extra="forbid")
    field_id: int = Field(gt=0)
    subfield_ids: list[int] = Field(max_length=10000)
