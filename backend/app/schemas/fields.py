from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints


class FieldInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
    display_order: int = Field(default=0, ge=0)


class FieldOrderInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    field_ids: list[int] = Field(max_length=10000)
