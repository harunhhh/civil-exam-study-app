from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator


class ExplanationInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    blank_id: int = Field(gt=0)
    body: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100000)]


class ExplanationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    explanations: list[ExplanationInput] = Field(min_length=1, max_length=100)

    @model_validator(mode="after")
    def unique_blanks(self):
        if len({item.blank_id for item in self.explanations}) != len(self.explanations):
            raise ValueError("空欄を重複指定できません。")
        return self
