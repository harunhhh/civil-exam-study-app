from typing import Annotated

from pydantic import BaseModel, ConfigDict, StringConstraints


class StudyGoalValue(BaseModel):
    model_config = ConfigDict(extra="forbid")
    goal: Annotated[str, StringConstraints(strip_whitespace=True, max_length=80)]
