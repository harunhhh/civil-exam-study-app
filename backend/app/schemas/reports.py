from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints


class ReportInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    question_id: int = Field(gt=0)
    blank_id: int | None = Field(default=None, gt=0)
    exam_type: Literal["first", "second"] | None = None
    content: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=10000)
    ]


class ReportUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: Literal["resolved"]
